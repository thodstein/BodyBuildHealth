import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { HeroImg } from '../HeroImg';
import { FOOD_DB, type FoodItem } from '../../core/nutrition-database';
import { getProfile } from '../../core/profile-manager';
import { useDataLink, derivePAL } from '../../core/data-link';
import { getRecipes, calculateUserRecipeUsefulness } from '../../engines/nutrition-periodization.engine';
import { calcNutrition } from '../../engines/nutrition.engine';
import { calcNutritionV2 } from '../../engines/nutrition-v2.engine';
import { NutritionDiary } from './NutritionScreen_parts/NutritionDiary';
import { searchByName as searchOFF, productToFoodItem } from '../../engines/openfoodfacts.engine';
import { localIsoDate, parseLocalIsoDate } from '../../core/local-date';
import { addFiberMicros, canonicalMicroKey, getMicro } from '../../core/nutrition-micros';
import { readProgramRestrictions, summarizeImportChecks } from './NutritionScreen_parts/diary/diary-import-guards';
import {
  addFavorite,
  removeFavorite,
  resolveFavorites,
  servingQtyGrams,
  type FavFood,
} from './NutritionScreen_parts/diary/food-favorites';
import { RU_DELI_FOODS } from '../../data/ru-deli-foods';
import {
  RU_RETAIL_FOODS,
  RU_RETAIL_STORES,
  findRuRetailByBarcode,
  type RuRetailStoreId,
} from '../../data/ru-retail-foods';
import { RU_CAFE_FOODS, RU_CAFE_CHAINS, type RuCafeChainId } from '../../data/ru-cafe-foods';
import { FIBER_FOODS } from '../../data/fiber-foods';
import { searchLocalFoods } from '../../engines/food-search.engine';
import { mealForNow } from './NutritionScreen_parts/diary/hooks/useDiaryMealTypes';
import { readUserRecipes, readFavoriteRecipeNames, recipeKey } from './NutritionScreen_parts/diary/user-recipes';
import { readSelectedDiaryDate, selectedDateLabel } from './NutritionScreen_parts/diary/diary-selected-date';
import {
  buildRecipeDiaryEntry,
  customRecipeToRecipe,
  recipeMicros,
} from './NutritionScreen_parts/diary/recipe-to-diary';
import {
  RETAIL_CHAINS,
  RETAIL_RESULT_LIMIT,
  retailToFoodItem,
  searchRetailProducts,
  type RetailProduct,
} from '../../engines/retail-search.engine';
import {
  IndividualPlan,
  NutritionPlanScope,
  PlanReportTab,
  NutritionPeriodizationTab,
} from './NutritionScreen_parts/IndividualPlan';
import { OrganLoadCalculator } from './NutritionScreen_parts/IndividualPlan/OrganLoadCalculator';
import { PeakWeekTab } from './NutritionScreen_parts/IndividualPlan/PeakWeekTab';
import { computeEA } from './NutritionScreen_parts/IndividualPlan/planner-ea.engine';
import {
  readPlanTargets,
  PLAN_TARGETS_EVENT,
  type PlanKbjuTargets,
} from './NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { readPlanForDiary, resolveDayTargetsForDate } from './NutritionScreen_parts/IndividualPlan/plan-day-targets';
import { resolveWaterTargetMl } from './NutritionScreen_parts/water-target';
const NutritionReference = lazy(() =>
  import('./NutritionScreen_parts/NutritionReference').then((m) => ({ default: m.NutritionReference })),
);
import {
  addToCart,
  getCarts,
  saveCarts,
  getActiveStoreId,
  setActiveStoreId,
  CART_CAT_LABELS,
  CartStore,
  CartItemEnhanced,
} from '../../core/nutrition-utils';
const NutritionCustomFood = lazy(() =>
  import('./NutritionScreen_parts/NutritionCustomFood').then((m) => ({ default: m.NutritionCustomFood })),
);
import { NutritionOverview } from './NutritionScreen_parts/NutritionOverview';
const ProductUsefulnessPlanner = lazy(() =>
  import('./NutritionScreen_parts/ProductUsefulnessPlanner').then((m) => ({ default: m.ProductUsefulnessPlanner })),
);
import { ProgressTracker } from './NutritionScreen_parts/ProgressTracker';
import { NutriAdvisor } from './NutritionScreen_parts/NutriAdvisor';
import { MealVisualizer } from './NutritionScreen_parts/MealVisualizer';
import { Achievements } from './NutritionScreen_parts/Achievements';
import { DailyQuests } from './NutritionScreen_parts/DailyQuests';
import { NutritionWeeklyComparison } from './NutritionScreen_parts/NutritionWeeklyComparison';
import { readDiaryV2, writeDiaryV2, onDiaryChangeV2, addMealEntryV2 } from './NutritionScreen_parts/diary-storage-v2';
import { BarcodeScanner } from '../components/BarcodeScanner';
import { NativeIcon } from '../native/NativeIcons';
import { MetabolicHub } from './Shared/MetabolicHub';
import { ProteinKidneyPanel } from './NutritionScreen_parts/ProteinKidneyPanel';
const RecipesTabModern = lazy(() =>
  import('./NutritionScreen_parts/RecipesTabModern').then((m) => ({ default: m.RecipesTabModern })),
);
import { ModernHero, ModernPill, ModernSearch, modernCardBg } from './NutritionScreen_parts/nutrition-modern-kit';

const NutritionCharts = lazy(() =>
  import('./NutritionScreen_parts/NutritionCharts').then((m) => ({ default: m.NutritionCharts })),
);
import { generateNutritionReport, MICRO_LABELS, NutritionReport } from '../../engines/nutrition-report.engine';
import { shareOrCopyText, printPlanHtml } from './NutritionScreen_parts/IndividualPlan/planner-day-print';
import { isDesktopApp, isNativeApp } from '../../core/app-platform';
import { getNutritionV2Data } from '../../core/nutrition-v2-data';
import { loadCustomFoods, customFoodToFoodItem, loadCustomTargets } from '../../engines/meal-custom-food';
import { getQualityLabel } from '../../engines/nutrition-quality.engine';
import { getMicroTargets } from './NutritionScreen_parts/IndividualPlan/planner-micro-coverage';
import { matchesSelectedAllergen } from './NutritionScreen_parts/IndividualPlan/planner-restrictions';
import { InfoErrorBoundary } from '../components/InfoErrorBoundary';
import { buildPeriodGoal, countDaysWithRecords } from './NutritionScreen_parts/period-targets';

interface DiaryEntry {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  date?: string;
  foodId?: string;
  qty?: number;
  fiber?: number;
  micros?: Record<string, number>;
}
type NutritionPage = 'hero' | 'tabs';
type NutritionSection = 'diary' | 'planning' | 'ration' | 'kitchen' | 'analysis' | 'overview' | 'analytics' | 'all';
type ActiveTab =
  | 'diary'
  | 'charts'
  | 'mealplan'
  | 'cart'
  | 'favorites'
  | 'catalog'
  | 'reference'
  | 'recipes'
  | 'reports'
  | 'restaurant'
  | 'info'
  | 'customfood'
  | 'overview'
  | 'usefulness'
  | 'progress'
  | 'nutria'
  | 'visualize'
  | 'achievements'
  | 'quests'
  | 'metabolic'
  | 'proteinkidney'
  | 'planreport'
  | 'organload'
  | 'peak'
  | 'periodization';

const SECTION_TABS: Record<NutritionSection, string[]> = {
  overview: [
    'diary',
    'charts',
    'mealplan',
    'cart',
    'favorites',
    'catalog',
    'reference',
    'recipes',
    'restaurant',
    'reports',
    'customfood',
    'overview',
    'usefulness',
    'progress',
    'nutria',
    'visualize',
    'achievements',
    'quests',
    'metabolic',
  ],
  analytics: ['charts', 'reports'],
  diary: ['diary', 'charts', 'reports'],
  planning: [
    'mealplan',
    'catalog',
    'favorites',
    'reference',
    'info',
    'usefulness',
    'recipes',
    'restaurant',
    'metabolic',
  ],
  // Распил перегруженного «Планирования» (9 чипов) на 3 ленты: рацион / кухня / анализ.
  // planning оставлен legacy-алиасом (диплинки/тесты), в UI-переключателе не показывается.
  ration: ['mealplan', 'favorites', 'cart', 'peak'],
  kitchen: ['catalog', 'recipes', 'restaurant', 'customfood'],
  analysis: [
    'reference',
    'info',
    'usefulness',
    'metabolic',
    'proteinkidney',
    'planreport',
    'organload',
    'periodization',
  ],
  all: [
    'diary',
    'charts',
    'mealplan',
    'cart',
    'favorites',
    'catalog',
    'reference',
    'recipes',
    'restaurant',
    'reports',
    'customfood',
    'overview',
    'usefulness',
    'progress',
    'nutria',
    'visualize',
    'achievements',
    'quests',
    'metabolic',
    'proteinkidney',
  ],
};

const TAB_LABELS: Record<string, string> = {
  // FIX button-audit: у секций overview/all не было подписи — форсированный рендер
  // показывал сырой ключ в шапке и в меню.
  overview: '📊 Обзор',
  all: '📚 Всё',
  diary: '📝 Дневник',
  charts: '📈 Графики',
  mealplan: '🥗 План',
  cart: '🛒 Корзина',
  restaurant: '🍽 Ресторан',
  favorites: '⭐ Избранное',
  catalog: '📦 Каталог',
  reference: '📖 Справочник',
  recipes: '🍳 Рецепты',
  reports: '📊 Отчёты',
  info: 'ℹ️ Инфо',
  usefulness: '🧮 Полезность',
  progress: '📈 Прогресс',
  nutria: '🧑‍⚕️ Нутрициолог',
  customfood: '📝 Свои',
  visualize: '🍽️ Блюдо',
  achievements: '🏆 Достижения',
  quests: '🎯 Квесты',
  metabolic: '⚖️ Метаболика',
  proteinkidney: '🧪 Белок/почки',
  planreport: '📊 Отчёт',
  organload: '🧬 Нагрузка',
  peak: '🏁 Тапер',
  periodization: '🍽 Периодизация',
};

// FIX button-audit: renderContent() умеет рисовать эти подвкладки, но бургер-меню
// показывало только 4 группы (diary/ration/kitchen/analysis) — setNutritionSection
// никогда не получал их, и «Обзор», «Прогресс», «Нутрициолог», «Блюдо»,
// «Достижения», «Квесты» были недостижимы. Все шесть входят в SECTION_TABS.all,
// поэтому клик ставит секцию 'all'.
const EXTRA_SECTION_TABS: ActiveTab[] = ['overview', 'progress', 'nutria', 'visualize', 'achievements', 'quests'];

const cardBg = {
  background: 'var(--surface-1, #12161d)',
  borderRadius: 'var(--ath-radius, 14px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
};
const pillActive = {
  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
  color: 'var(--accent-contrast, #06281c)',
  fontWeight: 700 as const,
  border: 'none',
  boxShadow: 'none',
};
const pillInactive = {
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};
const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: 'var(--text, #f8fafc)',
  fontSize: 16,
  boxSizing: 'border-box',
  outline: 'none',
};
const labelSec: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 600,
  color: 'var(--text, #f8fafc)',
  marginBottom: 10,
  letterSpacing: -0.3,
};

const CART_RF_PRESETS = [
  'ВкусВилл',
  'Пятёрочка',
  'Перекрёсток',
  'Магнит',
  'Лента',
  'Чижик',
  'Дикси',
  "О'КЕЙ",
  'Глобус',
  'Spar',
  'Ашан',
  'METRO',
  'Ермолино',
  'КуулКлевер',
  'Яндекс Лавка',
  'Самокат',
  'К&Б',
  'Fix Price',
  'Ozon',
  'Wildberries',
];

const CartTab: React.FC = () => {
  const [refresh, setRefresh] = useState(0);
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editingPrice, setEditingPrice] = useState<Record<string, string>>({});
  const [storeNotes, setStoreNotes] = useState<Record<string, string>>({});
  const [newStoreName, setNewStoreName] = useState('');
  const [showNewStore, setShowNewStore] = useState(false);
  const [cartNotice, setCartNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteStoreId, setConfirmDeleteStoreId] = useState<string | null>(null);
  const [quickQuery, setQuickQuery] = useState('');
  const [hideChecked, setHideChecked] = useState(false);

  const rerender = React.useCallback(() => setRefresh((n) => n + 1), []);
  useEffect(() => {
    window.addEventListener('he-cart-updated', rerender);
    return () => window.removeEventListener('he-cart-updated', rerender);
  }, [rerender]);

  const carts = useMemo(() => getCarts(), [refresh]);
  const activeId = getActiveStoreId();
  const activeStore = carts.find((s) => s.id === activeId) || carts[0];
  useEffect(() => {
    if (carts.length > 0 && (!activeId || !carts.some((s) => s.id === activeId))) {
      setActiveStoreId(carts[0].id);
    }
  }, [carts, activeId]);
  const activeIdx = activeStore ? carts.findIndex((s) => s.id === activeStore.id) : -1;

  const updateCarts = (newCarts: CartStore[]) => {
    saveCarts(newCarts);
    rerender();
  };
  const switchStore = (id: string) => {
    setActiveStoreId(id);
    setConfirmClear(false);
    setConfirmDeleteStoreId(null);
    rerender();
  };
  const createStoreByName = (rawName: string) => {
    const clean = rawName.trim() || 'Магазин ' + (carts.length + 1);
    const existing = carts.find((s) => s.name.trim().toLowerCase() === clean.toLowerCase());
    if (existing) {
      setActiveStoreId(existing.id);
      setNewStoreName('');
      setShowNewStore(false);
      setCartNotice({ text: `✅ Переключено на «${existing.name}»`, ok: true });
      rerender();
      return;
    }
    const nc: CartStore = { id: 'store_' + Date.now(), name: clean, notes: '', sortOrder: carts.length, items: [] };
    updateCarts([...carts, nc]);
    setActiveStoreId(nc.id);
    setNewStoreName('');
    setShowNewStore(false);
    setCartNotice({ text: `✅ Список «${clean}» создан`, ok: true });
  };
  const addStore = () => createStoreByName(newStoreName);
  const deleteStore = (id: string) => {
    const filtered = carts.filter((s) => s.id !== id);
    updateCarts(filtered);
    if (getActiveStoreId() === id && filtered.length > 0) setActiveStoreId(filtered[0].id);
    setConfirmDeleteStoreId(null);
  };
  const renameStore = (id: string, name: string) => {
    updateCarts(carts.map((s) => (s.id === id ? { ...s, name: name.trim() || s.name } : s)));
  };
  const duplicateStore = (id: string) => {
    const src = carts.find((s) => s.id === id);
    if (!src) return;
    const baseTs = Date.now();
    const dup: CartStore = {
      ...src,
      id: 'store_' + baseTs,
      name: src.name + ' (копия)',
      sortOrder: carts.length,
      items: (src.items || []).map((it, idx) => ({
        ...it,
        id: `ci_${baseTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      })),
    };
    updateCarts([...carts, dup]);
    setActiveStoreId(dup.id);
    setCartNotice({ text: `📋 Создана копия «${dup.name}»`, ok: true });
  };
  const updateStoreNotes = (id: string, notes: string) => {
    updateCarts(carts.map((s) => (s.id === id ? { ...s, notes } : s)));
  };
  const removeItem = (itemId: string) => {
    if (activeIdx < 0) return;
    const newCarts = [...carts];
    newCarts[activeIdx] = { ...newCarts[activeIdx], items: newCarts[activeIdx].items.filter((i) => i.id !== itemId) };
    updateCarts(newCarts);
  };
  const toggleItemChecked = (itemId: string) => {
    if (activeIdx < 0) return;
    const newCarts = [...carts];
    newCarts[activeIdx] = {
      ...newCarts[activeIdx],
      items: newCarts[activeIdx].items.map((i) => (i.id === itemId ? { ...i, checked: !i.checked } : i)),
    };
    updateCarts(newCarts);
  };
  const updateQty = (itemId: string, delta: number) => {
    if (activeIdx < 0) return;
    const newCarts = [...carts];
    newCarts[activeIdx] = {
      ...newCarts[activeIdx],
      items: newCarts[activeIdx].items.map((i) => {
        if (i.id !== itemId) return i;
        const nextAmount = Math.max(10, i.amount + delta);
        const ratio = nextAmount / Math.max(1, i.amount);
        return {
          ...i,
          amount: nextAmount,
          kcal: Math.round(i.kcal * ratio),
          ...(typeof i.protein === 'number' ? { protein: Math.round(i.protein * ratio * 10) / 10 } : {}),
          ...(typeof i.fat === 'number' ? { fat: Math.round(i.fat * ratio * 10) / 10 } : {}),
          ...(typeof i.carbs === 'number' ? { carbs: Math.round(i.carbs * ratio * 10) / 10 } : {}),
        };
      }),
    };
    updateCarts(newCarts);
  };
  const setItemPrice = (itemId: string, price: string) => {
    setEditingPrice((p) => ({ ...p, [itemId]: price }));
  };
  const confirmPrice = (itemId: string) => {
    if (activeIdx < 0) return;
    const raw = parseFloat(editingPrice[itemId] || '0');
    const price = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    const newCarts = [...carts];
    newCarts[activeIdx] = {
      ...newCarts[activeIdx],
      items: newCarts[activeIdx].items.map((i) => (i.id === itemId ? { ...i, price } : i)),
    };
    updateCarts(newCarts);
  };
  const setItemNote = (itemId: string, note: string) => {
    if (activeIdx < 0) return;
    const newCarts = [...carts];
    newCarts[activeIdx] = {
      ...newCarts[activeIdx],
      items: newCarts[activeIdx].items.map((i) => (i.id === itemId ? { ...i, note } : i)),
    };
    updateCarts(newCarts);
  };
  const clearStore = () => {
    if (activeIdx < 0) return;
    const newCarts = [...carts];
    newCarts[activeIdx] = { ...newCarts[activeIdx], items: [] };
    updateCarts(newCarts);
    setConfirmClear(false);
    setCartNotice({ text: '🗑 Список очищен', ok: true });
  };
  const importFromPlan = () => {
    try {
      const mealSources: any[] = [];
      for (const k of ['he_day_plan', 'he_three_day_plan', 'he_week_plan']) {
        const rawPlan = JSON.parse(localStorage.getItem(k) || 'null');
        if (rawPlan && Array.isArray(rawPlan.meals)) mealSources.push(...rawPlan.meals);
        else if (rawPlan && Array.isArray(rawPlan.days)) {
          rawPlan.days.forEach((d: any) => {
            if (Array.isArray(d?.meals)) mealSources.push(...d.meals);
          });
        }
        if (mealSources.length > 0) break;
      }
      if (mealSources.length === 0) {
        const saved = JSON.parse(localStorage.getItem('he_saved_nutrition_plans') || '[]');
        const first = Array.isArray(saved) ? saved[0] : null;
        if (first && Array.isArray(first.meals)) mealSources.push(...first.meals);
        else if (first && Array.isArray(first.days)) {
          first.days.forEach((d: any) => {
            if (Array.isArray(d?.meals)) mealSources.push(...d.meals);
          });
        }
      }
      const agg = new Map<
        string,
        { name: string; amount: number; kcal: number; protein: number; fat: number; carbs: number; category: string }
      >();
      mealSources.forEach((m: any) => {
        const list = Array.isArray(m?.items) ? m.items : [];
        list.forEach((it: any) => {
          const name = String(it?.name || '').trim();
          if (!name) return;
          const amount = Math.max(1, Number(it?.amount) || 100);
          const dbFood = FOOD_DB.find((f) => f.id === it?.id || f.name.toLowerCase() === name.toLowerCase());
          const ratio = amount / 100;
          const kcal = Number(it?.kcal) || (dbFood ? Math.round(dbFood.kcal * ratio) : 0);
          const protein = Number(it?.p ?? it?.protein) || (dbFood ? Math.round(dbFood.protein * ratio * 10) / 10 : 0);
          const fat = Number(it?.f ?? it?.fat) || (dbFood ? Math.round(dbFood.fat * ratio * 10) / 10 : 0);
          const carbs = Number(it?.c ?? it?.carbs) || (dbFood ? Math.round(dbFood.carbs * ratio * 10) / 10 : 0);
          const cat = dbFood?.category || String(it?.category || 'other');
          const key = name.toLowerCase();
          const prev = agg.get(key);
          if (prev) {
            prev.amount += amount;
            prev.kcal += kcal;
            prev.protein = Math.round((prev.protein + protein) * 10) / 10;
            prev.fat = Math.round((prev.fat + fat) * 10) / 10;
            prev.carbs = Math.round((prev.carbs + carbs) * 10) / 10;
          } else {
            agg.set(key, { name, amount, kcal, protein, fat, carbs, category: cat });
          }
        });
      });
      if (agg.size === 0) {
        setCartNotice({ text: '⚠ Активный план питания не найден — сначала сгенерируйте план', ok: false });
        return;
      }
      let nextCarts = [...carts];
      let targetIdx = activeIdx;
      if (targetIdx < 0) {
        const nc: CartStore = {
          id: 'store_' + Date.now(),
          name: 'Список из плана',
          notes: '',
          sortOrder: 0,
          items: [],
        };
        nextCarts = [nc];
        targetIdx = 0;
        setActiveStoreId(nc.id);
      }
      const existingNames = new Set(nextCarts[targetIdx].items.map((x) => x.name.toLowerCase()));
      let added = 0;
      const newItems = [...nextCarts[targetIdx].items];
      const ts = Date.now();
      Array.from(agg.values()).forEach((row, idx) => {
        if (existingNames.has(row.name.toLowerCase())) return;
        newItems.push({
          id: `ci_${ts}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          name: row.name,
          kcal: Math.round(row.kcal),
          amount: Math.round(row.amount),
          category: row.category,
          price: 0,
          note: 'Из плана',
          checked: false,
          protein: row.protein,
          fat: row.fat,
          carbs: row.carbs,
        });
        added++;
      });
      nextCarts[targetIdx] = { ...nextCarts[targetIdx], items: newItems };
      updateCarts(nextCarts);
      setCartNotice({
        text: added > 0 ? `✅ Добавлено из плана: ${added} позиций` : 'ℹ Все позиции плана уже есть в списке',
        ok: added > 0,
      });
    } catch {
      setCartNotice({ text: '⚠ Не удалось загрузить продукты из плана', ok: false });
    }
  };
  const exportCart = async () => {
    if (!activeStore || items.length === 0) {
      setCartNotice({ text: 'Список пуст — нечего отправлять', ok: false });
      return;
    }
    const lines = [
      `🛒 ${activeStore.name} (${items.length} поз. · ${Math.round(totalKcal)} ккал · ${totalPrice.toFixed(0)}₽)`,
      `Б ${Math.round(macroTotals.p)}г · Ж ${Math.round(macroTotals.f)}г · У ${Math.round(macroTotals.c)}г`,
      '',
      ...items.map(
        (it) =>
          `${it.checked ? '☑' : '☐'} ${it.name} — ${it.amount}г (${Math.round(it.kcal)} ккал${it.price ? `, ${it.price}₽` : ''}${it.note ? ` · ${it.note}` : ''})`,
      ),
    ];
    const ok = await shareOrCopyText(activeStore.name, lines.join('\n'));
    setCartNotice({ text: ok ? '📋 Список скопирован / отправлен' : '⚠ Не удалось скопировать список', ok });
  };

  const items = activeStore?.items || [];
  const totalKcal = items.reduce((s, i) => s + (i.kcal || 0), 0);
  const totalPrice = items.reduce((s, i) => s + (i.price || 0), 0);
  const checkedCount = items.filter((i) => !!i.checked).length;
  const quickSearchPool = useMemo<FoodItem[]>(
    () => [...FOOD_DB, ...RU_RETAIL_FOODS, ...RU_DELI_FOODS, ...FIBER_FOODS],
    [],
  );
  const quickResults = useMemo<FoodItem[]>(() => {
    const q = quickQuery.trim();
    if (q.length < 2) return [];
    return searchLocalFoods(quickSearchPool, q, 6).map((m) => m.item);
  }, [quickSearchPool, quickQuery]);

  const quickAddCatalogItem = (f: FoodItem) => {
    const grams = 100;
    const ratio = grams / 100;
    const storesList = (f as any).stores as RuRetailStoreId[] | undefined;
    const storeHint =
      storesList && storesList.length > 0
        ? storesList
            .slice(0, 2)
            .map((sid) => RU_RETAIL_STORES[sid]?.shortLabel || sid)
            .join(', ')
        : (f as any).brand || '';
    const noteText = storeHint ? String(storeHint) : '';
    const newKcal = Math.round((f.kcal || 0) * ratio);
    const newP = Math.round((f.protein || 0) * ratio * 10) / 10;
    const newF = Math.round((f.fat || 0) * ratio * 10) / 10;
    const newC = Math.round((f.carbs || 0) * ratio * 10) / 10;

    if (activeIdx < 0) {
      const storeName =
        (storeHint && storesList?.length === 1 ? RU_RETAIL_STORES[storesList[0]]?.label : '') || 'Основной список';
      const nc: CartStore = {
        id: 'store_' + Date.now(),
        name: storeName,
        notes: '',
        sortOrder: carts.length,
        items: [
          {
            id: `ci_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: f.name,
            kcal: newKcal,
            amount: grams,
            category: f.category || 'other',
            price: 0,
            note: noteText,
            checked: false,
            protein: newP,
            fat: newF,
            carbs: newC,
          },
        ],
      };
      updateCarts([...carts, nc]);
      setActiveStoreId(nc.id);
    } else {
      const nextCarts = [...carts];
      const existing = nextCarts[activeIdx].items.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
      const nextItems = existing
        ? nextCarts[activeIdx].items.map((x) =>
            x.id === existing.id
              ? {
                  ...x,
                  amount: x.amount + grams,
                  kcal: Math.round((x.kcal || 0) + newKcal),
                  protein: Math.round(((x.protein || 0) + newP) * 10) / 10,
                  fat: Math.round(((x.fat || 0) + newF) * 10) / 10,
                  carbs: Math.round(((x.carbs || 0) + newC) * 10) / 10,
                }
              : x,
          )
        : [
            ...nextCarts[activeIdx].items,
            {
              id: `ci_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: f.name,
              kcal: newKcal,
              amount: grams,
              category: f.category || 'other',
              price: 0,
              note: noteText,
              checked: false,
              protein: newP,
              fat: newF,
              carbs: newC,
            },
          ];
      nextCarts[activeIdx] = { ...nextCarts[activeIdx], items: nextItems };
      updateCarts(nextCarts);
    }
    setCartNotice({ text: `✅ Добавлено в список: ${f.name} (100 г)`, ok: true });
  };

  const macroTotals = useMemo(() => {
    return items.reduce(
      (acc, i) => {
        if (typeof i.protein === 'number' || typeof i.fat === 'number' || typeof i.carbs === 'number') {
          acc.p += i.protein || 0;
          acc.f += i.fat || 0;
          acc.c += i.carbs || 0;
        } else {
          const nameLc = String(i.name || '').toLowerCase();
          const db =
            FOOD_DB.find((f) => f.name.toLowerCase() === nameLc) ||
            RU_RETAIL_FOODS.find((f) => f.name.toLowerCase() === nameLc);
          if (db) {
            const r = (i.amount || 100) / 100;
            acc.p += db.protein * r;
            acc.f += db.fat * r;
            acc.c += db.carbs * r;
          }
        }
        return acc;
      },
      { p: 0, f: 0, c: 0 },
    );
  }, [items]);
  const visibleItems = hideChecked ? (items || []).filter((i) => !i.checked) : items || [];
  const groups: Record<string, CartItemEnhanced[]> = {};
  visibleItems.forEach((item) => {
    const cat = item.category || 'other';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(item);
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <ModernHero
        icon="🛒"
        title="Корзина"
        subtitle="Списки покупок по магазинам — с КБЖУ, ценами и заметками. Синхронизируется с планом питания."
        count={carts.length}
        stats={[
          { k: 'Магазинов', v: carts.length, sub: 'списков', col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
          { k: 'Позиций', v: items.length, sub: 'товаров', col: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
          { k: 'Ккал', v: Math.round(totalKcal), sub: 'всего', col: '#f59e0b', bg: 'rgba(245,158,11,0.08)' },
        ]}
        action={
          <button
            onClick={() => setShowNewStore(!showNewStore)}
            style={{
              padding: '12px 16px',
              borderRadius: 12,
              border: '1px solid rgba(0,230,138,0.25)',
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: '#000',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              minHeight: 44,
              boxShadow: '0 4px 12px rgba(0,230,138,0.2)',
            }}
          >
            ＋ Магазин
          </button>
        }
      />
      {showNewStore && (
        <div style={{ ...modernCardBg, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={newStoreName}
              onChange={(e) => setNewStoreName(e.target.value)}
              placeholder="Название магазина (например: Перекрёсток)"
              style={{
                flex: 1,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
                color: '#fff',
                outline: 'none',
                fontSize: 12,
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addStore();
              }}
            />
            <button
              type="button"
              onClick={addStore}
              style={{
                padding: '10px 14px',
                minHeight: 44,
                borderRadius: 10,
                border: 'none',
                background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                color: '#000',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Создать
            </button>
            <button
              type="button"
              aria-label="Отменить создание магазина"
              onClick={() => setShowNewStore(false)}
              style={{
                padding: '10px 12px',
                minWidth: 44,
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
                color: 'rgba(255,255,255,0.7)',
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              ✕
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {CART_RF_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => createStoreByName(preset)}
                style={{
                  padding: '6px 10px',
                  minHeight: 44,
                  borderRadius: 999,
                  border: '1px solid rgba(0,230,138,0.2)',
                  background: 'rgba(0,230,138,0.08)',
                  color: '#00e68a',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                ＋ {preset}
              </button>
            ))}
          </div>
        </div>
      )}
      <div style={{ ...modernCardBg, padding: 12 }}>
        <div
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.55)',
            letterSpacing: 0.6,
            textTransform: 'uppercase',
            marginBottom: 8,
          }}
        >
          Магазины
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {carts.length === 0 ? (
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Нет списков — создай первый</span>
          ) : (
            carts.map((s) => {
              const isActive = s.id === (activeStore?.id || '');
              const confirmingDelete = confirmDeleteStoreId === s.id;
              return (
                <div
                  key={s.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 6px 4px 12px',
                    borderRadius: 999,
                    background: isActive ? 'rgba(0,230,138,0.10)' : 'var(--surface-2, #181d26)',
                    border: isActive
                      ? '1px solid rgba(0,230,138,0.22)'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    cursor: 'pointer',
                    minHeight: 44,
                  }}
                  onClick={() => switchStore(s.id)}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: isActive ? 700 : 500,
                      color: isActive ? '#00e68a' : 'rgba(255,255,255,0.8)',
                    }}
                  >
                    {s.name}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: 'rgba(255,255,255,0.06)',
                      color: 'rgba(255,255,255,0.7)',
                    }}
                  >
                    {s.items.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Дублировать список"
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicateStore(s.id);
                    }}
                    style={{
                      minWidth: 44,
                      minHeight: 44,
                      borderRadius: 999,
                      border: 'none',
                      background: 'rgba(255,255,255,0.06)',
                      color: 'rgba(255,255,255,0.75)',
                      cursor: 'pointer',
                      fontSize: 13,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ⎘
                  </button>
                  {carts.length > 1 && (
                    <button
                      type="button"
                      aria-label={confirmingDelete ? 'Подтвердить удаление списка' : 'Удалить список'}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirmingDelete) deleteStore(s.id);
                        else setConfirmDeleteStoreId(s.id);
                      }}
                      style={{
                        minWidth: 44,
                        minHeight: 44,
                        padding: confirmingDelete ? '0 10px' : undefined,
                        borderRadius: 999,
                        border: confirmingDelete ? '1px solid rgba(239,68,68,0.4)' : 'none',
                        background: confirmingDelete ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.10)',
                        color: '#f87171',
                        cursor: 'pointer',
                        fontSize: confirmingDelete ? 11 : 13,
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {confirmingDelete ? 'Удалить?' : '✕'}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
      {!activeStore ? (
        <div style={{ ...modernCardBg, padding: 24, textAlign: 'center' }}>
          <div style={{ fontSize: 28 }}>🛒</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', marginTop: 6 }}>Нет активного списка</div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>
            Создай магазин, чтобы собирать продукты из плана.
          </div>
        </div>
      ) : (
        <>
          <div style={{ ...modernCardBg, padding: 12 }}>
            <input
              value={editingStoreId === activeStore.id ? (storeNotes['_name'] ?? activeStore.name) : activeStore.name}
              onChange={(e) => {
                setEditingStoreId(activeStore.id);
                setStoreNotes((p) => ({ ...p, _name: e.target.value }));
              }}
              onBlur={() => {
                if (editingStoreId === activeStore.id) {
                  renameStore(activeStore.id, storeNotes['_name'] ?? activeStore.name);
                  setEditingStoreId(null);
                }
              }}
              placeholder="🏪 Название магазина"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                outline: 'none',
              }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 10 }}>
              {[
                { k: 'Позиций', v: `${checkedCount}/${items.length}`, col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
                { k: 'Ккал', v: Math.round(totalKcal), col: '#a78bfa', bg: 'rgba(167,139,250,0.08)' },
                { k: 'Сумма', v: `${totalPrice.toFixed(0)}₽`, col: '#f59e0b', bg: 'rgba(245,158,11,0.08)' },
              ].map((s) => (
                <div
                  key={s.k}
                  style={{
                    background: s.bg,
                    border: `1px solid ${s.col}18`,
                    borderRadius: 12,
                    padding: '10px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: 'rgba(255,255,255,0.6)',
                      letterSpacing: 0.4,
                      textTransform: 'uppercase',
                      fontWeight: 600,
                    }}
                  >
                    {s.k}
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: s.col, marginTop: 2 }}>{s.v}</div>
                </div>
              ))}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                marginTop: 8,
                padding: '6px 10px',
                borderRadius: 10,
                background: 'var(--surface-2, #181d26)',
                fontSize: 10,
                color: 'rgba(255,255,255,0.75)',
              }}
            >
              <span>
                Б <strong style={{ color: '#60a5fa' }}>{Math.round(macroTotals.p)}г</strong> · Ж{' '}
                <strong style={{ color: '#fbbf24' }}>{Math.round(macroTotals.f)}г</strong> · У{' '}
                <strong style={{ color: '#fb923c' }}>{Math.round(macroTotals.c)}г</strong>
              </span>
              <span style={{ color: '#00e68a', fontWeight: 700 }}>
                Куплено: {checkedCount}/{items.length}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={importFromPlan}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid rgba(0,230,138,0.22)',
                  background: 'rgba(0,230,138,0.08)',
                  color: '#00e68a',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                📥 Из плана
              </button>
              <button
                type="button"
                onClick={exportCart}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid rgba(96,165,250,0.22)',
                  background: 'rgba(96,165,250,0.08)',
                  color: '#60a5fa',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                📤 Поделиться
              </button>
              <button
                type="button"
                onClick={() => duplicateStore(activeStore.id)}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid rgba(139,92,246,0.18)',
                  background: 'rgba(139,92,246,0.08)',
                  color: '#a78bfa',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                ⎘ Дублировать
              </button>
              {confirmClear ? (
                <button
                  type="button"
                  onClick={clearStore}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid rgba(239,68,68,0.45)',
                    background: 'rgba(239,68,68,0.18)',
                    color: '#f87171',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  ✓ Точно очистить?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid rgba(239,68,68,0.18)',
                    background: 'rgba(239,68,68,0.08)',
                    color: '#ef4444',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  ✕ Очистить
                </button>
              )}
            </div>
            {cartNotice && (
              <div
                role="status"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  fontSize: 11,
                  background: cartNotice.ok ? 'rgba(0,230,138,0.10)' : 'rgba(245,158,11,0.10)',
                  border: `1px solid ${cartNotice.ok ? 'rgba(0,230,138,0.25)' : 'rgba(245,158,11,0.25)'}`,
                  color: cartNotice.ok ? '#00e68a' : '#fbbf24',
                }}
              >
                {cartNotice.text}
              </div>
            )}
            <textarea
              value={storeNotes[activeStore.id] ?? activeStore.notes ?? ''}
              onChange={(e) => {
                setStoreNotes((p) => ({ ...p, [activeStore.id]: e.target.value }));
              }}
              onBlur={() => {
                updateStoreNotes(activeStore.id, storeNotes[activeStore.id] ?? activeStore.notes ?? '');
              }}
              placeholder="📝 Заметки к списку (например: без сахара, только акции)…"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: '#fff',
                outline: 'none',
                fontSize: 11,
                minHeight: 48,
                resize: 'vertical' as const,
              }}
            />
          </div>
          <div style={{ ...modernCardBg, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, color: '#00e68a' }}>
                🔍 Быстрый поиск и добавление в «{activeStore.name}»
              </span>
              {checkedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setHideChecked((v) => !v)}
                  style={{
                    padding: '6px 12px',
                    minHeight: 44,
                    borderRadius: 999,
                    border: hideChecked ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.12)',
                    background: hideChecked ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                    color: hideChecked ? '#00e68a' : 'rgba(255,255,255,0.85)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {hideChecked
                    ? `Показать все (${items.length})`
                    : `Только некупленные (${items.length - checkedCount})`}
                </button>
              )}
            </div>
            <ModernSearch
              value={quickQuery}
              onChange={setQuickQuery}
              placeholder="Найти продукт, ВкусВилл, Пятёрочка, Bombbar, творог..."
            />
            {quickQuery.trim().length >= 2 &&
              (quickResults.length === 0 ? (
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', padding: '4px 2px' }}>
                  Ничего не найдено по запросу «{quickQuery.trim()}»
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {quickResults.map((f) => {
                    const storesList = (f as any).stores as RuRetailStoreId[] | undefined;
                    const badgeStore = storesList && storesList.length > 0 ? RU_RETAIL_STORES[storesList[0]] : null;
                    return (
                      <div
                        key={f.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 12,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span>{f.name}</span>
                            {badgeStore && (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '2px 6px',
                                  borderRadius: 999,
                                  background: `${badgeStore.color}20`,
                                  color: badgeStore.color,
                                  border: `1px solid ${badgeStore.color}40`,
                                }}
                              >
                                {badgeStore.emoji} {badgeStore.shortLabel}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                            {Math.round(f.kcal)} ккал · Б {f.protein}г · Ж {f.fat}г · У {f.carbs}г / 100г
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => quickAddCatalogItem(f)}
                          aria-label={`Добавить в корзину ${f.name}`}
                          style={{
                            padding: '8px 12px',
                            minHeight: 44,
                            borderRadius: 10,
                            border: '1px solid rgba(0,230,138,0.28)',
                            background: 'rgba(0,230,138,0.12)',
                            color: '#00e68a',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          ＋ 100г
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
          </div>
          {items.length === 0 ? (
            <div style={{ ...modernCardBg, padding: 24, textAlign: 'center' }}>
              <div style={{ fontSize: 26 }}>📭</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginTop: 6 }}>Список пуст</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>
                Добавляй продукты из каталога, быстрого поиска выше или плана кнопкой «🛒»
              </div>
            </div>
          ) : visibleItems.length === 0 ? (
            <div style={{ ...modernCardBg, padding: 18, textAlign: 'center' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#00e68a' }}>✅ Все товары из списка уже куплены</div>
              <button
                type="button"
                onClick={() => setHideChecked(false)}
                style={{
                  marginTop: 8,
                  padding: '8px 14px',
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'var(--surface-2, #181d26)',
                  color: '#fff',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Показать все ({items.length})
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {Object.entries(groups).map(([cat, catItems]) => (
                <div key={cat} style={{ ...modernCardBg, padding: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                      paddingBottom: 8,
                      borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#f97316' }}>
                      {CART_CAT_LABELS[cat] || cat}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.06)',
                        color: 'rgba(255,255,255,0.65)',
                      }}
                    >
                      {catItems.length}
                    </span>
                    <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: '#f59e0b' }}>
                      {catItems.reduce((s, i) => s + (i.price || 0), 0).toFixed(0)}₽
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {catItems.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 14,
                          background: item.checked ? 'rgba(0,230,138,0.04)' : 'var(--surface-2, #181d26)',
                          border: item.checked ? '1px solid rgba(0,230,138,0.18)' : '1px solid rgba(255,255,255,0.05)',
                          boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          opacity: item.checked ? 0.72 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={!!item.checked}
                            aria-label={item.checked ? `Куплено: ${item.name}` : `Отметить куплено: ${item.name}`}
                            onClick={() => toggleItemChecked(item.id)}
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 12,
                              border: item.checked ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.14)',
                              background: item.checked ? 'rgba(0,230,138,0.18)' : 'rgba(255,255,255,0.04)',
                              color: item.checked ? '#00e68a' : 'rgba(255,255,255,0.55)',
                              cursor: 'pointer',
                              fontSize: 16,
                              fontWeight: 800,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {item.checked ? '✓' : '○'}
                          </button>
                          <div style={{ flex: 1 }}>
                            <div
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: '#fff',
                                textDecoration: item.checked ? 'line-through' : 'none',
                              }}
                            >
                              {item.name}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                              <button
                                aria-label="Уменьшить количество"
                                onClick={() => updateQty(item.id, -10)}
                                style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: 10,
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  background: 'rgba(255,255,255,0.04)',
                                  color: '#fff',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  fontSize: 16,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                -
                              </button>
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 800,
                                  color: '#00e68a',
                                  minWidth: 44,
                                  textAlign: 'center',
                                }}
                              >
                                {item.amount}г
                              </span>
                              <button
                                aria-label="Увеличить количество"
                                onClick={() => updateQty(item.id, 10)}
                                style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: 10,
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  background: 'rgba(255,255,255,0.04)',
                                  color: '#fff',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  fontSize: 16,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                +
                              </button>
                              <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 800, color: '#00e68a' }}>
                                {Math.round(item.kcal)} ккал
                              </span>
                            </div>
                          </div>
                          <button
                            aria-label="Удалить позицию"
                            onClick={() => removeItem(item.id)}
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 12,
                              border: '1px solid rgba(239,68,68,0.15)',
                              background: 'rgba(239,68,68,0.08)',
                              color: '#ef4444',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: 14,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            ✕
                          </button>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              background: 'var(--surface-1, #12161d)',
                              borderRadius: 10,
                              padding: '6px 8px',
                              border: '1px solid rgba(255,255,255,0.04)',
                            }}
                          >
                            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)' }}>₽</span>
                            <input
                              value={editingPrice[item.id] ?? (item.price ? item.price.toString() : '')}
                              onChange={(e) => setItemPrice(item.id, e.target.value)}
                              onBlur={() => confirmPrice(item.id)}
                              placeholder="цена"
                              aria-label="Цена"
                              style={{
                                width: 60,
                                background: 'transparent',
                                border: 'none',
                                color: '#f59e0b',
                                fontSize: 12,
                                fontWeight: 700,
                                outline: 'none',
                                textAlign: 'right',
                              }}
                            />
                          </div>
                          <input
                            value={item.note || ''}
                            onChange={(e) => setItemNote(item.id, e.target.value)}
                            placeholder="📌 Заметка…"
                            aria-label="Заметка"
                            style={{
                              flex: 1,
                              padding: '8px 10px',
                              borderRadius: 10,
                              background: 'var(--surface-1, #12161d)',
                              border: '1px solid rgba(255,255,255,0.04)',
                              color: 'rgba(255,255,255,0.75)',
                              outline: 'none',
                              fontSize: 12,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
const ReferenceTab: React.FC = () => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <div style={{ ...modernCardBg, padding: 12 }}>
      <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
        <NutritionReference />
      </Suspense>
    </div>
  </div>
);

const CATEGORY_LABELS: Record<string, string> = {
  protein: '🥩 Мясо/Рыба',
  dairy: '🥛 Молочка',
  grain: '🌾 Крупы',
  carb: '🥔 Углеводы',
  veg_fruit: '🥦 Овощи/Фрукты',
  fat: '🧈 Жиры/Масла',
  fast_food: '🍔 Фаст-фуд',
  supplement: '💊 Добавки',
  other: '📦 Прочее',
};

const CatalogTab: React.FC = () => {
  const [catSearch, setCatSearch] = React.useState('');
  const [catFilter, setCatFilter] = React.useState('all');
  const [catStore, setCatStore] = React.useState<RuRetailStoreId | 'all'>('all');
  const [catTargetMeal, setCatTargetMeal] = React.useState<string>(() => mealForNow());
  const [catDiet, setCatDiet] = React.useState<'all' | 'high_protein' | 'low_gi' | 'high_fiber' | 'lactose_free'>(
    'all',
  );
  const [catSort, setCatSort] = React.useState<'default' | 'kcal' | 'protein' | 'fiber' | 'quality' | 'gi'>('default');
  const [showExclusive, setShowExclusive] = React.useState(false);
  const [catExpanded, setCatExpanded] = React.useState<string | null>(null);
  const [compareIds, setCompareIds] = React.useState<string[]>([]);
  const [catNotice, setCatNotice] = React.useState<{ text: string; ok: boolean } | null>(null);
  const [onlineForceSeq, setOnlineForceSeq] = React.useState(0);
  const [favIds, setFavIds] = React.useState<Set<string>>(() => {
    try {
      return new Set(resolveFavorites().map((f) => String(f.id)));
    } catch {
      return new Set();
    }
  });
  const [usdaFoods, setUsdaFoods] = React.useState<
    Array<{
      id: string;
      name: string;
      kcal: number;
      protein: number;
      fat: number;
      carbs: number;
      fiber?: number;
      category?: string;
      tier?: string;
      description?: string;
    }>
  >([]);

  React.useEffect(() => {
    let ok = true;
    import('../../data/usda-foods')
      .then((m) => {
        if (ok && Array.isArray(m.USDA_FOODS)) setUsdaFoods(m.USDA_FOODS);
      })
      .catch(() => {});
    return () => {
      ok = false;
    };
  }, []);

  const allFoods = React.useMemo(() => {
    const customMapped = (() => {
      try {
        return loadCustomFoods().map((c) => customFoodToFoodItem(c));
      } catch {
        return [];
      }
    })();
    const usdaMapped = usdaFoods.map((f) => ({
      ...f,
      category: f.category || 'other',
      tier: f.tier || 'standard',
      fiber: f.fiber || 0,
      gi: 0,
      servingSize: '100g',
      allergens: [],
      isVegetarian: false,
      isVegan: false,
      isGlutenFree: false,
      isDairyFree: false,
      dietTags: [] as string[],
      description: f.description || '',
      micros: {},
    }));
    const rawPool: any[] = [
      ...(FOOD_DB as any[]),
      ...(RU_RETAIL_FOODS as any[]),
      ...(RU_CAFE_FOODS as any[]),
      ...(RU_DELI_FOODS as any[]),
      ...(FIBER_FOODS as any[]),
      ...customMapped,
      ...usdaMapped,
    ];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const out: any[] = [];
    for (const item of rawPool) {
      if (!item || !item.name) continue;
      const idKey = String(item.id || item.name);
      const nameKey = String(item.name).toLowerCase().replace(/\s+/g, ' ').trim();
      if (seenIds.has(idKey) || seenNames.has(nameKey)) continue;
      seenIds.add(idKey);
      seenNames.add(nameKey);
      out.push(item);
    }
    return out;
  }, [usdaFoods]);

  const categories = React.useMemo(
    () => [...new Set(allFoods.map((f) => f.category).filter(Boolean) as string[])],
    [allFoods],
  );
  const toggleFav = (food: {
    id: string;
    name: string;
    kcal: number;
    protein: number;
    fat: number;
    carbs: number;
    category?: string;
    fiber?: number;
    micros?: Record<string, number>;
    servingSize?: string;
    defaultPortion?: number;
  }) => {
    const fid = String(food.id || food.name);
    if (favIds.has(fid)) {
      removeFavorite(fid);
      setFavIds((prev) => {
        const next = new Set(prev);
        next.delete(fid);
        return next;
      });
      setCatNotice({ text: `Убрано из избранного: ${food.name}`, ok: true });
    } else {
      addFavorite({
        id: fid,
        name: food.name,
        kcal: food.kcal,
        protein: food.protein,
        fat: food.fat,
        carbs: food.carbs,
        category: food.category,
        fiber: food.fiber,
        micros: food.micros,
        servingSize: food.servingSize,
        defaultPortion: food.defaultPortion,
      });
      setFavIds((prev) => new Set(prev).add(fid));
      setCatNotice({ text: `⭐ В избранном: ${food.name}`, ok: true });
    }
  };
  const addCatalogToDiary = (food: any) => {
    try {
      const qty = servingQtyGrams(food) || Number(food.defaultPortion) || 100;
      const ratio = qty / 100;
      const targetDate = readSelectedDiaryDate();
      const targetMeal = catTargetMeal || mealForNow();
      addMealEntryV2(targetDate, targetMeal, {
        foodId: String(food.id || food.name),
        name: food.name,
        kcal: Math.round((Number(food.kcal) || 0) * ratio),
        p: Math.round((Number(food.protein) || 0) * ratio * 10) / 10,
        f: Math.round((Number(food.fat) || 0) * ratio * 10) / 10,
        c: Math.round((Number(food.carbs) || 0) * ratio * 10) / 10,
        qty,
        category: food.category,
        micros: addFiberMicros(food.micros, food as any, qty),
      });
      window.dispatchEvent(new Event('he-diary-updated'));
      const dateNote = targetDate !== localIsoDate() ? ` · ${selectedDateLabel(targetDate)}` : '';
      setCatNotice({ text: `✅ Добавлено в дневник (${targetMeal}${dateNote}): ${food.name} (${qty}г)`, ok: true });
    } catch {
      setCatNotice({ text: '⚠ Не удалось добавить в дневник', ok: false });
    }
  };
  const addCatalogToCart = (food: any) => {
    const qty = servingQtyGrams(food) || 100;
    const ratio = qty / 100;
    const ok = addToCart({
      name: food.name,
      kcal: Math.round((Number(food.kcal) || 0) * ratio),
      amount: qty,
      category: food.category || 'other',
      protein: Math.round((Number(food.protein) || 0) * ratio * 10) / 10,
      fat: Math.round((Number(food.fat) || 0) * ratio * 10) / 10,
      carbs: Math.round((Number(food.carbs) || 0) * ratio * 10) / 10,
    });
    setCatNotice({
      text: ok ? `🛒 В корзине: ${food.name} (${qty}г)` : '⚠ Не удалось добавить в корзину',
      ok,
    });
  };
  const filtered = React.useMemo(() => {
    const q = (catSearch || '').toLowerCase().replace(/ё/g, 'е').trim();
    let result = allFoods;
    if (catStore !== 'all') {
      result = result.filter((f: any) => Array.isArray(f.stores) && f.stores.includes(catStore));
    }
    if (catFilter !== 'all') result = result.filter((f: any) => f.category === catFilter);
    if (showExclusive) result = result.filter((f: any) => f.tier === 'max');
    if (catDiet === 'high_protein') result = result.filter((f: any) => (Number(f.protein) || 0) >= 15);
    else if (catDiet === 'low_gi') result = result.filter((f: any) => (Number(f.gi) || 0) > 0 && Number(f.gi) <= 45);
    else if (catDiet === 'high_fiber') result = result.filter((f: any) => (Number(f.fiber) || 0) >= 4);
    else if (catDiet === 'lactose_free')
      result = result.filter((f: any) => {
        if (f.isDairyFree) return true;
        if (Array.isArray(f.allergens) && f.allergens.includes('dairy')) return false;
        const label = `${f.name || ''} ${f.brand || ''}`.toLowerCase();
        if (/(alpro|planto|nemoloko|овсян|миндал|соев|кокос|безлактоз|без лактоз)/i.test(label)) return true;
        return f.category !== 'dairy';
      });
    if (q) {
      const digitsOnly = q.replace(/\D/g, '');
      const barcodeHit =
        digitsOnly.length >= 8 && /^\d+$/.test(q.replace(/[\s-]+/g, '')) ? findRuRetailByBarcode(digitsOnly) : null;
      if (barcodeHit) {
        result = [barcodeHit];
      } else if (q.length >= 2) {
        result = searchLocalFoods(result, catSearch, 120).map((m) => m.item);
      } else {
        const norm = (s: string) => (s || '').toLowerCase().replace(/ё/g, 'е');
        result = result.filter(
          (f: any) => norm(f.name).includes(q) || norm(f.description).includes(q) || norm(f.category).includes(q),
        );
      }
    }
    if (catSort === 'kcal') result = [...result].sort((a: any, b: any) => (a.kcal || 0) - (b.kcal || 0));
    else if (catSort === 'protein') result = [...result].sort((a: any, b: any) => (b.protein || 0) - (a.protein || 0));
    else if (catSort === 'fiber') result = [...result].sort((a: any, b: any) => (b.fiber || 0) - (a.fiber || 0));
    else if (catSort === 'quality')
      result = [...result].sort((a: any, b: any) => (b.bb_quality_score || 0) - (a.bb_quality_score || 0));
    else if (catSort === 'gi') result = [...result].sort((a: any, b: any) => (a.gi || 999) - (b.gi || 999));
    return result.slice(0, 120);
  }, [catFilter, catStore, catDiet, catSort, catSearch, showExclusive, allFoods]);
  const [catInternet, setCatInternet] = React.useState<any[]>([]);
  const [catSearching, setCatSearching] = React.useState(false);
  const [catRetail, setCatRetail] = React.useState<RetailProduct[]>([]);
  const [catSearchingRetail, setCatSearchingRetail] = React.useState(false);
  React.useEffect(() => {
    const q = catSearch.trim();
    const forced = onlineForceSeq > 0;
    if (!q || q.length < (forced ? 2 : 3) || (!forced && filtered.length >= 6)) {
      if (!forced) {
        setCatInternet([]);
        setCatRetail([]);
      }
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        if (cancelled || controller.signal.aborted) return;
        setCatSearching(true);
        setCatSearchingRetail(true);
        searchOFF(q, 8)
          .then((res) => {
            if (cancelled || controller.signal.aborted) return;
            const mapped = res
              .map(productToFoodItem as any)
              .filter((f: any) => f && f.kcal > 0)
              .slice(0, 6);
            setCatInternet(mapped);
          })
          .catch(() => {
            if (!cancelled) setCatInternet([]);
          })
          .finally(() => {
            if (!cancelled) setCatSearching(false);
          });
        searchRetailProducts(q, RETAIL_RESULT_LIMIT)
          .then((res) => {
            if (!cancelled && !controller.signal.aborted)
              setCatRetail(res.available ? res.items.slice(0, RETAIL_RESULT_LIMIT) : []);
          })
          .catch(() => {
            if (!cancelled) setCatRetail([]);
          })
          .finally(() => {
            if (!cancelled) setCatSearchingRetail(false);
          });
      },
      forced ? 0 : 450,
    );
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [catSearch, onlineForceSeq]);
  const toggleExpanded = (id: string) => setCatExpanded((prev) => (prev === id ? null : id));
  const exclusiveCount = allFoods.filter((f: any) => f.tier === 'max').length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <ModernHero
        icon="📦"
        title="Каталог продуктов"
        subtitle="FOOD_DB + Гастрономия РФ + Клетчатка + USDA + Свои — с BB-оценкой, фильтрами, сортировкой и поиском онлайн."
        count={allFoods.length}
        stats={[
          { k: 'Всего', v: allFoods.length, sub: 'позиций', col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
          { k: 'Категорий', v: categories.length, sub: 'групп', col: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
          { k: 'Exclusive', v: exclusiveCount, sub: 'max tier', col: '#a78bfa', bg: 'rgba(167,139,250,0.08)' },
        ]}
      />
      <div style={{ ...modernCardBg, padding: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <ModernSearch
              value={catSearch}
              onChange={setCatSearch}
              placeholder="Поиск по названию, описанию, категории…"
            />
          </div>
          <button
            type="button"
            disabled={catSearch.trim().length < 2}
            onClick={() => setOnlineForceSeq((n) => n + 1)}
            style={{
              padding: '10px 14px',
              minHeight: 44,
              borderRadius: 12,
              border: '1px solid rgba(96,165,250,0.3)',
              background: catSearch.trim().length >= 2 ? 'rgba(96,165,250,0.14)' : 'rgba(255,255,255,0.04)',
              color: catSearch.trim().length >= 2 ? '#60a5fa' : 'rgba(255,255,255,0.4)',
              fontSize: 12,
              fontWeight: 700,
              cursor: catSearch.trim().length >= 2 ? 'pointer' : 'not-allowed',
              whiteSpace: 'nowrap',
            }}
          >
            🔍 Найти онлайн
          </button>
        </div>
        {catNotice && (
          <div
            role="status"
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 10,
              fontSize: 11,
              background: catNotice.ok ? 'rgba(0,230,138,0.10)' : 'rgba(245,158,11,0.10)',
              border: `1px solid ${catNotice.ok ? 'rgba(0,230,138,0.25)' : 'rgba(245,158,11,0.25)'}`,
              color: catNotice.ok ? '#00e68a' : '#fbbf24',
            }}
          >
            {catNotice.text}
          </div>
        )}
        <div style={{ marginTop: 10 }}>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: 'rgba(255,255,255,0.55)',
              letterSpacing: 0.6,
              textTransform: 'uppercase',
              marginBottom: 6,
            }}
          >
            Категории
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <ModernPill
              active={catFilter === 'all' && !showExclusive}
              onClick={() => {
                setShowExclusive(false);
                setCatFilter('all');
              }}
            >{`Все (${allFoods.length})`}</ModernPill>
            {categories.map((c) => {
              const count = allFoods.filter((f) => f.category === c).length;
              return (
                <ModernPill
                  key={c}
                  active={catFilter === c && !showExclusive}
                  onClick={() => {
                    setShowExclusive(false);
                    setCatFilter(c);
                  }}
                >{`${CATEGORY_LABELS[c] || c} (${count})`}</ModernPill>
              );
            })}
            <ModernPill
              active={showExclusive}
              onClick={() => {
                setShowExclusive((e) => !e);
                setCatFilter('all');
              }}
              accent="#a78bfa"
            >{`⭐ Exclusive (${exclusiveCount})`}</ModernPill>
          </div>
        </div>
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>Сеть / МП:</span>
            <ModernPill active={catStore === 'all'} onClick={() => setCatStore('all')} accent="#00e68a">
              Все сети
            </ModernPill>
            {(Object.keys(RU_RETAIL_STORES) as RuRetailStoreId[]).map((sid) => {
              const st = RU_RETAIL_STORES[sid];
              return (
                <ModernPill
                  key={sid}
                  active={catStore === sid}
                  onClick={() => setCatStore(catStore === sid ? 'all' : sid)}
                  accent={st.color}
                >
                  {st.emoji} {st.shortLabel}
                </ModernPill>
              );
            })}
          </div>
          <div
            role="radiogroup"
            aria-label="Приём пищи для добавления из каталога"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
          >
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>В дневник →</span>
            {(['Завтрак', 'Обед', 'Ужин', 'Перекус'] as const).map((m) => {
              const active = catTargetMeal === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setCatTargetMeal(m)}
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 10,
                    border: active
                      ? '1px solid rgba(0,230,138,0.45)'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: active ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                    color: active ? '#00e68a' : 'rgba(255,255,255,0.78)',
                    fontSize: 11,
                    fontWeight: active ? 700 : 500,
                    cursor: 'pointer',
                  }}
                >
                  {m}
                </button>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>Фильтр:</span>
            {[
              { id: 'all', l: 'Все' },
              { id: 'high_protein', l: '🥩 Белок ≥15г' },
              { id: 'low_gi', l: '📉 Низкий ГИ ≤45' },
              { id: 'high_fiber', l: '🌾 Клетчатка ≥4г' },
              { id: 'lactose_free', l: '🥛 Без лактозы' },
            ].map((d) => (
              <ModernPill key={d.id} active={catDiet === d.id} onClick={() => setCatDiet(d.id as any)} accent="#60a5fa">
                {d.l}
              </ModernPill>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>Сортировка:</span>
            {[
              { id: 'default', l: 'По умолчанию' },
              { id: 'protein', l: 'Белок ↓' },
              { id: 'fiber', l: 'Клетчатка ↓' },
              { id: 'kcal', l: 'Ккал ↑' },
              { id: 'quality', l: 'BB-оценка ↓' },
              { id: 'gi', l: 'ГИ ↑' },
            ].map((s) => (
              <ModernPill key={s.id} active={catSort === s.id} onClick={() => setCatSort(s.id as any)} accent="#fbbf24">
                {s.l}
              </ModernPill>
            ))}
          </div>
        </div>
        {(catFilter !== 'all' || catStore !== 'all' || catDiet !== 'all') && !showExclusive && (
          <div
            style={{
              marginTop: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: '#00e68a',
                background: 'rgba(0,230,138,0.10)',
                padding: '5px 10px',
                borderRadius: 999,
                border: '1px solid rgba(0,230,138,0.18)',
              }}
            >
              🔍 {catStore !== 'all' ? `${RU_RETAIL_STORES[catStore].label} · ` : ''}
              {CATEGORY_LABELS[catFilter] || (catFilter === 'all' ? 'Каталог' : catFilter)} — {filtered.length} из{' '}
              {allFoods.length}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const batch = filtered.slice(0, 5);
                    let added = 0;
                    for (const item of batch) {
                      const qty = servingQtyGrams(item) || 100;
                      const ratio = qty / 100;
                      if (
                        addToCart({
                          name: item.name,
                          kcal: Math.round((Number(item.kcal) || 0) * ratio),
                          amount: qty,
                          category: item.category || 'other',
                          protein: Math.round((Number(item.protein) || 0) * ratio * 10) / 10,
                          fat: Math.round((Number(item.fat) || 0) * ratio * 10) / 10,
                          carbs: Math.round((Number(item.carbs) || 0) * ratio * 10) / 10,
                        })
                      ) {
                        added += 1;
                      }
                    }
                    setCatNotice({
                      text: added > 0 ? `🛒 Добавлено в корзину (топ-${added}): ${added} шт.` : '⚠ Не удалось добавить',
                      ok: added > 0,
                    });
                  }}
                  style={{
                    minHeight: 44,
                    padding: '6px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(251,191,36,0.35)',
                    background: 'rgba(251,191,36,0.12)',
                    color: '#fbbf24',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  🛒 В корзину (топ-5)
                </button>
              )}
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>{showExclusive ? 'Exclusive' : ''}</span>
            </div>
          </div>
        )}
      </div>
      {compareIds.length > 0 &&
        (() => {
          const pair = compareIds.map((id) => allFoods.find((x: any) => String(x.id || x.name) === id)).filter(Boolean);
          if (pair.length === 0) return null;
          return (
            <div
              className="nutrition-cat-compare"
              style={{
                ...modernCardBg,
                padding: 12,
                border: '1px solid rgba(96,165,250,0.3)',
                marginBottom: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#93c5fd' }}>⚖ Сравнение ({pair.length}/2)</span>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  style={{
                    minHeight: 44,
                    padding: '4px 10px',
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'rgba(255,255,255,0.04)',
                    color: 'rgba(255,255,255,0.8)',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ✕ Очистить
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: pair.length > 1 ? '1fr 1fr' : '1fr', gap: 8 }}>
                {pair.map((p: any) => {
                  const pPer100 = p.kcal > 0 ? Math.round(((Number(p.protein) || 0) / p.kcal) * 1000) / 10 : 0;
                  return (
                    <div
                      key={String(p.id || p.name)}
                      style={{
                        background: 'var(--surface-2, #181d26)',
                        borderRadius: 12,
                        padding: 10,
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 4 }}>{p.name}</div>
                      <div style={{ fontSize: 11, color: '#00e68a', fontWeight: 800 }}>{p.kcal} ккал / 100 г</div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', marginTop: 3 }}>
                        Б {p.protein} • Ж {p.fat} • У {p.carbs} • Кл. {p.fiber || 0} г
                      </div>
                      <div style={{ fontSize: 10, color: '#93c5fd', marginTop: 2, fontWeight: 700 }}>
                        Белок / 100 ккал: {pPer100} г
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 8 }}>
        {filtered.map((f) => {
          const isExpanded = catExpanded === f.id;
          const isFav = favIds.has(String(f.id || f.name));
          const bbScore = (f as any).bb_quality_score;
          const scoreCol = bbScore
            ? bbScore >= 7
              ? '#00e68a'
              : bbScore >= 5
                ? '#f59e0b'
                : '#ef4444'
            : 'rgba(255,255,255,0.25)';
          return (
            <div
              key={f.id}
              style={{
                padding: 12,
                borderRadius: 16,
                background: 'var(--surface-2, #181d26)',
                border: isExpanded
                  ? '1px solid rgba(0,230,138,0.14)'
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                boxShadow: '0 4px 16px rgba(0,0,0,0.16)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                      }}
                    >
                      {f.category === 'protein'
                        ? '🥩'
                        : f.category === 'dairy'
                          ? '🥛'
                          : f.category === 'grain'
                            ? '🌾'
                            : f.category === 'carb'
                              ? '🥔'
                              : f.category === 'veg_fruit'
                                ? '🥦'
                                : f.category === 'fat'
                                  ? '🧈'
                                  : f.category === 'supplement'
                                    ? '💊'
                                    : '📦'}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>{f.name}</span>
                    {bbScore !== undefined && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 999,
                          background: scoreCol + '14',
                          color: scoreCol,
                          border: `1px solid ${scoreCol}30`,
                        }}
                      >
                        {bbScore.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      color: 'rgba(255,255,255,0.55)',
                      marginTop: 3,
                      letterSpacing: 0.2,
                      textTransform: 'uppercase',
                    }}
                  >
                    {CATEGORY_LABELS[f.category] || f.category} • {f.servingSize || '100г'}
                  </div>
                  {Array.isArray((f as any).stores) && (f as any).stores.length > 0 && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                      {((f as any).stores as RuRetailStoreId[]).slice(0, 3).map((sid) => {
                        const st = RU_RETAIL_STORES[sid];
                        if (!st) return null;
                        return (
                          <span
                            key={sid}
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: 999,
                              background: `${st.color}18`,
                              color: st.color,
                              border: `1px solid ${st.color}30`,
                            }}
                          >
                            {st.emoji} {st.shortLabel}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => toggleExpanded(f.id)}
                  aria-label={isExpanded ? 'Свернуть детали' : 'Развернуть детали'}
                  title={isExpanded ? 'Свернуть' : 'Подробнее'}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: isExpanded ? 'rgba(0,230,138,0.10)' : 'rgba(255,255,255,0.04)',
                    color: isExpanded ? '#00e68a' : 'rgba(255,255,255,0.65)',
                    cursor: 'pointer',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {isExpanded ? '▲' : '▼'}
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                {[
                  { l: 'ккал', v: f.kcal, col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
                  { l: 'Б', v: f.protein, col: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
                  { l: 'Ж', v: f.fat, col: '#fbbf24', bg: 'rgba(251,191,36,0.08)' },
                  { l: 'У', v: f.carbs, col: '#fb923c', bg: 'rgba(251,146,60,0.08)' },
                ].map((b) => (
                  <div
                    key={b.l}
                    style={{
                      background: b.bg,
                      border: `1px solid ${b.col}18`,
                      borderRadius: 10,
                      padding: '5px 2px',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: 'rgba(255,255,255,0.55)',
                        letterSpacing: 0.3,
                        textTransform: 'uppercase',
                      }}
                    >
                      {b.l}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: b.col }}>{b.v}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addCatalogToDiary(f);
                  }}
                  style={{
                    flex: 1.3,
                    padding: '10px 8px',
                    borderRadius: 12,
                    border: '1px solid rgba(0,230,138,0.28)',
                    background: 'rgba(0,230,138,0.12)',
                    color: '#00e68a',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  ＋ В дневник
                </button>
                <button
                  type="button"
                  aria-label={`Сравнить ${f.name}`}
                  aria-pressed={compareIds.includes(String(f.id || f.name))}
                  onClick={(e) => {
                    e.stopPropagation();
                    const key = String(f.id || f.name);
                    setCompareIds((prev) =>
                      prev.includes(key) ? prev.filter((id) => id !== key) : [...prev.slice(-1), key],
                    );
                  }}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    padding: '8px',
                    borderRadius: 12,
                    border: compareIds.includes(String(f.id || f.name))
                      ? '1px solid rgba(96,165,250,0.6)'
                      : '1px solid rgba(255,255,255,0.1)',
                    background: compareIds.includes(String(f.id || f.name))
                      ? 'rgba(96,165,250,0.18)'
                      : 'rgba(255,255,255,0.04)',
                    color: compareIds.includes(String(f.id || f.name)) ? '#93c5fd' : 'rgba(255,255,255,0.75)',
                    cursor: 'pointer',
                    fontSize: 14,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  ⚖
                </button>
                <button
                  type="button"
                  aria-label="Добавить в корзину"
                  onClick={(e) => {
                    e.stopPropagation();
                    addCatalogToCart(f);
                  }}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid rgba(96,165,250,0.22)',
                    background: 'rgba(96,165,250,0.08)',
                    color: '#60a5fa',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    minWidth: 44,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  🛒
                </button>
                <button
                  type="button"
                  aria-label={isFav ? 'Убрать из избранного' : 'В избранное'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFav(f);
                  }}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: isFav ? '1px solid rgba(251,191,36,0.4)' : '1px solid rgba(139,92,246,0.22)',
                    background: isFav ? 'rgba(251,191,36,0.14)' : 'rgba(139,92,246,0.08)',
                    color: isFav ? '#fbbf24' : '#a78bfa',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 700,
                    minWidth: 44,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {isFav ? '⭐' : '☆'}
                </button>
              </div>
              {isExpanded &&
                (() => {
                  const m = (f as any).macro_100g || {};
                  const aa = (f as any).amino_acid_profile_100g || {};
                  const el = (f as any).electrolytes_100g || {};
                  const vit = (f as any).vitamins_100g || {};
                  const tr = (f as any).trace_elements_100g || {};
                  const bio = (f as any).bioactive_compounds_100g || {};
                  const gt = (f as any).gastro_tags || {};
                  const mf = (f as any).metabolic_flags || {};
                  const satFat = m.fats_saturated ?? (getMicro(f, 'SatFat') || undefined);
                  const omega3 = m.omega_3_mg ?? (getMicro(f, 'Omega3') || undefined);
                  const chol = m.cholesterol_mg ?? (getMicro(f, 'Cholesterol') || undefined);
                  const naVal = el.sodium_mg ?? (getMicro(f, 'Na') || undefined);
                  const kVal = el.potassium_mg ?? (getMicro(f, 'K') || undefined);
                  const mgVal = el.magnesium_mg ?? (getMicro(f, 'Mg') || undefined);
                  const caVal = el.calcium_mg ?? (getMicro(f, 'Ca') || undefined);
                  const vitA = vit.vitamin_a_mcg ?? (getMicro(f, 'VitA') || undefined);
                  const vitC = vit.vitamin_c_mg ?? (getMicro(f, 'VitC') || undefined);
                  const vitD = vit.vitamin_d_mcg ?? (getMicro(f, 'VitD') || undefined);
                  const feVal = tr.iron_total_mg ?? (getMicro(f, 'Fe') || undefined);
                  const znVal = tr.zinc_mg ?? (getMicro(f, 'Zn') || undefined);
                  const seVal = tr.selenium_mcg ?? (getMicro(f, 'Se') || undefined);
                  const row = (items: any[], color = 'rgba(255,255,255,0.75)') => (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4, fontSize: 10, color }}>
                      {items.filter(Boolean).map((it: any, i: number) => (
                        <span key={i}>{typeof it === 'string' ? it : it}</span>
                      ))}
                    </div>
                  );
                  return (
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 12,
                        background: 'var(--surface-1, #12161d)',
                        border: '1px solid rgba(255,255,255,0.04)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {f.description && (
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                          {f.description}
                        </div>
                      )}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 10 }}>
                        <span>
                          ⏱ ГИ: {f.gi ?? '—'} | ИИ: {m.insulin_index ?? '—'}
                        </span>
                        <span>⚡ Клетчатка: {f.fiber ?? '—'}г</span>
                        {m.proteins_animal !== undefined && <span>🥩 Жив.белок: {m.proteins_animal}г</span>}
                        {m.proteins_plant !== undefined && <span>🌱 Раст.белок: {m.proteins_plant}г</span>}
                        {satFat !== undefined && <span>🧈 Насыщ: {satFat}г</span>}
                        {omega3 !== undefined && <span>🐟 Омега-3: {omega3}мг</span>}
                        {chol !== undefined && <span>🫀 Хол: {chol}мг</span>}
                      </div>
                      {aa.leucine_mg !== undefined &&
                        row(
                          [
                            <span key="a" style={{ color: '#a78bfa' }}>
                              🧬 АК:
                            </span>,
                            <span key="b">лей {aa.leucine_mg}мг</span>,
                            aa.isoleucine_mg !== undefined && <span key="c">• илей {aa.isoleucine_mg}мг</span>,
                            aa.valine_mg !== undefined && <span key="d">• вал {aa.valine_mg}мг</span>,
                          ],
                          '#a78bfa',
                        )}
                      {(naVal !== undefined || kVal !== undefined || mgVal !== undefined || caVal !== undefined) &&
                        row(
                          [
                            <span key="a" style={{ color: '#60a5fa' }}>
                              ⚡ Эл:
                            </span>,
                            naVal !== undefined && <span key="b">Na {naVal}мг</span>,
                            kVal !== undefined && <span key="c">• K {kVal}мг</span>,
                            mgVal !== undefined && <span key="d">• Mg {mgVal}мг</span>,
                            caVal !== undefined && <span key="e">• Ca {caVal}мг</span>,
                          ],
                          '#60a5fa',
                        )}
                      {(vitA !== undefined || vitC !== undefined || vitD !== undefined) &&
                        row(
                          [
                            <span key="a" style={{ color: '#f97316' }}>
                              💊 Вит:
                            </span>,
                            vitA !== undefined && <span key="b">A {vitA}мкг</span>,
                            vitC !== undefined && <span key="c">• C {vitC}мг</span>,
                            vitD !== undefined && <span key="d">• D {vitD}мкг</span>,
                          ],
                          '#f97316',
                        )}
                      {(feVal !== undefined || znVal !== undefined || seVal !== undefined) &&
                        row(
                          [
                            <span key="a" style={{ color: '#22c55e' }}>
                              ⚙️ Микро:
                            </span>,
                            feVal !== undefined && <span key="b">Fe {feVal}мг</span>,
                            znVal !== undefined && <span key="c">• Zn {znVal}мг</span>,
                            seVal !== undefined && <span key="d">• Se {seVal}мкг</span>,
                          ],
                          '#22c55e',
                        )}
                      {bio.creatine_mg !== undefined && (
                        <div style={{ fontSize: 10, color: '#a78bfa' }}>
                          🧪 креатин {bio.creatine_mg}мг{' '}
                          {bio.beta_alanine_mg !== undefined ? `• β-ала ${bio.beta_alanine_mg}мг` : ''}{' '}
                          {bio.taurine_mg !== undefined ? `• тау ${bio.taurine_mg}мг` : ''}
                        </div>
                      )}
                      {(gt.fodmap_group || mf.atherogenic_potential || mf.anabolic_potential) && (
                        <div
                          style={{
                            fontSize: 10,
                            color: 'rgba(255,255,255,0.6)',
                            display: 'flex',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          {gt.fodmap_group && <span>FODMAP {gt.fodmap_group}</span>}
                          {mf.atherogenic_potential === 'HIGH' && <span style={{ color: '#ef4444' }}>🚨 Атероген</span>}
                          {mf.anabolic_potential === 'HIGH' && <span style={{ color: '#00e68a' }}>💪 Анабол</span>}
                        </div>
                      )}
                    </div>
                  );
                })()}
            </div>
          );
        })}
      </div>
      {catSearching && (
        <div
          style={{
            ...modernCardBg,
            padding: 12,
            textAlign: 'center',
            fontSize: 11,
            color: 'rgba(96,165,250,0.8)',
            border: '1px solid rgba(59,130,246,0.12)',
            background: 'rgba(59,130,246,0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              border: '2px solid rgba(96,165,250,0.3)',
              borderTop: '2px solid #60a5fa',
              borderRadius: '50%',
              display: 'inline-block',
              animation: 'spin 0.8s linear infinite',
            }}
          />{' '}
          🌐 Ищем в базе РФ...
        </div>
      )}
      {catInternet.length > 0 && (
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#60a5fa',
              marginBottom: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            🌐 Найдено в интернете (РФ){' '}
            <span
              style={{
                fontSize: 9,
                padding: '2px 6px',
                borderRadius: 999,
                background: 'rgba(59,130,246,0.12)',
                border: '1px solid rgba(59,130,246,0.18)',
              }}
            >
              {catInternet.length}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 8 }}>
            {catInternet.map((f) => {
              const isExpanded = catExpanded === f.id;
              const isFav = favIds.has(String(f.id || f.name));
              return (
                <div
                  key={f.id}
                  style={{
                    padding: 12,
                    borderRadius: 16,
                    background: 'var(--surface-2, #181d26)',
                    border: isExpanded
                      ? '1px solid rgba(59,130,246,0.18)'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.16)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 8,
                            background: 'rgba(59,130,246,0.12)',
                            border: '1px solid rgba(59,130,246,0.18)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                          }}
                        >
                          🌐
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>{f.name}</span>
                      </div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 3 }}>
                        {f.brand || 'Интернет'} • {f.servingSize || '100г'}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: 'rgba(59,130,246,0.12)',
                        color: '#60a5fa',
                        border: '1px solid rgba(59,130,246,0.18)',
                      }}
                    >
                      RF
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                    {[
                      { l: 'ккал', v: f.kcal, col: '#60a5fa', bg: 'rgba(59,130,246,0.08)' },
                      { l: 'Б', v: f.protein, col: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
                      { l: 'Ж', v: f.fat, col: '#fbbf24', bg: 'rgba(251,191,36,0.08)' },
                      { l: 'У', v: f.carbs, col: '#fb923c', bg: 'rgba(251,146,60,0.08)' },
                    ].map((b) => (
                      <div
                        key={b.l}
                        style={{
                          background: b.bg,
                          border: `1px solid ${b.col}18`,
                          borderRadius: 10,
                          padding: '5px 2px',
                          textAlign: 'center',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: 'rgba(255,255,255,0.55)',
                            letterSpacing: 0.3,
                            textTransform: 'uppercase',
                          }}
                        >
                          {b.l}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: b.col }}>{b.v}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => addCatalogToDiary(f)}
                      style={{
                        flex: 1.3,
                        padding: '10px 8px',
                        borderRadius: 12,
                        border: '1px solid rgba(0,230,138,0.28)',
                        background: 'rgba(0,230,138,0.12)',
                        color: '#00e68a',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontWeight: 700,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                      }}
                    >
                      ＋ В дневник
                    </button>
                    <button
                      type="button"
                      aria-label="Добавить в корзину"
                      onClick={() => addCatalogToCart(f)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: '1px solid rgba(96,165,250,0.22)',
                        background: 'rgba(96,165,250,0.08)',
                        color: '#60a5fa',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 700,
                        minWidth: 44,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      🛒
                    </button>
                    <button
                      type="button"
                      aria-label={isFav ? 'Убрать из избранного' : 'В избранное'}
                      onClick={() => toggleFav(f)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: isFav ? '1px solid rgba(251,191,36,0.4)' : '1px solid rgba(59,130,246,0.22)',
                        background: isFav ? 'rgba(251,191,36,0.14)' : 'rgba(59,130,246,0.08)',
                        color: isFav ? '#fbbf24' : '#60a5fa',
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 700,
                        minWidth: 44,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {isFav ? '⭐' : '☆'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {(catSearchingRetail || catRetail.length > 0) && (
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#00e68a',
              marginBottom: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            🏪 Супермаркеты РФ{' '}
            {catRetail.length > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: '2px 6px',
                  borderRadius: 999,
                  background: 'rgba(0,230,138,0.12)',
                  border: '1px solid rgba(0,230,138,0.18)',
                }}
              >
                {catRetail.length}
              </span>
            )}
          </div>
          {catSearchingRetail && catRetail.length === 0 && (
            <div style={{ textAlign: 'center', fontSize: 11, color: 'rgba(0,230,138,0.8)', padding: 8 }}>
              🏪 Ищем в каталогах сетей…
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 8 }}>
            {catRetail.map((p) => {
              const meta = RETAIL_CHAINS[p.source];
              const retailId = `retail:${p.source}:${p.id}`;
              const isFav = favIds.has(retailId);
              const retailFood = retailToFoodItem(p) as any;
              return (
                <div
                  key={`${p.source}-${p.id}`}
                  style={{
                    padding: 12,
                    borderRadius: 16,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid rgba(0,230,138,0.10)',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.16)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '3px 7px',
                            borderRadius: 999,
                            background: `${meta.color}1c`,
                            color: meta.color,
                            border: `1px solid ${meta.color}35`,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {meta.emoji} {meta.label}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>{p.name}</span>
                      </div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 3 }}>
                        {[p.brand, p.weight].filter(Boolean).join(' • ') || meta.label} • на 100 г
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: 'rgba(0,230,138,0.12)',
                        color: '#00e68a',
                        border: '1px solid rgba(0,230,138,0.18)',
                      }}
                    >
                      🏪
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                    {[
                      { l: 'ккал', v: p.kcal, col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
                      { l: 'Б', v: p.protein, col: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
                      { l: 'Ж', v: p.fat, col: '#fbbf24', bg: 'rgba(251,191,36,0.08)' },
                      { l: 'У', v: p.carbs, col: '#fb923c', bg: 'rgba(251,146,60,0.08)' },
                    ].map((b) => (
                      <div
                        key={b.l}
                        style={{
                          background: b.bg,
                          border: `1px solid ${b.col}18`,
                          borderRadius: 10,
                          padding: '5px 2px',
                          textAlign: 'center',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: 'rgba(255,255,255,0.55)',
                            letterSpacing: 0.3,
                            textTransform: 'uppercase',
                          }}
                        >
                          {b.l}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: b.col }}>{b.v}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => addCatalogToDiary({ ...retailFood, id: retailId, name: p.name })}
                      style={{
                        flex: 1.3,
                        padding: '10px 8px',
                        borderRadius: 12,
                        border: '1px solid rgba(0,230,138,0.28)',
                        background: 'rgba(0,230,138,0.12)',
                        color: '#00e68a',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontWeight: 700,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                      }}
                    >
                      ＋ В дневник
                    </button>
                    <button
                      type="button"
                      aria-label="Добавить в корзину"
                      onClick={() => addCatalogToCart({ ...retailFood, id: retailId, name: p.name })}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: '1px solid rgba(96,165,250,0.22)',
                        background: 'rgba(96,165,250,0.08)',
                        color: '#60a5fa',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 700,
                        minWidth: 44,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      🛒
                    </button>
                    <button
                      type="button"
                      aria-label={isFav ? 'Убрать из избранного' : 'В избранное'}
                      onClick={() =>
                        toggleFav({
                          id: retailId,
                          name: p.name,
                          kcal: p.kcal,
                          protein: p.protein,
                          fat: p.fat,
                          carbs: p.carbs,
                          servingSize: (p as any).servingSize,
                          defaultPortion: (p as any).defaultPortion,
                        })
                      }
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: isFav ? '1px solid rgba(251,191,36,0.4)' : '1px solid rgba(0,230,138,0.18)',
                        background: isFav ? 'rgba(251,191,36,0.14)' : 'rgba(0,230,138,0.08)',
                        color: isFav ? '#fbbf24' : '#00e68a',
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 700,
                        minWidth: 44,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {isFav ? '⭐' : '☆'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {filtered.length === 0 &&
        catInternet.length === 0 &&
        catRetail.length === 0 &&
        !catSearching &&
        !catSearchingRetail && (
          <div style={{ ...modernCardBg, padding: 24, textAlign: 'center' }}>
            <div style={{ fontSize: 22 }}>🔍</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginTop: 6 }}>Ничего не нашлось</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>
              Попробуй сбросить фильтр или изменить запрос — или проверь написание «Ратимир»
            </div>
          </div>
        )}
    </div>
  );
};
const RecipesTab = RecipesTabModern;
const RESTAURANT_CUISINE: Record<string, string[]> = {
  russian: [
    'харчо',
    'лагман',
    'долма',
    'хачапури',
    'чебуреки',
    'пян-се',
    'шницель',
    'котлета по-киевски',
    'бефстроганов',
    'щавелевый суп',
  ],
  asian: [
    'рамен',
    'жареный рис',
    'курица терияки',
    'вок',
    'поке',
    'том ям',
    'мисо суп',
    'оладьи',
    'курица карри',
    'греческий',
    'оладьи',
  ],
  italian: ['пицца'],
  fastfood: [
    'шаурма',
    'бургер',
    'kfc',
    'mcdonald',
    'burger king',
    'макнаггетс',
    'big mac',
    'whopper',
    'вкусно и точка',
    'биг смоук',
    'чизбургер',
    'чизбургер',
    'лонг чикен',
    'twister',
    'твистер',
    'боксмастер',
    'гриль-ролл',
    'куриные фри',
    'наггетс',
    'цезарь',
    'картофель фри',
    'луковые кольца',
    'фалафель',
    'гирос',
    'сэндвич с тунцом',
    'картофель фри',
  ],
};
function detectCuisine(name: string): string {
  const low = name.toLowerCase();
  for (const [cuisine, keywords] of Object.entries(RESTAURANT_CUISINE)) {
    for (const kw of keywords) {
      if (low.includes(kw)) return cuisine;
    }
  }
  return 'fastfood';
}

const RestaurantTab: React.FC = () => {
  // FIX button-audit: тост умеет ошибку — сбой записи больше не глушится `catch {}`.
  const [rtToast, setRtToast] = React.useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const showRtToast = (msg: string, kind: 'ok' | 'error' = 'ok') => {
    setRtToast({ msg, kind });
    setTimeout(() => setRtToast(null), kind === 'error' ? 3200 : 2000);
  };
  const [g, setG] = React.useState<'all' | 'russian' | 'asian' | 'italian' | 'fastfood'>('all');
  const [cafeChain, setCafeChain] = React.useState<RuCafeChainId | 'all'>('all');
  const [rtTargetMeal, setRtTargetMeal] = React.useState<string>(() => mealForNow());
  const [search, setSearch] = React.useState('');
  const [highProteinOnly, setHighProteinOnly] = React.useState(false);
  const [under500Only, setUnder500Only] = React.useState(false);
  const [cuttingOnly, setCuttingOnly] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<'default' | 'protein' | 'kcal' | 'quality'>('default');
  const [portions, setPortions] = React.useState<Record<string, number>>({});
  const restaurantDishes = useMemo(() => {
    const base = FOOD_DB.filter((f) => f.category === 'fast_food');
    const seen = new Set(base.map((f) => f.name.toLowerCase().replace(/ё/g, 'е').trim()));
    const extra = RU_CAFE_FOODS.filter((f) => !seen.has(f.name.toLowerCase().replace(/ё/g, 'е').trim()));
    return [...(extra as any[]), ...(base as any[])];
  }, []);
  // FIX (аудит NUT-08): FOOD_DB хранит КБЖУ на 100 г, а «Порция ×1» — это порция
  // из servingSize (220 г бургера, 350 г рамена), а не 100 г. Считаем фактор порции.
  const servingG = (food: any): number => {
    const s = String(food?.servingSize || '');
    const m = s.match(/\((\d+(?:[.,]\d+)?)\s*(?:г|гр|мл)\)/i) || s.match(/^(\d+(?:[.,]\d+)?)\s*(?:г|гр|мл)/i);
    const n = m ? Number(m[1].replace(',', '.')) : NaN;
    return Number.isFinite(n) && n > 0 && n <= 2000 ? n : 100;
  };
  const portionFactor = (food: any, portion: number | undefined): number => (servingG(food) * (portion || 1)) / 100;
  const filtered = useMemo(() => {
    let list: any[] =
      cafeChain !== 'all'
        ? restaurantDishes.filter((f: any) => f.chain === cafeChain)
        : g === 'all'
          ? restaurantDishes
          : restaurantDishes.filter((f: any) => (f.cuisine || detectCuisine(f.name)) === g);
    if (cafeChain !== 'all' && g !== 'all') {
      list = list.filter((f: any) => (f.cuisine || detectCuisine(f.name)) === g);
    }
    if (search.trim()) {
      const q = search.trim();
      if (q.length >= 2) {
        list = searchLocalFoods(list, q, 120).map((m) => m.item);
      } else {
        const low = q.toLowerCase();
        list = list.filter((f) => (f.name || '').toLowerCase().includes(low));
      }
    }
    if (highProteinOnly) {
      list = list.filter((f) => f.protein * (servingG(f) / 100) >= 25);
    }
    if (under500Only) {
      list = list.filter((f) => f.kcal * (servingG(f) / 100) <= 500);
    }
    if (cuttingOnly) {
      list = list.filter((f) => {
        const portionKcal = f.kcal * (servingG(f) / 100);
        const pPer100Kcal = f.kcal > 0 ? (f.protein / f.kcal) * 100 : 0;
        return portionKcal <= 500 && pPer100Kcal >= 7;
      });
    }
    if (sortBy === 'protein') {
      list = [...list].sort((a, b) => b.protein * (servingG(b) / 100) - a.protein * (servingG(a) / 100));
    } else if (sortBy === 'kcal') {
      list = [...list].sort((a, b) => a.kcal * (servingG(a) / 100) - b.kcal * (servingG(b) / 100));
    } else if (sortBy === 'quality') {
      list = [...list].sort((a, b) => (b.bb_quality_score || 0) - (a.bb_quality_score || 0));
    }
    return list;
  }, [g, cafeChain, search, restaurantDishes, highProteinOnly, under500Only, cuttingOnly, sortBy]);
  const selectedIds = useMemo(() => Object.keys(portions), [portions]);
  const addRestaurantDishToDiary = (food: any, portion: number | undefined) => {
    try {
      const factor = portionFactor(food, portion);
      const qty = Math.max(10, Math.round(servingG(food) * (portion || 1)));
      const targetDate = readSelectedDiaryDate();
      const targetMeal = rtTargetMeal || mealForNow();
      addMealEntryV2(targetDate, targetMeal, {
        foodId: String(food.id || food.name),
        name: food.name,
        kcal: Math.round(food.kcal * factor),
        p: Math.round(food.protein * factor * 10) / 10,
        f: Math.round(food.fat * factor * 10) / 10,
        c: Math.round(food.carbs * factor * 10) / 10,
        qty,
        category: 'fast_food',
      });
      window.dispatchEvent(new Event('he-diary-updated'));
      const dateNote = targetDate !== localIsoDate() ? ` · ${selectedDateLabel(targetDate)}` : '';
      showRtToast(`✅ ${food.name} (${qty}г) → ${targetMeal}${dateNote}`);
    } catch {
      showRtToast('⚠ Не удалось добавить блюдо в дневник', 'error');
    }
  };
  const addSelectedComboToDiary = () => {
    const selected = restaurantDishes.filter((f) => portions[f.id] !== undefined);
    if (selected.length === 0) return;
    try {
      const targetDate = readSelectedDiaryDate();
      const targetMeal = rtTargetMeal || mealForNow();
      selected.forEach((food) => {
        const portion = portions[food.id] || 1;
        const factor = portionFactor(food, portion);
        const qty = Math.max(10, Math.round(servingG(food) * portion));
        addMealEntryV2(targetDate, targetMeal, {
          foodId: String(food.id || food.name),
          name: food.name,
          kcal: Math.round(food.kcal * factor),
          p: Math.round(food.protein * factor * 10) / 10,
          f: Math.round(food.fat * factor * 10) / 10,
          c: Math.round(food.carbs * factor * 10) / 10,
          qty,
          category: 'fast_food',
        });
      });
      window.dispatchEvent(new Event('he-diary-updated'));
      showRtToast(`✅ В дневник (${targetMeal}) добавлено блюд: ${selected.length}`);
    } catch {
      showRtToast('⚠ Не удалось добавить выбранные блюда', 'error');
    }
  };
  const totals = useMemo(() => {
    // FIX (аудит NUT-35): итог считается по ВСЕМ выбранным блюдам, а не только по
    // тем, что остались в текущем фильтре кухни/поиска.
    const selected = restaurantDishes.filter((f) => portions[f.id] !== undefined);
    if (selected.length === 0) return { kcal: 0, p: 0, f: 0, c: 0, count: 0 };
    return {
      kcal: selected.reduce((s, f) => s + f.kcal * portionFactor(f, portions[f.id]), 0),
      p: selected.reduce((s, f) => s + f.protein * portionFactor(f, portions[f.id]), 0),
      f: selected.reduce((s, f) => s + f.fat * portionFactor(f, portions[f.id]), 0),
      c: selected.reduce((s, f) => s + f.carbs * portionFactor(f, portions[f.id]), 0),
      count: selected.length,
    };
  }, [restaurantDishes, portions]);
  const clearSelection = () => setPortions({});
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rtToast && (
        <div
          className="nutrition-rt-toast"
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 999,
            padding: '10px 24px',
            borderRadius: 14,
            background: 'var(--surface-2, #181d26)',
            border:
              rtToast.kind === 'error'
                ? '1px solid rgba(239,68,68,0.4)'
                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
            color: rtToast.kind === 'error' ? '#ef4444' : '#fff',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          {rtToast.msg}
        </div>
      )}
      <ModernHero
        icon="🍽"
        title="Рестораны"
        subtitle="Фастфуд с точным КБЖУ — выбирай кухню, порцию и сразу в корзину или список полезности. Порции не суммируются в фоне — считается только выбранное."
        count={restaurantDishes.length}
        stats={[
          { k: 'Позиций', v: restaurantDishes.length, sub: 'блюд', col: '#f59e0b', bg: 'rgba(245,158,11,0.08)' },
          {
            k: 'Выбрано',
            v: totals.count,
            sub: 'блюд',
            col: totals.count > 0 ? '#00e68a' : 'rgba(255,255,255,0.3)',
            bg: totals.count > 0 ? 'rgba(0,230,138,0.08)' : 'rgba(255,255,255,0.03)',
          },
          {
            k: 'Ккал',
            v: totals.count > 0 ? Math.round(totals.kcal) : '—',
            sub: totals.count > 0 ? 'выбрано' : '—',
            col: '#00e68a',
            bg: 'rgba(0,230,138,0.08)',
          },
        ]}
        action={
          totals.count > 0 ? (
            <button
              onClick={clearSelection}
              style={{
                padding: '12px',
                borderRadius: 12,
                border: '1px solid rgba(239,68,68,0.18)',
                background: 'rgba(239,68,68,0.08)',
                color: '#ef4444',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              ✕ Сбросить выбор
            </button>
          ) : undefined
        }
      />
      {totals.count > 0 ? (
        <div style={{ ...modernCardBg, padding: 12, border: '1px solid rgba(0,230,138,0.14)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#00e68a' }}>📊 КБЖУ выбранных блюд</div>
            <span
              style={{
                fontSize: 10,
                padding: '3px 7px',
                borderRadius: 999,
                background: 'rgba(0,230,138,0.10)',
                color: '#00e68a',
                border: '1px solid rgba(0,230,138,0.18)',
                fontWeight: 600,
              }}
            >
              {totals.count} блюд
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
            {[
              { l: 'Калории', v: Math.round(totals.kcal), c: '#00e68a', u: 'ккал' },
              { l: 'Белки', v: Math.round(totals.p), c: '#60a5fa', u: 'г' },
              { l: 'Жиры', v: Math.round(totals.f), c: '#fbbf24', u: 'г' },
              { l: 'Углеводы', v: Math.round(totals.c), c: '#fb923c', u: 'г' },
            ].map((s, i) => (
              <div
                key={i}
                style={{
                  background: 'var(--surface-2, #181d26)',
                  borderRadius: 12,
                  padding: '8px',
                  textAlign: 'center',
                  border: `1px solid ${s.c}14`,
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    color: 'rgba(255,255,255,0.6)',
                    letterSpacing: 0.4,
                    textTransform: 'uppercase',
                    fontWeight: 600,
                  }}
                >
                  {s.l}
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, color: s.c }}>
                  {s.v}
                  <span style={{ fontSize: 10, fontWeight: 400, color: 'rgba(255,255,255,0.6)' }}> {s.u}</span>
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={addSelectedComboToDiary}
            style={{
              width: '100%',
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 12,
              border: '1px solid rgba(0,230,138,0.28)',
              background: 'rgba(0,230,138,0.12)',
              color: '#00e68a',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            ＋ Все выбранные в дневник ({totals.count})
          </button>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 6, textAlign: 'center' }}>
            Считается только то, где ты нажал порцию (0.5/1/1.5/2) — не все отфильтрованные
          </div>
        </div>
      ) : (
        <div style={{ ...modernCardBg, padding: 12, textAlign: 'center', border: '1px dashed rgba(255,255,255,0.08)' }}>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
            Выбери порцию у блюда — и здесь появится сводка КБЖУ выбранных
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>
            Нажми 0.5 / 1 / 1.5 / 2 на карточке блюда
          </div>
        </div>
      )}
      <div style={{ ...modernCardBg, padding: 12 }}>
        <div
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.45)',
            letterSpacing: 0.6,
            textTransform: 'uppercase',
            marginBottom: 8,
          }}
        >
          Сети кафе, кофеен и QSR РФ
        </div>
        <div
          role="radiogroup"
          aria-label="Фильтр по сетям кафе и ресторанов РФ"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}
        >
          <ModernPill active={cafeChain === 'all'} onClick={() => setCafeChain('all')} accent="#f59e0b">
            Все сети
          </ModernPill>
          {(Object.keys(RU_CAFE_CHAINS) as RuCafeChainId[]).map((cid) => {
            const ch = RU_CAFE_CHAINS[cid];
            return (
              <ModernPill
                key={cid}
                active={cafeChain === cid}
                onClick={() => setCafeChain(cafeChain === cid ? 'all' : cid)}
                accent={ch.color}
              >
                {ch.emoji} {ch.label}
              </ModernPill>
            );
          })}
        </div>
        <div
          role="radiogroup"
          aria-label="Приём пищи для блюд ресторанов"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}
        >
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>В дневник →</span>
          {(['Завтрак', 'Обед', 'Ужин', 'Перекус'] as const).map((m) => {
            const active = rtTargetMeal === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setRtTargetMeal(m)}
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: active
                    ? '1px solid rgba(0,230,138,0.45)'
                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: active ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                  color: active ? '#00e68a' : 'rgba(255,255,255,0.78)',
                  fontSize: 11,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {m}
              </button>
            );
          })}
        </div>
        <div
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.45)',
            letterSpacing: 0.6,
            textTransform: 'uppercase',
            marginBottom: 8,
          }}
        >
          Кухня
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          <ModernPill active={g === 'all'} onClick={() => setG('all')}>
            Все
          </ModernPill>
          <ModernPill active={g === 'russian'} onClick={() => setG('russian')}>
            🇷🇺 Русская
          </ModernPill>
          <ModernPill active={g === 'asian'} onClick={() => setG('asian')}>
            🥟 Азиатская
          </ModernPill>
          <ModernPill active={g === 'italian'} onClick={() => setG('italian')}>
            🍝 Итальянская
          </ModernPill>
          <ModernPill active={g === 'fastfood'} onClick={() => setG('fastfood')}>
            🍔 Фаст-фуд
          </ModernPill>
        </div>
        <ModernSearch
          value={search}
          onChange={setSearch}
          placeholder="Поиск: додстер, биг хит, ростикс, теремок, раф…"
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          <button
            type="button"
            aria-pressed={highProteinOnly}
            onClick={() => setHighProteinOnly((v) => !v)}
            style={{
              minHeight: 44,
              padding: '6px 12px',
              borderRadius: 10,
              border: highProteinOnly
                ? '1px solid rgba(59,130,246,0.45)'
                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: highProteinOnly ? 'rgba(59,130,246,0.16)' : 'var(--surface-2, #181d26)',
              color: highProteinOnly ? '#93c5fd' : 'rgba(255,255,255,0.78)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🥩 Белок ≥25г/порц.
          </button>
          <button
            type="button"
            aria-pressed={under500Only}
            onClick={() => setUnder500Only((v) => !v)}
            style={{
              minHeight: 44,
              padding: '6px 12px',
              borderRadius: 10,
              border: under500Only
                ? '1px solid rgba(0,230,138,0.45)'
                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: under500Only ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
              color: under500Only ? '#00e68a' : 'rgba(255,255,255,0.78)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🔥 ≤500 ккал/порц.
          </button>
          <button
            type="button"
            aria-pressed={cuttingOnly}
            onClick={() => setCuttingOnly((v) => !v)}
            style={{
              minHeight: 44,
              padding: '6px 12px',
              borderRadius: 10,
              border: cuttingOnly
                ? '1px solid rgba(96,165,250,0.55)'
                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: cuttingOnly ? 'rgba(96,165,250,0.16)' : 'var(--surface-2, #181d26)',
              color: cuttingOnly ? '#93c5fd' : 'rgba(255,255,255,0.78)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            💪 На сушку
          </button>
        </div>
        <div
          role="radiogroup"
          aria-label="Сортировка блюд"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
        >
          {(
            [
              { id: 'default', label: 'По умолчанию' },
              { id: 'protein', label: '🥩 Макс. белок' },
              { id: 'kcal', label: '🔥 Мин. ккал' },
              { id: 'quality', label: '⭐ Качество' },
            ] as const
          ).map((opt) => {
            const active = sortBy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSortBy(opt.id)}
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: active
                    ? '1px solid rgba(0,230,138,0.45)'
                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: active ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                  color: active ? '#00e68a' : 'rgba(255,255,255,0.78)',
                  fontSize: 11,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      <div style={{ ...modernCardBg, padding: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>🍽 Блюда ресторанов</div>
          <span
            style={{
              fontSize: 10,
              padding: '3px 7px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.06)',
              color: 'rgba(255,255,255,0.65)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            {filtered.length} блюд
          </span>
        </div>
        {filtered.length === 0 ? (
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', textAlign: 'center', padding: 24 }}>
            Нет блюд по выбранному фильтру.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: 8,
              maxHeight: 520,
              overflowY: 'auto',
            }}
          >
            {filtered.map((food) => {
              const portion = portions[food.id] || 0;
              const isSelected = portion !== 0 && portions[food.id] !== undefined;
              const factor = portionFactor(food, portion);
              const weightG = Math.max(10, Math.round(servingG(food) * (portion || 1)));
              return (
                <div
                  key={food.id}
                  style={{
                    padding: 12,
                    borderRadius: 16,
                    background: isSelected ? 'rgba(0,230,138,0.08)' : 'var(--surface-2, #181d26)',
                    border: isSelected
                      ? '1px solid rgba(0,230,138,0.14)'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.16)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        background: isSelected ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                      }}
                    >
                      {food.category === 'fast_food' ? '🍔' : '🍽'}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>{food.name}</div>
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                        {food.servingSize || '100г'} • {detectCuisine(food.name)}{' '}
                        {isSelected && (
                          <span style={{ color: '#00e68a', fontWeight: 600 }}>
                            • выбрано ×{portion} ({weightG}г)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', fontWeight: 600 }}>Порция:</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {[0.5, 1, 1.5, 2].map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPortions((pp) => ({ ...pp, [food.id]: p }))}
                          aria-label={`Порция ${p}`}
                          aria-pressed={(portions[food.id] || 0) === p}
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            padding: '8px',
                            borderRadius: 10,
                            border:
                              (portions[food.id] || 0) === p
                                ? '1px solid #00e68a'
                                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            background:
                              (portions[food.id] || 0) === p ? 'rgba(0,230,138,0.14)' : 'var(--surface-1, #12161d)',
                            color: (portions[food.id] || 0) === p ? '#00e68a' : 'rgba(255,255,255,0.6)',
                            cursor: 'pointer',
                            fontSize: 12,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    {isSelected && (
                      <button
                        type="button"
                        onClick={() =>
                          setPortions((pp) => {
                            const n = { ...pp };
                            delete n[food.id];
                            return n;
                          })
                        }
                        aria-label="Убрать выбор"
                        style={{
                          marginLeft: 'auto',
                          width: 44,
                          height: 44,
                          borderRadius: 10,
                          border: '1px solid rgba(239,68,68,0.14)',
                          background: 'rgba(239,68,68,0.06)',
                          color: '#ef4444',
                          cursor: 'pointer',
                          fontSize: 12,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
                    <div
                      style={{
                        background: isSelected ? 'rgba(0,230,138,0.08)' : 'var(--surface-1, #12161d)',
                        borderRadius: 10,
                        padding: '6px 2px',
                        textAlign: 'center',
                        border: '1px solid rgba(255,255,255,0.04)',
                      }}
                    >
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', letterSpacing: 0.3 }}>ККАЛ</div>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 800,
                          color: isSelected ? '#00e68a' : 'rgba(255,255,255,0.7)',
                        }}
                      >
                        {Math.round(food.kcal * factor)}
                      </div>
                    </div>
                    <div
                      style={{
                        background: 'rgba(96,165,250,0.06)',
                        borderRadius: 10,
                        padding: '6px 2px',
                        textAlign: 'center',
                        border: '1px solid rgba(96,165,250,0.08)',
                      }}
                    >
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Б</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#60a5fa' }}>
                        {Math.round(food.protein * factor)}
                      </div>
                    </div>
                    <div
                      style={{
                        background: 'rgba(251,191,36,0.06)',
                        borderRadius: 10,
                        padding: '6px 2px',
                        textAlign: 'center',
                        border: '1px solid rgba(251,191,36,0.08)',
                      }}
                    >
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Ж</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#fbbf24' }}>
                        {Math.round(food.fat * factor)}
                      </div>
                    </div>
                    <div
                      style={{
                        background: 'rgba(251,146,60,0.06)',
                        borderRadius: 10,
                        padding: '6px 2px',
                        textAlign: 'center',
                        border: '1px solid rgba(251,146,60,0.08)',
                      }}
                    >
                      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>У</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#fb923c' }}>
                        {Math.round(food.carbs * factor)}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => addRestaurantDishToDiary(food, portion)}
                      style={{
                        flex: 1.2,
                        padding: '10px 8px',
                        borderRadius: 12,
                        border: '1px solid rgba(0,230,138,0.28)',
                        background: 'rgba(0,230,138,0.12)',
                        color: '#00e68a',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontWeight: 700,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                      }}
                    >
                      ＋ В дневник
                    </button>
                    <button
                      type="button"
                      aria-label="В корзину"
                      onClick={() => {
                        const ok = addToCart({
                          name: food.name,
                          amount: weightG,
                          kcal: Math.round(food.kcal * factor),
                          category: 'fast_food',
                          protein: Math.round(food.protein * factor * 10) / 10,
                          fat: Math.round(food.fat * factor * 10) / 10,
                          carbs: Math.round(food.carbs * factor * 10) / 10,
                        });
                        showRtToast(
                          ok ? `🛒 ${food.name} (${weightG}г) в корзине` : '⚠ Не удалось добавить в корзину',
                          ok ? 'ok' : 'error',
                        );
                      }}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: '1px solid rgba(96,165,250,0.22)',
                        background: 'rgba(96,165,250,0.08)',
                        color: '#60a5fa',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 700,
                        minWidth: 44,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      🛒
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          const rawItems = localStorage.getItem('he_quick_plan_items');
                          const planItems = rawItems ? JSON.parse(rawItems) : [];
                          if (!Array.isArray(planItems)) throw new Error('he_quick_plan_items is not an array');
                          planItems.push({
                            name: food.name,
                            id: food.id,
                            amount: weightG,
                            kcal: Math.round(food.kcal * factor),
                            p: Math.round(food.protein * factor * 10) / 10,
                            f: Math.round(food.fat * factor * 10) / 10,
                            c: Math.round(food.carbs * factor * 10) / 10,
                          });
                          localStorage.setItem('he_quick_plan_items', JSON.stringify(planItems));
                          showRtToast(`→ список полезности (${weightG}г, видно в «Из плана»)`);
                        } catch {
                          showRtToast('⚠ Не удалось сохранить в список полезности', 'error');
                        }
                      }}
                      style={{
                        flex: 1,
                        padding: '10px 8px',
                        borderRadius: 12,
                        border: '1px solid rgba(139,92,246,0.18)',
                        background: 'rgba(139,92,246,0.08)',
                        color: '#a78bfa',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontWeight: 700,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                      }}
                    >
                      📋 В список
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
// FIX button-audit: полный отчёт за неделю/месяц сравнивал СУММУ калорий периода
// с ДНЕВНЫМ TDEE (или вес×33) → движок выдавал «+11 кг/нед». Дневной TDEE считаем
// тем же calcNutrition, что и планировщик, а период — × дни с записями (мин. 1).
const reportPerDayTdee = (profile: any, fallbackWeight: number): number => {
  const p: any = profile?.settings?.personal;
  const tr: any = profile?.settings?.training;
  if (Number(p?.weight) > 0) {
    try {
      const t = calcNutrition({
        weightKg: Number(p.weight),
        heightCm: Number(p.height) || 175,
        age: Number(p.age) || 30,
        sex: p.sex === 'female' ? 'female' : 'male',
        pal: derivePAL(tr?.daysPerWeek, tr?.minutesPerSession),
        goal: tr?.primaryGoal || 'maintenance',
      });
      if (Number(t?.tdee) > 0) return Math.round(Number(t.tdee));
    } catch {}
  }
  return Math.round(fallbackWeight * 33);
};

// FIX button-audit: вода вообще не попадала в отчёт (движок по умолчанию 0 мл).
// he_water_log хранит мл ЗА ДЕНЬ, поэтому движку отдаём среднее по дням с водой,
// а не сумму периода. known=false — воды в дневнике нет, карточка скажет «нет данных».
const readReportWater = (from: string, to: string): { known: boolean; avgMl: number | undefined; days: number } => {
  try {
    const raw = localStorage.getItem('he_water_log');
    const log = raw ? JSON.parse(raw) : [];
    const rows = Array.isArray(log)
      ? log.filter(
          (w: any) => w && typeof w.date === 'string' && w.date >= from && w.date <= to && Number(w.amountMl) > 0,
        )
      : [];
    if (rows.length === 0) return { known: false, avgMl: undefined, days: 0 };
    const total = rows.reduce((s: number, w: any) => s + Number(w.amountMl), 0);
    return { known: true, avgMl: Math.round(total / rows.length), days: rows.length };
  } catch {
    return { known: false, avgMl: undefined, days: 0 };
  }
};

/**
 * Ключ кэша отчёта по ПЕРИОДУ, а не по конкретной дате: «неделя»/«месяц»
 * восстанавливаются при переключении дня внутри того же периода (ревью).
 */
function nutritionReportPeriodKey(date: string, mode: 'day' | 'week' | 'month'): string {
  if (mode === 'day') return `${date}:day`;
  if (mode === 'week') {
    const d = parseLocalIsoDate(date) ?? new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return `${localIsoDate(d)}:week`;
  }
  return `${date.slice(0, 7)}:month`;
}

const ReportsTab: React.FC<{
  foodEntries: DiaryEntry[];
  profile?: any;
  targets?: { kcal: number; protein: number; fats: number; carbs: number };
  /** Цель конкретной даты: день плана (тренировка/отдых/рефид) → плоская → профиль. */
  resolveDayTargets?: (date: string) => {
    targets: { kcal: number; protein: number; fats: number; carbs: number };
    kind?: string;
    label?: string;
    note?: string;
    isRefeed?: boolean;
  } | null;
}> = ({ foodEntries, profile, targets, resolveDayTargets }) => {
  const [reportMode, setReportMode] = React.useState<'day' | 'week' | 'month'>('day');
  // Дата отчёта — локальный календарь: toISOString давал UTC и в UTC+3…+12
  // «сегодня» превращалось во «вчера» (отчёт открывался на пустой день).
  const [reportDate, setReportDate] = React.useState(() => localIsoDate());
  // Пустой reportDate (крестик в <input type="date">) раньше давал monthKey='' —
  // date.startsWith('') истинно для ВСЕХ дат, и «месяц» собирал всю историю дневника.
  // Вычисления отчёта всегда идут от непустой даты.
  const safeReportDate = reportDate || localIsoDate(new Date());
  const [reportSubTab, setReportSubTab] = React.useState<'overview' | 'full' | 'archive'>('overview');
  const reportSex = profile?.settings?.personal?.sex === 'female' ? 'female' : 'male';
  const reportWeight = Number(profile?.settings?.personal?.weight) > 0 ? Number(profile.settings.personal.weight) : 80;
  const reportAllergens = Array.isArray(profile?.settings?.nutrition?.foodAllergies)
    ? profile.settings.nutrition.foodAllergies
    : [];
  // FIX (аудит NUT-33): микро-цели отчёта — по фазе профиля (курс/ПКТ/сушка),
  // а не всегда maintenance. Неизвестная фаза = maintenance.
  const reportPhase = React.useMemo(() => {
    const raw = String((profile?.settings as any)?.pharma?.phase || '');
    return ['course', 'bridge', 'pct', 'recovery', 'cutting', 'maintenance'].includes(raw) ? raw : 'maintenance';
  }, [profile]);
  const reportMicroTargets = Object.fromEntries(
    getMicroTargets(reportSex, reportWeight, reportPhase as any, false).map((t) => [t.nutrient, t.target]),
  );
  const [fullReport, setFullReport] = React.useState<NutritionReport | null>(null);
  const [archiveReports, setArchiveReports] = React.useState<NutritionReport[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_nutrition_report_archive') || '[]');
    } catch {
      return [];
    }
  });
  // FIX (аудит NUT-33): `he_profile_nutrition_reports` раньше только писался —
  // показываем историю профиля в «Архиве» (сводки планировщика и отчётов).
  const [profileReportHistory, setProfileReportHistory] = React.useState<any[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_profile_nutrition_reports') || '[]');
      return Array.isArray(v) ? v.slice(-30).reverse() : [];
    } catch {
      return [];
    }
  });
  const [reportEditMode, setReportEditMode] = React.useState(false);
  const [reportEditText, setReportEditText] = React.useState('');
  const [archiveNotice, setArchiveNotice] = React.useState<{ text: string; ok: boolean } | null>(null);
  const [confirmClearArchive, setConfirmClearArchive] = React.useState(false);
  // FIX button-audit + NUT-33: кэш отчёта живёт под своим ключом
  // `he_nutrition_report_current_ui`, планировщик больше не затирает его своим
  // `he_nutrition_report_current`. Дополнительно отчёт привязан к периоду
  // (periodKey = «дата:режим»): чужой кэш не подставляем.
  React.useEffect(() => {
    const key = nutritionReportPeriodKey(safeReportDate, reportMode);
    let restored: NutritionReport | null = null;
    try {
      const saved = localStorage.getItem('he_nutrition_report_current_ui');
      if (saved) {
        const p = JSON.parse(saved);
        if (p.overallGrade && p.overallGrade !== '—' && (p as any).periodKey === key) restored = p;
      }
    } catch {}
    setFullReport(restored);
    setReportEditText(restored ? JSON.stringify(restored, null, 2) : '');
    setReportEditMode(false);
  }, [safeReportDate, reportMode]);
  const raw = React.useMemo(() => readDiaryV2(), [foodEntries]);
  const dayData = raw[safeReportDate];
  // Окно недели — по локальному календарю (понедельник). Раньше здесь смешивались
  // new Date('YYYY-MM-DD') (полночь UTC) и toISOString: на западных смещениях
  // неделя начиналась со вторника.
  const weekStart = React.useMemo(() => {
    const d = parseLocalIsoDate(safeReportDate) ?? new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return localIsoDate(d);
  }, [safeReportDate]);
  const weekData = React.useMemo(() => {
    const start = parseLocalIsoDate(weekStart) ?? new Date();
    const entries: any[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      const ds = localIsoDate(d);
      if (raw[ds])
        Object.values(raw[ds].meals || {}).forEach((m: any) => m.forEach((e: any) => entries.push({ ...e, date: ds })));
    }
    return entries;
  }, [raw, weekStart]);
  const monthKey = safeReportDate.slice(0, 7);
  const monthData = React.useMemo(() => {
    const entries: any[] = [];
    Object.entries(raw).forEach(([date, d]: [string, any]) => {
      if (date.startsWith(monthKey))
        Object.values(d.meals || {}).forEach((m: any) => m.forEach((e: any) => entries.push({ ...e, date })));
    });
    return entries;
  }, [raw, monthKey]);
  const data =
    reportMode === 'day'
      ? dayData
        ? Object.entries(dayData.meals || {}).flatMap(([meal, items]: [string, any]) =>
            (items || []).map((i: any) => ({ ...i, meal })),
          )
        : []
      : reportMode === 'week'
        ? weekData
        : monthData;
  // Окно периода: неделя = Пн..Вс вокруг reportDate, месяц = календарный (1..последнее число).
  // Только parseLocalIsoDate/localIsoDate и локальный конструктор new Date(y, m, 0):
  // new Date('YYYY-MM-DD')/toISOString на UTC+10 давали соседний день (см. выше).
  const periodWindow = React.useMemo(() => {
    if (reportMode === 'week') {
      const start = parseLocalIsoDate(weekStart) ?? new Date();
      const end = new Date(start.getTime());
      end.setDate(end.getDate() + 6);
      return { from: weekStart, to: localIsoDate(end), periodDays: 7 };
    }
    if (reportMode === 'month') {
      const [y, m] = monthKey.split('-').map(Number);
      const lastDay = y > 0 && m >= 1 && m <= 12 ? new Date(y, m, 0).getDate() : 30;
      return {
        from: `${monthKey}-01`,
        to: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
        periodDays: lastDay,
      };
    }
    return { from: safeReportDate, to: safeReportDate, periodDays: 1 };
  }, [reportMode, safeReportDate, weekStart, monthKey]);
  // Дни «с записями» — дни окна, где есть хотя бы одна позиция: пустой день не
  // разбавляет среднее нулями, но и не считается выполненным.
  const daysWithRecords = React.useMemo(
    () => countDaysWithRecords(data as Array<{ kcal: number; date?: string }>),
    [data],
  );
  const totals = {
    kcal: data.reduce((s: number, i: any) => s + (i.kcal || 0), 0),
    p: data.reduce((s: number, i: any) => s + (i.p || 0), 0),
    f: data.reduce((s: number, i: any) => s + (i.f || 0), 0),
    c: data.reduce((s: number, i: any) => s + (i.c || 0), 0),
    count: data.length,
    days: daysWithRecords,
    periodDays: periodWindow.periodDays,
    from: periodWindow.from,
    to: periodWindow.to,
  };
  // «Сколько должно быть»: сумма за период vs цели КАЖДОГО дня окна.
  // Недельный/месячный отчёт суммирует цели дней плана (отдых/тренировка/рефид),
  // а не умножает одну среднюю цифру — рефид-день не выглядит перебором.
  const baseDailyTargets = targets || { kcal: 2500, protein: 160, fats: 70, carbs: 300 };
  const periodLoggedDatesKey = React.useMemo(() => {
    if (reportMode === 'day') return data.length > 0 ? safeReportDate : '';
    const set = new Set<string>();
    for (const row of data as any[]) {
      if (typeof row?.date === 'string' && row.date) set.add(row.date);
    }
    return [...set].sort().join(',');
  }, [data, reportMode, safeReportDate]);
  const reportDayTargets = React.useMemo(() => {
    const resolveOne = (date: string) => resolveDayTargets?.(date)?.targets ?? baseDailyTargets;
    const periodDates: string[] = [];
    try {
      const start = parseLocalIsoDate(periodWindow.from);
      if (start) {
        for (let i = 0; i < periodWindow.periodDays; i++) {
          const d = new Date(start.getTime());
          d.setDate(d.getDate() + i);
          periodDates.push(localIsoDate(d));
        }
      }
    } catch {
      /* ignore */
    }
    const loggedDates = periodLoggedDatesKey ? periodLoggedDatesKey.split(',') : [];
    const loggedGoals = loggedDates.map(resolveOne);
    const periodGoals = periodDates.map(resolveOne);
    let avgLoggedTargets = baseDailyTargets;
    if (loggedGoals.length > 0) {
      const n = loggedGoals.length;
      avgLoggedTargets = {
        kcal: Math.round(loggedGoals.reduce((s, g) => s + g.kcal, 0) / n),
        protein: Math.round(loggedGoals.reduce((s, g) => s + g.protein, 0) / n),
        fats: Math.round(loggedGoals.reduce((s, g) => s + g.fats, 0) / n),
        carbs: Math.round(loggedGoals.reduce((s, g) => s + g.carbs, 0) / n),
      };
    }
    return { loggedGoals, periodGoals, avgLoggedTargets };
  }, [periodWindow, periodLoggedDatesKey, resolveDayTargets, baseDailyTargets]);
  const dailyTargets = reportDayTargets.avgLoggedTargets;
  const periodGoal = buildPeriodGoal(
    { kcal: totals.kcal, protein: totals.p, fats: totals.f, carbs: totals.c },
    dailyTargets,
    daysWithRecords,
    periodWindow.periodDays,
    reportDayTargets.loggedGoals,
    reportDayTargets.periodGoals,
  );
  // FIX button-audit: generateNutritionReport уже умножает userTDEE на periodDays внутри себя
  // (effectiveTDEE * _days), поэтому передаём строго ДНЕВНОЙ reportPerDayTdeeKcal.
  const reportPerDayTdeeKcal = React.useMemo(() => reportPerDayTdee(profile, reportWeight), [profile, reportWeight]);
  const reportDaysWithData = Math.max(1, daysWithRecords);
  const shiftReportPeriod = (dir: number) => {
    const d = parseLocalIsoDate(safeReportDate) ?? new Date();
    if (reportMode === 'week') d.setDate(d.getDate() + dir * 7);
    else if (reportMode === 'month') {
      d.setDate(1);
      d.setMonth(d.getMonth() + dir);
    }
    setReportDate(localIsoDate(d));
  };
  const periodRangeLabel = (() => {
    try {
      const a = parseLocalIsoDate(periodWindow.from);
      const b = parseLocalIsoDate(periodWindow.to);
      if (!a || !b) return '';
      if (reportMode === 'month') return a.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
      const fmt = (d: Date) =>
        d.toLocaleDateString('ru-RU', {
          day: 'numeric',
          month: 'long',
          year: a.getFullYear() === b.getFullYear() ? undefined : 'numeric',
        });
      return `${fmt(a)} — ${fmt(b)}`;
    } catch {
      return '';
    }
  })();
  const byMeal: Record<string, { kcal: number; p: number; f: number; c: number; count: number }> =
    reportMode === 'day' && dayData
      ? Object.fromEntries(
          Object.entries(dayData.meals || {}).map(([meal, items]: [string, any]) => {
            const mealItems = items || [];
            return [
              meal,
              {
                kcal: mealItems.reduce((s: number, i: any) => s + (i.kcal || 0), 0),
                p: mealItems.reduce((s: number, i: any) => s + (i.p || 0), 0),
                f: mealItems.reduce((s: number, i: any) => s + (i.f || 0), 0),
                c: mealItems.reduce((s: number, i: any) => s + (i.c || 0), 0),
                count: mealItems.length,
              },
            ];
          }),
        )
      : {};
  const dayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const reportBtn = (isActive: boolean, onClick: () => void, children: React.ReactNode) => (
    <button
      onClick={onClick}
      style={{
        padding: '10px 14px',
        borderRadius: 10,
        fontSize: 11,
        cursor: 'pointer',
        minHeight: 44,
        border: isActive ? '1px solid #00e68a' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        background: isActive ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
        color: isActive ? '#00e68a' : 'rgba(255,255,255,0.85)',
        fontWeight: isActive ? 700 : 500,
      }}
    >
      {children}
    </button>
  );
  const saveReportToArchive = (report: NutritionReport) => {
    try {
      const currentArchive = JSON.parse(localStorage.getItem('he_nutrition_report_archive') || '[]');
      const updated = [report, ...currentArchive].slice(0, 50);
      setArchiveReports(updated);
      localStorage.setItem('he_nutrition_report_archive', JSON.stringify(updated));
    } catch {}
    try {
      const profileReports = JSON.parse(localStorage.getItem('he_profile_nutrition_reports') || '[]');
      profileReports.push({
        date: reportDate,
        summary: {
          grade: report.overallGrade,
          kcalPct: report.kbjuPct.kcal,
          pPct: report.kbjuPct.p,
          deficits: report.microDeficiencies.length,
        },
      });
      localStorage.setItem('he_profile_nutrition_reports', JSON.stringify(profileReports.slice(-100)));
      // Живая история профиля: архивный отчёт сразу виден в «Архиве».
      setProfileReportHistory([...profileReports].slice(-30).reverse());
    } catch {}
  };
  // FIX button-audit: генерация вынесена в функцию — кнопка «Сгенерировать»
  // остаётся доступной и при уже показанном отчёте, и всегда считает текущий
  // выбранный период (а не тот, за который лежал кэш).
  const generateFullReportForPeriod = () => {
    if (!Array.isArray(data) || data.length === 0) {
      const msg = 'Нет записей за выбранный период — отчёт не создан';
      try {
        (window as any).showToast?.(msg, 'warning');
      } catch {}
      setArchiveNotice({ text: msg, ok: false });
      return;
    }
    try {
      const meals =
        reportMode === 'day' && dayData
          ? Object.entries(dayData.meals || {}).map(([label, items]: [string, any]) => ({
              label,
              items: (items || []).map((i: any) => ({
                name: i.name,
                id: i.foodId || i.id || '',
                amount: Number(i.qty) || Number(i.amount) || 100,
                kcal: i.kcal || 0,
                p: i.p || 0,
                f: i.f || 0,
                c: i.c || 0,
                micros: i.micros,
              })),
              totals: {
                kcal: (items || []).reduce((s: number, i: any) => s + (i.kcal || 0), 0),
                p: (items || []).reduce((s: number, i: any) => s + (i.p || 0), 0),
                f: (items || []).reduce((s: number, i: any) => s + (i.f || 0), 0),
                c: (items || []).reduce((s: number, i: any) => s + (i.c || 0), 0),
              },
            }))
          : [
              {
                label: reportMode === 'week' ? 'Неделя' : 'Месяц',
                items: data.map((i: any) => ({
                  name: i.name,
                  id: i.foodId || i.id || '',
                  amount: Number(i.qty) || Number(i.amount) || 100,
                  kcal: i.kcal || 0,
                  p: i.p || 0,
                  f: i.f || 0,
                  c: i.c || 0,
                  micros: i.micros,
                })),
                totals,
              },
            ];
      const periodWater = readReportWater(periodWindow.from, periodWindow.to);
      const reportWaterTarget = resolveWaterTargetMl({
        plan: readPlanForDiary(),
        profile: profile?.settings,
        customWaterMl: Number(loadCustomTargets()?.water) || undefined,
        weightKg: reportWeight,
      });
      const rep = generateNutritionReport({
        meals,
        totals,
        targets: dailyTargets,
        userWeight: reportWeight,
        userTDEE: reportPerDayTdeeKcal,
        periodDays: reportDaysWithData,
        waterMl: periodWater.avgMl,
        waterTargetMl: reportWaterTarget.ml,
        workoutTime: (profile?.settings?.training as any)?.workoutTime || undefined,
        healthIssues: ((profile?.settings?.health as any)?.chronicConditions as string[]) || [],
        planType: profile?.settings?.nutrition?.dietType || 'classic',
        variety:
          (profile?.settings?.nutrition as any)?.varietyStrictness === 'high'
            ? 'max'
            : (profile?.settings?.nutrition as any)?.varietyStrictness === 'low'
              ? 'minimal'
              : 'medium',
        budget: (profile?.settings?.nutrition as any)?.budget || 'medium',
        allergens: reportAllergens,
        microTargets: reportMicroTargets,
        allergenMatcher: (food: any, allergenId: string) => matchesSelectedAllergen(food, allergenId, FOOD_DB),
        cyclingMode: (profile?.settings?.training as any)?.carbPeriodization || 'none',
        goal: profile?.settings?.goals?.primaryGoal || 'maintenance',
      });
      (rep as any).waterTracked = periodWater;
      (rep as any).periodKey = nutritionReportPeriodKey(safeReportDate, reportMode);
      setFullReport(rep);
      setReportEditText(JSON.stringify(rep, null, 2));
      setReportEditMode(false);
      setArchiveNotice({ text: '✅ Отчёт сформирован и сохранён в архив', ok: true });
      try {
        localStorage.setItem('he_nutrition_report_current_ui', JSON.stringify(rep));
      } catch {}
      saveReportToArchive(rep);
    } catch {
      const msg = '⚠ Не удалось построить отчёт — попробуйте ещё раз';
      try {
        (window as any).showToast?.(msg, 'warning');
      } catch {}
      setArchiveNotice({ text: msg, ok: false });
    }
  };
  const curTab = reportSubTab;

  // FIX button-audit: без маркера отчёт, где воду не записывали, показывал «0 мл»
  // и «критический дефицит». Маркер пишется при генерации и переживает архив.
  const reportWater = (fullReport as any)?.waterTracked as { known: boolean; days: number } | undefined;
  const reportWaterKnown = reportWater?.known === true;

  // FIX (аудит NUT-32): выбор периода общий для «Обзора» и «Полного отчёта» —
  // раньше в полном отчёте период не выбирался, и кнопка «Сгенерировать»
  // молча работала за тот день/неделю, что остались в состоянии.
  const periodSelector = (
    <>
      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        {reportBtn(reportMode === 'day', () => setReportMode('day'), 'День')}
        {reportBtn(reportMode === 'week', () => setReportMode('week'), 'Неделя')}
        {reportBtn(reportMode === 'month', () => setReportMode('month'), 'Месяц')}
      </div>
      {reportMode === 'day' && (
        <input
          type="date"
          value={reportDate}
          onChange={(e) => {
            if (e.target.value) setReportDate(e.target.value);
          }}
          style={{ ...inputStyle, marginBottom: 8 }}
        />
      )}
      {reportMode !== 'day' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <button
            onClick={() => shiftReportPeriod(-1)}
            aria-label={reportMode === 'week' ? 'Пред. неделя' : 'Пред. месяц'}
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            ‹
          </button>
          <div style={{ flex: 1, textAlign: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>{periodRangeLabel || reportDate}</div>
            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.6)' }}>
              покрытие {periodGoal.daysWithRecords} из {periodGoal.periodDays} дн.
            </div>
          </div>
          <button
            onClick={() => shiftReportPeriod(1)}
            aria-label={reportMode === 'week' ? 'След. неделя' : 'След. месяц'}
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            ›
          </button>
        </div>
      )}
    </>
  );

  const tabButtons = (
    <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
      {reportBtn(curTab === 'overview', () => setReportSubTab('overview'), '📊 Обзор')}
      {reportBtn(curTab === 'full', () => setReportSubTab('full'), '📋 Полный отчёт')}
      {reportBtn(curTab === 'archive', () => setReportSubTab('archive'), '🗄 Архив')}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <ModernHero
        icon="📊"
        title="Отчёты"
        subtitle="Аналитика питания — от дня до месяца, с оценкой, КБЖУ, микронутриентами и архивом."
        stats={[
          { k: 'Периодов', v: 3, sub: 'день/нед/мес', col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
          { k: 'Метрик', v: 12, sub: 'показателей', col: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
          { k: 'Архив', v: archiveReports.length, sub: 'отчётов', col: '#a78bfa', bg: 'rgba(167,139,250,0.08)' },
        ]}
      />
      {reportSubTab === 'full' && (
        <div style={{ padding: 14, ...modernCardBg }}>
          {tabButtons}
          <div style={labelSec}>📋 Полный отчёт о питании</div>
          {periodSelector}
          {data.length === 0 && !fullReport ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255,255,255,0.7)', fontSize: 10 }}>
              Нет данных за выбранный период. Вносите приёмы пищи в дневник.
            </div>
          ) : !fullReport ? (
            <div style={{ textAlign: 'center', padding: 20 }}>
              <button
                onClick={generateFullReportForPeriod}
                style={{
                  padding: '10px 24px',
                  minHeight: 44,
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                  color: '#000',
                  fontWeight: 700,
                  fontSize: 12,
                  boxShadow: '0 4px 16px rgba(0,230,138,0.2)',
                }}
              >
                📊 Сгенерировать полный отчёт
              </button>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.9)', marginTop: 8 }}>
                Отчёт будет сохранён в архив и профиль
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 'calc(100vh - 320px)',
                overflowY: 'auto',
              }}
            >
              {/* FIX button-audit: отчёт больше не «прячет» генерацию — её можно
                  пересчитать за текущие дату/режим, не очищая кэш вручную. */}
              <button
                onClick={generateFullReportForPeriod}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  minHeight: 44,
                  border: '1px solid rgba(0,230,138,0.25)',
                  background: 'rgba(0,230,138,0.06)',
                  color: '#00e68a',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                📊 Сгенерировать заново за выбранный период
              </button>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: 'rgba(0,230,138,0.06)',
                  border: '1px solid rgba(0,230,138,0.2)',
                  fontSize: 10,
                }}
              >
                <span>
                  Оценка:{' '}
                  <strong
                    style={{
                      color:
                        fullReport.overallGrade === 'A'
                          ? '#00e68a'
                          : fullReport.overallGrade === 'B'
                            ? '#8b5cf6'
                            : fullReport.overallGrade === 'C'
                              ? '#f59e0b'
                              : '#ef4444',
                      fontSize: 14,
                    }}
                  >
                    {fullReport.overallGrade}
                  </strong>{' '}
                  — {fullReport.overallGradeLabel}
                </span>
                <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: 10 }}>
                  {fullReport.generatedAt.slice(0, 10)}
                </span>
              </div>

              {/* KBJU % */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>📊 Выполнение КБЖУ</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
                  {[
                    { l: 'Ккал', v: fullReport.kbjuPct.kcal, c: '#00e68a' },
                    { l: 'Белки', v: fullReport.kbjuPct.p, c: '#60a5fa' },
                    { l: 'Жиры', v: fullReport.kbjuPct.f, c: '#fbbf24' },
                    { l: 'Углеводы', v: fullReport.kbjuPct.c, c: '#fb923c' },
                  ].map((s) => (
                    <div
                      key={s.l}
                      style={{
                        background: 'var(--surface-1, #12161d)',
                        borderRadius: 6,
                        padding: '4px',
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>{s.l}</div>
                      <div
                        style={{
                          fontSize: 16,
                          fontWeight: 800,
                          color: s.v >= 85 && s.v <= 115 ? '#00e68a' : s.v >= 70 ? '#f59e0b' : '#ef4444',
                        }}
                      >
                        {s.v}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Weight dynamics */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>⚖️ Динамика веса</div>
                <div style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
                  <div style={{ flex: 1, background: 'rgba(59,130,246,0.08)', borderRadius: 6, padding: '4px 6px' }}>
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Базовая</div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color:
                          fullReport.weightDynamicsBasic.direction === 'loss'
                            ? '#00e68a'
                            : fullReport.weightDynamicsBasic.direction === 'gain'
                              ? '#f59e0b'
                              : '#fff',
                      }}
                    >
                      {fullReport.weightDynamicsBasic.direction === 'loss'
                        ? '−'
                        : fullReport.weightDynamicsBasic.direction === 'gain'
                          ? '+'
                          : '∼'}
                      {fullReport.weightDynamicsBasic.weeklyKg} кг/нед
                    </div>
                  </div>
                  <div style={{ flex: 1, background: 'rgba(139,92,246,0.08)', borderRadius: 6, padding: '4px 6px' }}>
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Усиленная</div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#8b5cf6',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      {fullReport.weightDynamicsEnhanced.weeklyKg} кг/нед
                      <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.8)', fontWeight: 400 }}>
                        ({fullReport.weightDynamicsEnhanced.confidence === 'high' ? '✓' : '?'})
                      </span>
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                  {fullReport.weightDynamicsBasic.explanation}
                </div>
                {fullReport.weightDynamicsEnhanced.factors.length > 0 && (
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.9)', marginTop: 2 }}>
                    Факторы: {fullReport.weightDynamicsEnhanced.factors.join('; ')}
                  </div>
                )}
              </div>

              {/* Micros */}
              <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', marginBottom: 4 }}>🧬 Микронутриенты</div>
                {fullReport.microDeficiencies.length > 0 && (
                  <div style={{ fontSize: 10, color: '#f59e0b', marginBottom: 4 }}>
                    ⚠ {fullReport.microDeficiencies.length} дефицитов
                  </div>
                )}
                <div style={{ maxHeight: 160, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {Object.entries(fullReport.micros).map(([k, v]) => (
                    <div
                      key={k}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        padding: '2px 0',
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                      }}
                    >
                      <span style={{ color: 'rgba(255,255,255,0.88)' }}>{MICRO_LABELS[k] || k}</span>
                      <span
                        style={{
                          color: v.status === 'ok' ? '#00e68a' : v.status === 'low' ? '#f59e0b' : '#ef4444',
                          fontWeight: 600,
                        }}
                      >
                        {v.actual}/{v.target} ({v.pct}%)
                      </span>
                    </div>
                  ))}
                </div>
                {fullReport.microDeficiencies.length > 0 && (
                  <div style={{ fontSize: 10, color: '#f59e0b', marginTop: 4, lineHeight: 1.4 }}>
                    Рекомендации: {fullReport.microDeficiencies.slice(0, 3).join('; ')}
                  </div>
                )}
              </div>

              {/* Quality */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  ⭐ Качество продуктов
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 800,
                      color:
                        fullReport.foodQualityScore >= 7
                          ? '#00e68a'
                          : fullReport.foodQualityScore >= 5
                            ? '#f59e0b'
                            : '#ef4444',
                    }}
                  >
                    {fullReport.foodQualityScore}/10
                  </div>
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>
                    Средний тир: {fullReport.foodQualityDetails.avgTier} ·{' '}
                    {fullReport.foodQualityDetails.bestItems.length} лучших
                  </div>
                </div>
              </div>

              {/* Water Balance */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>💧 Водный баланс</div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 2 }}>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(6,182,212,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>
                      {reportWaterKnown && (reportWater?.days || 0) > 1 ? 'Выпито · ср./день' : 'Выпито'}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: !reportWaterKnown
                          ? 'rgba(255,255,255,0.5)'
                          : fullReport.waterBalance.status === 'ok'
                            ? '#00e68a'
                            : fullReport.waterBalance.status === 'low'
                              ? '#f59e0b'
                              : '#ef4444',
                      }}
                    >
                      {reportWaterKnown ? `${fullReport.waterBalance.intakeMl} мл` : 'нет данных'}
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(6,182,212,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Норма</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>
                      {fullReport.waterBalance.targetMl} мл
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(6,182,212,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>мл/кг</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>
                      {reportWaterKnown
                        ? `${fullReport.waterBalance.intakePerKg}/${fullReport.waterBalance.targetPerKg}`
                        : '—'}
                    </div>
                  </div>
                </div>
                {reportWaterKnown && fullReport.waterBalance.deficitMl > 0 && (
                  <div style={{ fontSize: 9, color: '#f59e0b' }}>Дефицит {fullReport.waterBalance.deficitMl} мл</div>
                )}
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', marginTop: 2, lineHeight: 1.4 }}>
                  {reportWaterKnown
                    ? fullReport.waterBalance.recommendation
                    : 'Вода в дневнике за этот период не отмечена — баланс не оценивается.'}
                </div>
              </div>

              {/* Sodium/Potassium */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>🧂 Натрий/Калий</div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 2 }}>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(251,191,36,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Na</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: fullReport.sodiumPotassium.status === 'high' ? '#ef4444' : '#00e68a',
                      }}
                    >
                      {fullReport.sodiumPotassium.naMg} мг
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(59,130,246,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>K</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa' }}>
                      {fullReport.sodiumPotassium.kMg} мг
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(139,92,246,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Na/K</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          fullReport.sodiumPotassium.ratio > 1.5
                            ? '#ef4444'
                            : fullReport.sodiumPotassium.ratio > 1
                              ? '#f59e0b'
                              : '#00e68a',
                      }}
                    >
                      {fullReport.sodiumPotassium.ratio}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                  {fullReport.sodiumPotassium.recommendation}
                </div>
              </div>

              {/* Protein Timing */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>⏱ Тайминг белка</div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 2 }}>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(59,130,246,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Равномерность</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          fullReport.proteinTiming.evennessScore >= 80
                            ? '#00e68a'
                            : fullReport.proteinTiming.evennessScore >= 60
                              ? '#f59e0b'
                              : '#ef4444',
                      }}
                    >
                      {fullReport.proteinTiming.evennessScore}%
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(59,130,246,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Макс разрыв</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: fullReport.proteinTiming.maxGapHours > 5 ? '#f59e0b' : '#00e68a',
                      }}
                    >
                      {fullReport.proteinTiming.maxGapHours}ч
                    </div>
                  </div>
                </div>
                {fullReport.proteinTiming.gaps.length > 0 && (
                  <div style={{ fontSize: 9, color: '#f59e0b', lineHeight: 1.3 }}>
                    {fullReport.proteinTiming.gaps.slice(0, 2).join('; ')}
                  </div>
                )}
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', marginTop: 2, lineHeight: 1.4 }}>
                  {fullReport.proteinTiming.recommendation}
                </div>
              </div>

              {/* Glycemic Load */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  🍚 Гликемическая нагрузка
                </div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 2 }}>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(251,191,36,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Общая ГН</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: fullReport.glycemicLoad.status === 'high' ? '#ef4444' : '#00e68a',
                      }}
                    >
                      {fullReport.glycemicLoad.totalGL}
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(251,191,36,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Средний GI</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: fullReport.glycemicLoad.avgGI > 60 ? '#f59e0b' : '#00e68a',
                      }}
                    >
                      {fullReport.glycemicLoad.avgGI}
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(251,191,36,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Макс/приём</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: fullReport.glycemicLoad.maxPerMeal > 25 ? '#ef4444' : '#00e68a',
                      }}
                    >
                      {fullReport.glycemicLoad.maxPerMeal}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                  {fullReport.glycemicLoad.recommendation}
                </div>
              </div>

              {/* Fat Quality */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>🥑 Качество жиров</div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 2 }}>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(251,191,36,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Насыщ.</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          fullReport.fatQuality.satPct > (fullReport.fatQuality.targetSatPct || 35)
                            ? '#ef4444'
                            : '#00e68a',
                      }}
                    >
                      {fullReport.fatQuality.satPct}%
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(59,130,246,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Омега-3</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: fullReport.fatQuality.omega3G >= 1.6 ? '#00e68a' : '#f59e0b',
                      }}
                    >
                      {fullReport.fatQuality.omega3G}г
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(139,92,246,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Ом-6/3</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: (fullReport.fatQuality.omega6to3ratio ?? 0) > 6 ? '#ef4444' : '#00e68a',
                      }}
                    >
                      {fullReport.fatQuality.omega6to3ratio ?? '-'}:1
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                  {fullReport.fatQuality.recommendation}
                </div>
              </div>

              {/* Meal Timing */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>🕐 Режим питания</div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 2, flexWrap: 'wrap' }}>
                  <div
                    style={{
                      background: 'rgba(99,102,241,0.06)',
                      borderRadius: 6,
                      padding: '3px 6px',
                      fontSize: 10,
                      color: '#fff',
                    }}
                  >
                    Приёмов: {fullReport.mealTiming.mealCount}
                  </div>
                  <div
                    style={{
                      background: 'rgba(99,102,241,0.06)',
                      borderRadius: 6,
                      padding: '3px 6px',
                      fontSize: 10,
                      color:
                        fullReport.mealTiming.longestGapHours == null
                          ? 'rgba(255,255,255,0.5)'
                          : fullReport.mealTiming.longestGapHours > 5
                            ? '#f59e0b'
                            : '#fff',
                    }}
                  >
                    Разрыв:{' '}
                    {fullReport.mealTiming.longestGapHours == null
                      ? 'н/д'
                      : `${fullReport.mealTiming.longestGapHours}ч`}
                  </div>
                  <div
                    style={{
                      background:
                        fullReport.mealTiming.hasPreWorkout == null
                          ? 'rgba(255,255,255,0.04)'
                          : fullReport.mealTiming.hasPreWorkout
                            ? 'rgba(0,230,138,0.1)'
                            : 'rgba(239,68,68,0.06)',
                      borderRadius: 6,
                      padding: '3px 6px',
                      fontSize: 10,
                      color:
                        fullReport.mealTiming.hasPreWorkout == null
                          ? 'rgba(255,255,255,0.5)'
                          : fullReport.mealTiming.hasPreWorkout
                            ? '#00e68a'
                            : '#ef4444',
                    }}
                  >
                    {fullReport.mealTiming.hasPreWorkout == null
                      ? '— Предтрен'
                      : fullReport.mealTiming.hasPreWorkout
                        ? '✓ Предтрен'
                        : '✕ Предтрен'}
                  </div>
                  <div
                    style={{
                      background:
                        fullReport.mealTiming.hasPostWorkout == null
                          ? 'rgba(255,255,255,0.04)'
                          : fullReport.mealTiming.hasPostWorkout
                            ? 'rgba(0,230,138,0.1)'
                            : 'rgba(239,68,68,0.06)',
                      borderRadius: 6,
                      padding: '3px 6px',
                      fontSize: 10,
                      color:
                        fullReport.mealTiming.hasPostWorkout == null
                          ? 'rgba(255,255,255,0.5)'
                          : fullReport.mealTiming.hasPostWorkout
                            ? '#00e68a'
                            : '#ef4444',
                    }}
                  >
                    {fullReport.mealTiming.hasPostWorkout == null
                      ? '— Посттрен'
                      : fullReport.mealTiming.hasPostWorkout
                        ? '✓ Посттрен'
                        : '✕ Посттрен'}
                  </div>
                </div>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                  {fullReport.mealTiming.recommendation}
                </div>
              </div>

              {/* Fiber */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>🥬 Клетчатка</div>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(34,197,94,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Факт</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          fullReport.fiberAnalysis.status === 'ok'
                            ? '#00e68a'
                            : fullReport.fiberAnalysis.status === 'low'
                              ? '#f59e0b'
                              : '#ef4444',
                      }}
                    >
                      {fullReport.fiberAnalysis.totalG}г
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(34,197,94,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Цель</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>
                      {fullReport.fiberAnalysis.targetG}г
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(34,197,94,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>%</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: fullReport.fiberAnalysis.pct >= 80 ? '#00e68a' : '#f59e0b',
                      }}
                    >
                      {fullReport.fiberAnalysis.pct}%
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', marginTop: 2, lineHeight: 1.4 }}>
                  {fullReport.fiberAnalysis.recommendation}
                </div>
              </div>

              {/* Ca/Mg */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>🦴 Кальций/Магний</div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 2 }}>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(168,85,247,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Ca</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa' }}>
                      {fullReport.calciumMagnesium.caMg} мг
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(168,85,247,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Mg</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa' }}>
                      {fullReport.calciumMagnesium.mgMg} мг
                    </div>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      background: 'rgba(168,85,247,0.06)',
                      borderRadius: 6,
                      padding: '4px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>Ca/Mg</div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          fullReport.calciumMagnesium.ratio > 3.5
                            ? '#ef4444'
                            : fullReport.calciumMagnesium.ratio < 1.5
                              ? '#f59e0b'
                              : '#00e68a',
                      }}
                    >
                      {fullReport.calciumMagnesium.ratio}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', lineHeight: 1.4 }}>
                  {fullReport.calciumMagnesium.recommendation}
                </div>
              </div>

              {/* PRAL */}
              {fullReport.pral && (
                <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}
                  >
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#fff' }}>🍋 Кислотная нагрузка (PRAL)</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          fullReport.pral.status === 'ok'
                            ? '#00e68a'
                            : fullReport.pral.status === 'mild'
                              ? '#fbbf24'
                              : '#ef4444',
                      }}
                    >
                      {fullReport.pral.mEq > 0 ? `+${fullReport.pral.mEq}` : fullReport.pral.mEq} мЭкв (норма ≤{' '}
                      {fullReport.pral.targetMEq})
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', lineHeight: 1.4 }}>
                    {fullReport.pral.recommendation}
                  </div>
                </div>
              )}

              {/* Plan decisions */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  📋 Параметры составления рациона
                </div>
                {fullReport.planDecisions.map((d, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10,
                      padding: '2px 0',
                      borderBottom: '1px solid rgba(255,255,255,0.03)',
                    }}
                  >
                    <span style={{ color: 'rgba(255,255,255,0.9)' }}>{d.param}</span>
                    <span style={{ color: '#fff', fontWeight: 600, textAlign: 'right', maxWidth: '60%' }}>
                      {d.value}
                    </span>
                  </div>
                ))}
              </div>

              {/* Risks */}
              <div style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2, #181d26)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>⚠ Анализ рисков</div>
                {fullReport.riskAnalysis.map((r, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10,
                      padding: '2px 0',
                      borderBottom: '1px solid rgba(255,255,255,0.03)',
                    }}
                  >
                    <span style={{ color: 'rgba(255,255,255,0.85)' }}>{r.system}</span>
                    <span
                      style={{ color: r.score > 4 ? '#ef4444' : r.score > 2 ? '#f59e0b' : '#00e68a', fontWeight: 600 }}
                    >
                      {r.score}/{r.maxScore}
                    </span>
                  </div>
                ))}
              </div>

              {/* Allergens */}
              {fullReport.allergenWarnings.length > 0 && (
                <div
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(239,68,68,0.06)',
                    border: '1px solid rgba(239,68,68,0.15)',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#ef4444', marginBottom: 4 }}>🚫 Аллергены</div>
                  {fullReport.allergenWarnings.map((w, i) => (
                    <div key={i} style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', lineHeight: 1.5 }}>
                      • {w.food}: {w.allergens.join(', ')}
                    </div>
                  ))}
                </div>
              )}

              {/* Recommendations */}
              {fullReport.recommendations.length > 0 && (
                <div
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(168,85,247,0.06)',
                    border: '1px solid rgba(168,85,247,0.15)',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#a855f7', marginBottom: 4 }}>
                    💡 Рекомендации
                  </div>
                  {fullReport.recommendations.map((r, i) => (
                    <div
                      key={i}
                      style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', lineHeight: 1.5, marginBottom: 2 }}
                    >
                      • {r}
                    </div>
                  ))}
                </div>
              )}
              {/* Edit/Save buttons */}
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <button
                  onClick={() => {
                    if (reportEditMode) {
                      // FIX (аудит NUT-31): произвольный текст больше не пишется в кэш
                      // отчёта: валидируем JSON и квоту, иначе — ошибка без выхода из правки.
                      try {
                        const _parsed = JSON.parse(reportEditText);
                        if (!_parsed || typeof _parsed !== 'object' || Array.isArray(_parsed))
                          throw new Error('bad report');
                        // FIX (ревью): кэш/экран читают эти поля напрямую —
                        // без них отчёт падал в error boundary.
                        const _kbju = _parsed.kbjuPct;
                        if (!_kbju || !['kcal', 'p', 'f', 'c'].every((k) => Number.isFinite(Number(_kbju[k]))))
                          throw new Error('kbjuPct');
                        if (typeof _parsed.overallGrade !== 'string' || !_parsed.overallGrade)
                          throw new Error('overallGrade');
                        if (typeof _parsed.generatedAt !== 'string' || !_parsed.generatedAt)
                          throw new Error('generatedAt');
                        if (!Array.isArray(_parsed.microDeficiencies)) _parsed.microDeficiencies = [];
                        // periodKey — маркер восстановления; сохраняем исходный, если он был.
                        if (typeof _parsed.periodKey !== 'string' || !_parsed.periodKey) {
                          _parsed.periodKey =
                            (fullReport as any)?.periodKey || nutritionReportPeriodKey(safeReportDate, reportMode);
                        }
                        localStorage.setItem('he_nutrition_report_current_ui', JSON.stringify(_parsed));
                        setFullReport(_parsed);
                        setReportEditText(JSON.stringify(_parsed, null, 2));
                        setArchiveNotice({ text: '✅ Правки отчёта сохранены', ok: true });
                      } catch {
                        const errMsg = 'JSON отчёта некорректен или неполный — правки не сохранены';
                        (window as any).showToast?.(errMsg, 'error');
                        setArchiveNotice({ text: `⚠ ${errMsg}`, ok: false });
                        return;
                      }
                    }
                    setReportEditMode(!reportEditMode);
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: '1px solid rgba(96,165,250,0.3)',
                    background: reportEditMode ? 'rgba(96,165,250,0.15)' : 'rgba(96,165,250,0.06)',
                    color: '#60a5fa',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {reportEditMode ? '💾 Сохранить правки' : '✏️ Редактировать отчёт'}
                </button>
                <button
                  onClick={() => {
                    try {
                      const edited = reportEditMode ? JSON.parse(reportEditText) : fullReport;
                      saveReportToArchive(edited);
                      setArchiveNotice({ text: '✅ Отчёт сохранён в архив', ok: true });
                    } catch (e) {
                      const msg = 'Ошибка сохранения: ' + e;
                      if (typeof (window as any).showToast === 'function') (window as any).showToast(msg, 'error');
                      setArchiveNotice({ text: msg, ok: false });
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: '1px solid rgba(0,230,138,0.3)',
                    background: 'rgba(0,230,138,0.06)',
                    color: '#00e68a',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  📥 Сохранить в архив
                </button>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={async () => {
                    const summaryText = [
                      `📊 Отчёт питания (${fullReport.generatedAt.slice(0, 10)})`,
                      `Оценка: ${fullReport.overallGrade} — ${fullReport.overallGradeLabel}`,
                      `КБЖУ: Ккал ${fullReport.kbjuPct.kcal}% · Б ${fullReport.kbjuPct.p}% · Ж ${fullReport.kbjuPct.f}% · У ${fullReport.kbjuPct.c}%`,
                      `Динамика веса: ${fullReport.weightDynamicsBasic.explanation}`,
                      fullReport.pral ? `PRAL: ${fullReport.pral.mEq} мЭкв (${fullReport.pral.recommendation})` : '',
                      fullReport.microDeficiencies.length > 0
                        ? `Дефициты: ${fullReport.microDeficiencies.slice(0, 5).join('; ')}`
                        : 'Дефициты микронутриентов: нет',
                      ...fullReport.recommendations.slice(0, 5).map((r) => `• ${r}`),
                    ]
                      .filter(Boolean)
                      .join('\n');
                    const ok = await shareOrCopyText('Отчёт о питании', summaryText);
                    setArchiveNotice({
                      text: ok ? '📋 Отчёт скопирован / отправлен' : '⚠ Не удалось скопировать отчёт',
                      ok,
                    });
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'rgba(255,255,255,0.05)',
                    color: '#e4e4e7',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  📋 Копировать
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const escH = (v: unknown) =>
                      String(v ?? '')
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;');
                    const microRows = Object.entries(fullReport.micros)
                      .map(
                        ([k, v]) =>
                          `<tr><td>${escH(MICRO_LABELS[k] || k)}</td><td>${v.actual}/${v.target}</td><td>${v.pct}%</td></tr>`,
                      )
                      .join('');
                    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Отчёт о питании</title><style>body{font-family:system-ui,sans-serif;margin:24px;color:#111}table{border-collapse:collapse;width:100%;margin-top:8px}td,th{border:1px solid #ddd;padding:6px;font-size:12px;text-align:left}</style></head><body><h1>📊 Отчёт о питании (${escH(fullReport.generatedAt.slice(0, 10))})</h1><p><b>Оценка:</b> ${escH(fullReport.overallGrade)} — ${escH(fullReport.overallGradeLabel)}</p><p><b>КБЖУ:</b> Ккал ${fullReport.kbjuPct.kcal}% · Белки ${fullReport.kbjuPct.p}% · Жиры ${fullReport.kbjuPct.f}% · Углеводы ${fullReport.kbjuPct.c}%</p><p><b>Динамика веса:</b> ${escH(fullReport.weightDynamicsBasic.explanation)}</p>${fullReport.pral ? `<p><b>PRAL:</b> ${fullReport.pral.mEq} мЭкв — ${escH(fullReport.pral.recommendation)}</p>` : ''}<h2>Микронутриенты</h2><table><tr><th>Нутриент</th><th>Факт / Цель</th><th>%</th></tr>${microRows}</table><h2>Рекомендации</h2><ul>${fullReport.recommendations.map((r) => `<li>${escH(r)}</li>`).join('')}</ul></body></html>`;
                    const ok = await printPlanHtml('Отчёт о питании', html);
                    setArchiveNotice({
                      text: ok ? '🖨️ Подготовлено к печати / PDF' : '⚠ Печать недоступна в текущем окружении',
                      ok,
                    });
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: '1px solid rgba(139,92,246,0.3)',
                    background: 'rgba(139,92,246,0.08)',
                    color: '#a78bfa',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  🖨️ Печать / PDF
                </button>
              </div>
              {archiveNotice && (
                <div
                  role="status"
                  style={{
                    fontSize: 11,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: archiveNotice.ok ? 'rgba(0,230,138,0.1)' : 'rgba(239,68,68,0.1)',
                    border: `1px solid ${archiveNotice.ok ? 'rgba(0,230,138,0.25)' : 'rgba(239,68,68,0.25)'}`,
                    color: archiveNotice.ok ? '#00e68a' : '#f87171',
                  }}
                >
                  {archiveNotice.text}
                </div>
              )}
              {reportEditMode && (
                <textarea
                  value={reportEditText}
                  onChange={(e) => setReportEditText(e.target.value)}
                  style={{
                    width: '100%',
                    height: 200,
                    padding: 10,
                    borderRadius: 10,
                    background: 'var(--surface-1, #12161d)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: '#fff',
                    fontSize: 11,
                    fontFamily: 'monospace',
                    marginTop: 6,
                    boxSizing: 'border-box',
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}

      {reportSubTab === 'archive' && (
        <div style={{ padding: 14, ...modernCardBg }}>
          {tabButtons}
          <div style={labelSec}>🗄 Архив отчётов</div>
          {archiveReports.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255,255,255,0.7)', fontSize: 10 }}>
              Нет сохранённых отчётов. Сгенерируйте полный отчёт.
            </div>
          ) : (
            <div style={{ maxHeight: 400, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {archiveReports.map((rep, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid rgba(255,255,255,0.04)',
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    setFullReport(rep);
                    // FIX (аудит NUT-10): буфер редактирования — от ОТКРЫТОГО отчёта,
                    // иначе «Сохранить правки» записывал JSON предыдущего.
                    setReportEditText(JSON.stringify(rep, null, 2));
                    setReportSubTab('full');
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>
                      Отчёт от {rep.generatedAt?.slice(0, 10) || 'N/A'}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color:
                          rep.overallGrade === 'A'
                            ? '#00e68a'
                            : rep.overallGrade === 'B'
                              ? '#8b5cf6'
                              : rep.overallGrade === 'C'
                                ? '#f59e0b'
                                : '#ef4444',
                      }}
                    >
                      {rep.overallGrade}
                    </span>
                  </div>
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.9)', marginTop: 2 }}>
                    {rep.overallGradeLabel || 'Отчёт планировщика'} · КБЖУ {rep.kbjuPct?.kcal ?? '—'}% ·{' '}
                    {rep.microDeficiencies?.length ?? 0} дефицитов
                  </div>
                </div>
              ))}
            </div>
          )}
          {/* FIX (аудит NUT-33): читаем he_profile_nutrition_reports — раньше ключ
              только писался, и история отчётов профиля была недоступна. */}
          {profileReportHistory.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 4 }}>История профиля</div>
              <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {profileReportHistory.map((entry, idx) => {
                  const summary = entry?.summary || {};
                  const date = String(entry?.date || entry?.generatedAt?.slice(0, 10) || '—');
                  const grade = String(summary.grade ?? entry?.overallGrade ?? '—');
                  const kcalPct = summary.kcalPct ?? entry?.kbjuPct?.kcal ?? null;
                  const deficits = Number(summary.deficits ?? entry?.microDeficiencies?.length ?? 0) || 0;
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 10,
                        background: 'var(--surface-2, #181d26)',
                        fontSize: 9,
                        color: 'rgba(255,255,255,0.85)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span>{date}</span>
                      <span>
                        Оценка {grade}
                        {kcalPct != null ? ` · КБЖУ ${kcalPct}%` : ''} · {deficits} дефицитов
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {(archiveReports.length > 0 || profileReportHistory.length > 0) &&
            (confirmClearArchive ? (
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setArchiveReports([]);
                    setProfileReportHistory([]);
                    localStorage.removeItem('he_nutrition_report_archive');
                    localStorage.removeItem('he_nutrition_report_current_ui');
                    localStorage.removeItem('he_profile_nutrition_reports');
                    setConfirmClearArchive(false);
                    setArchiveNotice({ text: '🗑 Архив отчётов очищен', ok: true });
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 10,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: '1px solid rgba(239,68,68,0.45)',
                    background: 'rgba(239,68,68,0.16)',
                    color: '#f87171',
                  }}
                >
                  ✓ Подтвердить удаление
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearArchive(false)}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'var(--surface-2, #181d26)',
                    color: '#e4e4e7',
                  }}
                >
                  Отмена
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearArchive(true)}
                style={{
                  marginTop: 8,
                  width: '100%',
                  padding: '10px',
                  borderRadius: 10,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 44,
                  border: '1px solid rgba(239,68,68,0.2)',
                  background: 'rgba(239,68,68,0.06)',
                  color: '#ef4444',
                }}
              >
                🗑 Очистить архив
              </button>
            ))}
        </div>
      )}

      {reportSubTab === 'overview' && (
        <div style={{ padding: 14, ...modernCardBg }}>
          {tabButtons}
          <div style={labelSec}>📊 Обзор питания</div>
          {periodSelector}
          {/* Generate + save button (single canonical path via generateFullReportForPeriod) */}
          <button
            type="button"
            onClick={() => generateFullReportForPeriod()}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: 12,
              border: '1px solid rgba(0,230,138,0.25)',
              background: 'rgba(0,230,138,0.06)',
              color: '#00e68a',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
              minHeight: 48,
              marginBottom: 8,
            }}
          >
            📄 Сгенерировать и сохранить отчёт
          </button>
          {archiveNotice && (
            <div
              role="status"
              style={{
                fontSize: 11,
                padding: '8px 10px',
                borderRadius: 8,
                marginBottom: 8,
                background: archiveNotice.ok ? 'rgba(0,230,138,0.1)' : 'rgba(239,68,68,0.1)',
                border: `1px solid ${archiveNotice.ok ? 'rgba(0,230,138,0.25)' : 'rgba(239,68,68,0.25)'}`,
                color: archiveNotice.ok ? '#00e68a' : '#f87171',
              }}
            >
              {archiveNotice.text}
            </div>
          )}
          {reportMode === 'week' && (
            <div style={{ display: 'flex', gap: 2, marginBottom: 8 }}>
              {Array.from({ length: 7 }, (_, i) => {
                const d = parseLocalIsoDate(weekStart) ?? new Date();
                d.setDate(d.getDate() + i);
                const ds = localIsoDate(d);
                const hasData = !!raw[ds];
                return (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      textAlign: 'center',
                      padding: '6px 2px',
                      borderRadius: 8,
                      background: hasData ? 'rgba(0,230,138,0.12)' : 'var(--surface-2, #181d26)',
                      fontSize: 9,
                      color: hasData ? '#00e68a' : 'rgba(255,255,255,0.8)',
                    }}
                  >
                    <div>{dayNames[i]}</div>
                    <div style={{ fontWeight: 700, fontSize: 11 }}>{d.getDate()}</div>
                  </div>
                );
              })}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr', gap: 6, marginBottom: 8 }}>
            {(reportMode === 'day'
              ? [
                  { l: 'Ккал', v: Math.round(totals.kcal), c: '#00e68a' },
                  { l: 'Белки', v: Math.round(totals.p), c: '#3b82f6' },
                  { l: 'Жиры', v: Math.round(totals.f), c: '#f59e0b' },
                  { l: 'Угл.', v: Math.round(totals.c), c: '#f97316' },
                  { l: 'Ед.', v: totals.count, c: '#a78bfa' },
                ]
              : [
                  {
                    l: 'Ккал',
                    v: Math.round(periodGoal.total.kcal),
                    g: periodGoal.goalPerLoggedDays.kcal,
                    p: periodGoal.pctOfPeriod.kcal,
                    c: '#00e68a',
                  },
                  {
                    l: 'Белки',
                    v: Math.round(periodGoal.total.protein),
                    g: periodGoal.goalPerLoggedDays.protein,
                    p: periodGoal.pctOfPeriod.protein,
                    c: '#3b82f6',
                  },
                  {
                    l: 'Жиры',
                    v: Math.round(periodGoal.total.fats),
                    g: periodGoal.goalPerLoggedDays.fats,
                    p: periodGoal.pctOfPeriod.fats,
                    c: '#f59e0b',
                  },
                  {
                    l: 'Угл.',
                    v: Math.round(periodGoal.total.carbs),
                    g: periodGoal.goalPerLoggedDays.carbs,
                    p: periodGoal.pctOfPeriod.carbs,
                    c: '#f97316',
                  },
                  { l: 'Дней', v: periodGoal.daysWithRecords, c: '#a78bfa' },
                ]
            ).map((s: any, i: number) => (
              <div
                key={i}
                style={{
                  background: 'var(--surface-2, #181d26)',
                  borderRadius: 8,
                  padding: '5px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.85)' }}>{s.l}</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: s.c }}>{s.v}</div>
                {typeof s.g === 'number' && (
                  <>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>из {s.g}</div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: s.p >= 100 ? s.c : 'rgba(255,255,255,0.6)' }}>
                      {s.p}%
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
          {reportMode !== 'day' && (
            <>
              {/* Среднее в день против дневной цели — основная метрика периода */}
              <div
                style={{
                  background: 'var(--surface-2, #181d26)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  marginBottom: 8,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: 8,
                    marginBottom: 6,
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>
                    ср. {periodGoal.avgPerDay.kcal} / цель {Math.round(dailyTargets.kcal)} ккал
                  </div>
                  <div style={{ fontSize: 10, fontWeight: 800, color: '#00e68a' }}>
                    {periodGoal.pctOfDaily.kcal}% дневной цели
                  </div>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, periodGoal.pctOfDaily.kcal)}%`,
                      borderRadius: 999,
                      background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                      transition: 'width 0.4s',
                    }}
                  />
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: 4,
                    fontSize: 10,
                    color: 'rgba(255,255,255,0.55)',
                  }}
                >
                  <span>
                    Б {periodGoal.avgPerDay.protein} / {Math.round(dailyTargets.protein)} г
                  </span>
                  <span>
                    Ж {periodGoal.avgPerDay.fats} / {Math.round(dailyTargets.fats)} г
                  </span>
                  <span>
                    У {periodGoal.avgPerDay.carbs} / {Math.round(dailyTargets.carbs)} г
                  </span>
                </div>
              </div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5, marginBottom: 4 }}>
                Сумма {Math.round(periodGoal.total.kcal)} ккал · норма за {periodGoal.daysWithRecords} дн. ={' '}
                {periodGoal.goalPerLoggedDays.kcal} ккал (по целям этих дней, ср. {Math.round(dailyTargets.kcal)}{' '}
                ккал/дн)
              </div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5, marginBottom: 8 }}>
                Норма за весь период: {periodGoal.periodDays} дн. = {periodGoal.goalPerPeriod.kcal} ккал (по целям дней)
                · покрытие {periodGoal.daysWithRecords} из {periodGoal.periodDays} дн.
              </div>
              {!periodGoal.enoughData && (
                <div
                  style={{
                    fontSize: 9,
                    color: 'rgba(255,255,255,0.75)',
                    lineHeight: 1.5,
                    marginBottom: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(245,158,11,0.06)',
                    border: '1px dashed rgba(245,158,11,0.18)',
                  }}
                >
                  ⚠ Мало данных для вывода: {periodGoal.daysWithRecords} из {periodGoal.periodDays} дн. с записями
                  (нужно от 3).
                </div>
              )}
            </>
          )}
          {(function () {
            try {
              const nv2 = getNutritionV2Data();
              if (nv2.qualityScore <= 0) return null;
              const ql = getQualityLabel(nv2.qualityScore);
              return (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--surface-2, #181d26)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 8,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.85)' }}>{ql.emoji} Качество рациона</div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>
                      Клетчатка: {nv2.qualityBreakdown.fiber}/15 · Микро: {nv2.qualityBreakdown.microDensity}/30
                    </div>
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: ql.color }}>
                    {nv2.qualityScore}
                    <span style={{ fontSize: 10, fontWeight: 400 }}>/100</span>
                  </div>
                </div>
              );
            } catch {
              return null;
            }
          })()}
          <NutritionWeeklyComparison diaryData={raw} selectedDate={reportDate} targets={targets} />
          {reportMode === 'day' && Object.keys(byMeal).length > 0 && (
            <div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.85)', marginBottom: 4 }}>По приёмам пищи:</div>
              {Object.entries(byMeal).map(([meal, vals]) => (
                <div
                  key={meal}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '3px 0',
                    borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    fontSize: 9,
                    color: '#fff',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{meal}</span>
                  <span style={{ color: 'rgba(255,255,255,0.85)' }}>
                    {Math.round(vals.kcal)} ккал | Б{Math.round(vals.p)} Ж{Math.round(vals.f)} У{Math.round(vals.c)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {data.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.85)', marginBottom: 4 }}>Продукты:</div>
              <div style={{ maxHeight: 120, overflowY: 'auto' }}>
                {data.map((i: any, idx: number) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '2px 0',
                      fontSize: 10,
                      color: 'rgba(255,255,255,0.85)',
                    }}
                  >
                    <span>
                      {i.name} {i.meal ? <span style={{ color: 'rgba(255,255,255,0.8)' }}>({i.meal})</span> : ''}
                    </span>
                    <span>{Math.round(i.kcal || 0)}ккал</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const InfoTab: React.FC = () => {
  const initProf = useMemo(() => {
    const p = getProfile()?.settings as any;
    const pers = p?.personal || {};
    return {
      weight: Number(pers.weight ?? p?.weight) || 80,
      height: Number(pers.height ?? p?.height) || 178,
      age: Number(pers.age ?? p?.age) || 30,
      sex: (pers.sex === 'female' ? 'female' : 'male') as 'male' | 'female',
      bf: Number(pers.bodyFatPct ?? pers.bodyFat) || (pers.sex === 'female' ? 22 : 15),
    };
  }, []);

  const [openIdx, setOpenIdx] = useState<number | null>(0);
  // Калькулятор 1: BMR/TDEE Comparator
  const [cWeight, setCWeight] = useState(String(initProf.weight));
  const [cHeight, setCHeight] = useState(String(initProf.height));
  const [cAge, setCAge] = useState(String(initProf.age));
  const [cSex, setCSex] = useState<'male' | 'female'>(initProf.sex);
  const [cBf, setCBf] = useState(String(initProf.bf));
  const [cPal, setCPal] = useState(1.55);
  // Калькулятор 2: Peri-Workout & Leucine
  const [periInt, setPeriInt] = useState<'low' | 'med' | 'high'>('med');
  // Калькулятор 3: GL & II Estimator
  const [glCarbs, setGlCarbs] = useState('60');
  const [glGi, setGlGi] = useState('55');
  // Калькулятор 4: Electrolytes K:Na & Carb-Load
  const [elK, setElK] = useState('4200');
  const [elNa, setElNa] = useState('2000');
  // Калькулятор 5: IOC REDs 2023 Energy Availability
  const [eaKcal, setEaKcal] = useState(() =>
    String(
      Math.round(
        (10 * initProf.weight + 6.25 * initProf.height - 5 * initProf.age + (initProf.sex === 'male' ? 5 : -161)) *
          1.55 *
          0.8,
      ),
    ),
  );
  const [eaTrainMin, setEaTrainMin] = useState('45');

  const wN = Math.max(40, Math.min(200, parseFloat(cWeight) || initProf.weight));
  const hN = Math.max(130, Math.min(220, parseFloat(cHeight) || initProf.height));
  const aN = Math.max(16, Math.min(90, parseFloat(cAge) || initProf.age));
  const bfN = Math.max(4, Math.min(55, parseFloat(cBf) || initProf.bf));
  const lbmN = wN * (1 - bfN / 100);
  const bmrMifflin = Math.round(10 * wN + 6.25 * hN - 5 * aN + (cSex === 'male' ? 5 : -161));
  const bmrKatch = Math.round(370 + 21.6 * lbmN);
  const bmrCunn = Math.round(500 + 22 * lbmN);

  const glC = Math.max(0, parseFloat(glCarbs) || 0);
  const glG = Math.max(0, Math.min(110, parseFloat(glGi) || 0));
  const glVal = Math.round(((glC * glG) / 100) * 10) / 10;
  const glCat =
    glVal >= 20
      ? { label: 'Высокая (≥20)', col: '#ef4444' }
      : glVal >= 11
        ? { label: 'Средняя (11–19)', col: '#f59e0b' }
        : { label: 'Низкая (≤10)', col: '#22c55e' };

  const kMg = Math.max(0, parseFloat(elK) || 0);
  const naMg = Math.max(100, parseFloat(elNa) || 1);
  const knaRatio = Math.round((kMg / naMg) * 100) / 100;
  const carbLoadMin = Math.round(wN * 6);
  const carbLoadMax = Math.round(wN * 8);

  const periPreC = Math.round(wN * (periInt === 'high' ? 1.0 : periInt === 'med' ? 0.7 : 0.4));
  const periPostC = Math.round(wN * (periInt === 'high' ? 1.2 : periInt === 'med' ? 0.8 : 0.4));
  const periProtMeal = Math.round(wN * 0.4);
  const eaRes = computeEA({
    intakeKcal: Math.max(800, parseFloat(eaKcal) || 1800),
    weightKg: wN,
    lbmKg: lbmN,
    bodyFatPct: bfN,
    isTrainingDay: (parseFloat(eaTrainMin) || 0) > 0,
    trainDurationMin: Math.max(0, Math.min(240, parseFloat(eaTrainMin) || 0)),
    trainIntensity: periInt === 'high' ? 'high' : periInt === 'low' ? 'low' : 'medium',
    sex: cSex,
  });

  const navTab = (tab: string) => {
    try {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab } }));
    } catch {}
  };

  const sections = [
    {
      title: '🎯 Расчёт КБЖУ и BMR (Миффлин, Катч-МакАрдл, Каннингем)',
      body: '• Миффлин–Сан-Жеор: 10×вес + 6.25×рост − 5×возраст (+5 М / −161 Ж)\n• Катч-МакАрдл / Каннингем (по LBM при известном % жира): 370 + 21.6×LBM / 500 + 22×LBM\n• TDEE = BMR × PAL (обычно 1.2–1.9 в зависимости от шагов и тренировок)\n• Белок: 1.6–2.2 г/кг (0.4–0.55 г/кг на приём); жиры ≥0.7–1.0 г/кг; остаток — углеводы.',
    },
    {
      title: '🥗 Генерация плана и v2-скоринг',
      body: '• План подбирается из FOOD_DB + ваших продуктов по КБЖУ, аллергенам, бюджету и профилю здоровья\n• Учитываются DIAAS белка, PRAL, mTOR/лейцин (2.5–3.0 г порог), ГН и взаимодействия с курсом препаратов\n• Переход к «Справочнику» и «Нутрициологу» открывает живые разборы под ваши анализы.',
    },
    {
      title: '🔄 Периодизация, рефиды и тайминг',
      body: '• Рабочее окно белка вокруг тренировки — 4–6 ч; главное — суточная сумма белка\n• Углеводное циклирование: больше углеводов в тренировочные дни, ниже в дни отдыха\n• Электролиты: ориентир K:Na ≥ 2.0 (калий 3500–4700 мг, натрий ~1500–2500 мг по спортивной нагрузке).',
    },
    {
      title: '🩺 Белок, почки и клинические модули',
      body: '• При высокой мышечной массе / приёме креатина креатинин может быть ложно повышен — используйте цистатин C (CKD-EPI Cr-CysC)\n• Все расчёты — самонаблюдение и планирование; при СКФ <60 или стойкой протеинурии обратитесь к врачу.',
    },
  ];
  const calcInputSt: React.CSSProperties = {
    width: '100%',
    minHeight: 44,
    padding: '8px 10px',
    borderRadius: 10,
    fontSize: 12,
    background: 'var(--surface-1, #12161d)',
    border: '1px solid rgba(255,255,255,0.1)',
    color: '#fff',
    boxSizing: 'border-box',
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <ModernHero
        icon="ℹ️"
        title="Инфо и калькуляторы"
        subtitle="Научная база, 5 быстрых калькуляторов с автозаполнением из профиля и переходы в инструменты питания."
      />

      {/* Быстрые переходы */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[
          { tab: 'diary', label: '📓 Дневник' },
          { tab: 'individual', label: '🥗 План КБЖУ' },
          { tab: 'periodization', label: '🔄 Периодизация' },
          { tab: 'nutria', label: '🧑‍⚕️ Нутрициолог' },
          { tab: 'metabolic', label: '🔥 Метаболизм' },
          { tab: 'kidney', label: '🫘 Почки/белок' },
          { tab: 'usefulness', label: '🧮 Полезность' },
          { tab: 'reference', label: '📖 Справочник' },
        ].map((b) => (
          <button
            type="button"
            key={b.tab}
            onClick={() => navTab(b.tab)}
            style={{
              padding: '8px 12px',
              minHeight: 44,
              borderRadius: 10,
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 700,
              background: 'rgba(0,230,138,0.1)',
              border: '1px solid rgba(0,230,138,0.25)',
              color: '#00e68a',
            }}
          >
            {b.label} →
          </button>
        ))}
      </div>

      {/* 5 интерактивных калькуляторов */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
        {/* 1. BMR/TDEE Comparator */}
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#00e68a', marginBottom: 8 }}>
            🔥 BMR / TDEE компаратор
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Вес (кг)
              <input type="number" value={cWeight} onChange={(e) => setCWeight(e.target.value)} style={calcInputSt} />
            </label>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Рост (см)
              <input type="number" value={cHeight} onChange={(e) => setCHeight(e.target.value)} style={calcInputSt} />
            </label>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Возраст
              <input type="number" value={cAge} onChange={(e) => setCAge(e.target.value)} style={calcInputSt} />
            </label>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Жир (%)
              <input type="number" value={cBf} onChange={(e) => setCBf(e.target.value)} style={calcInputSt} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
            {(['male', 'female'] as const).map((sx) => (
              <button
                type="button"
                key={sx}
                onClick={() => setCSex(sx)}
                style={{
                  padding: '6px 10px',
                  minHeight: 44,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  background: cSex === sx ? 'rgba(0,230,138,0.18)' : 'var(--surface-2, #181d26)',
                  border: cSex === sx ? '1px solid #00e68a' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: cSex === sx ? '#00e68a' : '#fff',
                }}
              >
                {sx === 'male' ? '♂ М' : '♀ Ж'}
              </button>
            ))}
            {[1.35, 1.55, 1.75].map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => setCPal(m)}
                style={{
                  padding: '6px 10px',
                  minHeight: 44,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  background: cPal === m ? 'rgba(96,165,250,0.18)' : 'var(--surface-2, #181d26)',
                  border: cPal === m ? '1px solid #60a5fa' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: cPal === m ? '#60a5fa' : '#fff',
                }}
              >
                ×{m}
              </button>
            ))}
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#fff',
              lineHeight: 1.6,
              background: 'var(--surface-2, #181d26)',
              padding: 8,
              borderRadius: 10,
            }}
          >
            <div>
              Миффлин: <b>{bmrMifflin}</b> BMR · <b style={{ color: '#00e68a' }}>{Math.round(bmrMifflin * cPal)}</b>{' '}
              ккал
            </div>
            <div>
              Катч-МакАрдл: <b>{bmrKatch}</b> BMR · <b style={{ color: '#60a5fa' }}>{Math.round(bmrKatch * cPal)}</b>{' '}
              ккал
            </div>
            <div>
              Каннингем: <b>{bmrCunn}</b> BMR · <b style={{ color: '#a78bfa' }}>{Math.round(bmrCunn * cPal)}</b> ккал
            </div>
          </div>
        </div>

        {/* 2. Peri-Workout & Leucine */}
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#f97316', marginBottom: 8 }}>
            ⏱ Пери-тренировка и лейцин
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            {(
              [
                ['low', 'Лёгкая'],
                ['med', 'Средняя'],
                ['high', 'Тяжёлая'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                type="button"
                key={id}
                onClick={() => setPeriInt(id)}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  background: periInt === id ? 'rgba(249,115,22,0.18)' : 'var(--surface-2, #181d26)',
                  border:
                    periInt === id ? '1px solid #f97316' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: periInt === id ? '#f97316' : '#fff',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#fff',
              lineHeight: 1.65,
              background: 'var(--surface-2, #181d26)',
              padding: 8,
              borderRadius: 10,
            }}
          >
            <div>
              До тренировки (за 1.5–2ч): <b>{periPreC} г У</b> + <b>{periProtMeal} г Б</b>
            </div>
            <div>
              После тренировки: <b>{periPostC} г У</b> + <b>{periProtMeal} г Б</b>
            </div>
            <div>
              Лейцин-порог на приём: <b>{aN >= 50 ? '3.0 г (50+)' : '2.5 г'}</b> (~
              {Math.round(periProtMeal * 0.08 * 10) / 10} г из {periProtMeal} г Б)
            </div>
          </div>
        </div>

        {/* 3. GL & GI Estimator */}
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#3b82f6', marginBottom: 8 }}>
            🍚 Оценка ГН (Glycemic Load)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Дост. угл (г)
              <input type="number" value={glCarbs} onChange={(e) => setGlCarbs(e.target.value)} style={calcInputSt} />
            </label>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              ГИ (0–100)
              <input type="number" value={glGi} onChange={(e) => setGlGi(e.target.value)} style={calcInputSt} />
            </label>
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#fff',
              lineHeight: 1.6,
              background: 'var(--surface-2, #181d26)',
              padding: 8,
              borderRadius: 10,
            }}
          >
            <div>
              Гликемическая нагрузка приёма: <b style={{ color: glCat.col }}>{glVal}</b>
            </div>
            <div>
              Уровень: <b style={{ color: glCat.col }}>{glCat.label}</b>
            </div>
          </div>
        </div>

        {/* 4. Electrolyte K:Na & Carb-Load */}
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#a78bfa', marginBottom: 8 }}>
            ⚡ Электролиты K:Na и карблоад
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Калий (мг)
              <input type="number" value={elK} onChange={(e) => setElK(e.target.value)} style={calcInputSt} />
            </label>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Натрий (мг)
              <input type="number" value={elNa} onChange={(e) => setElNa(e.target.value)} style={calcInputSt} />
            </label>
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#fff',
              lineHeight: 1.6,
              background: 'var(--surface-2, #181d26)',
              padding: 8,
              borderRadius: 10,
            }}
          >
            <div>
              K:Na соотношение: <b style={{ color: knaRatio >= 2 ? '#22c55e' : '#f59e0b' }}>{knaRatio}:1</b>{' '}
              {knaRatio >= 2 ? '(норма ≥2:1)' : '(ниже 2:1)'}
            </div>
            <div>
              Углеводная загрузка (6–8 г/кг):{' '}
              <b>
                {carbLoadMin}–{carbLoadMax} г/сут
              </b>
            </div>
          </div>
        </div>

        {/* 5. IOC REDs 2023 Energy Availability */}
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#ef4444', marginBottom: 8 }}>
            🛡️ Энергодоступность (IOC REDs EA)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Калории/сут
              <input type="number" value={eaKcal} onChange={(e) => setEaKcal(e.target.value)} style={calcInputSt} />
            </label>
            <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
              Трен. (мин/д)
              <input
                type="number"
                value={eaTrainMin}
                onChange={(e) => setEaTrainMin(e.target.value)}
                style={calcInputSt}
              />
            </label>
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#fff',
              lineHeight: 1.55,
              background: 'var(--surface-2, #181d26)',
              padding: 8,
              borderRadius: 10,
            }}
          >
            <div>
              EA:{' '}
              <b
                style={{
                  color: eaRes.status === 'optimal' ? '#00e68a' : eaRes.status === 'reduced' ? '#fbbf24' : '#ef4444',
                }}
              >
                {eaRes.ea} ккал/кг FFM
              </b>{' '}
              ({eaRes.zoneLabel})
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.68)' }}>
              FFM {eaRes.ffm} кг · нагрузка ~{eaRes.eee} ккал/д
            </div>
          </div>
        </div>
      </div>

      {/* Коллапсируемый научный гид */}
      <div style={{ padding: 14, ...modernCardBg }}>
        <div style={labelSec}>ℹ️ Как работает приложение</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {sections.map((s, i) => {
            const isOpen = openIdx === i;
            return (
              <div
                key={i}
                style={{
                  borderRadius: 12,
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIdx(isOpen ? null : i)}
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '10px 12px',
                    background: 'transparent',
                    border: 'none',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span>{s.title}</span>
                  <span style={{ fontSize: 10, color: '#00e68a' }}>{isOpen ? '▲' : '▼'}</span>
                </button>
                {isOpen && (
                  <div
                    style={{
                      padding: '0 12px 12px',
                      fontSize: 11,
                      color: 'rgba(255,255,255,0.82)',
                      lineHeight: 1.55,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {s.body}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const FavoritesTab: React.FC = () => {
  const [favTab, setFavTab] = useState<'products' | 'recipes' | 'plans' | 'stacks'>('products');
  const [favSearch, setFavSearch] = useState('');
  const [favTargetMeal, setFavTargetMeal] = useState<string>(() => mealForNow());
  const [favNotice, setFavNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [favs, setFavs] = useState<FavFood[]>(() => resolveFavorites());
  const removeFav = (id: string) => {
    removeFavorite(id);
    setFavs((prev) => prev.filter((f) => f.id !== id));
  };
  const myRecipes = useMemo<any[]>(() => {
    const userList = readUserRecipes().map((r) => ({ ...r, _isCatalog: false }));
    try {
      const starredKeys = new Set(readFavoriteRecipeNames().map((n) => recipeKey(n)));
      const seen = new Set(userList.map((r) => recipeKey(r.name || '')));
      const catalogFavs = (getRecipes() as any[])
        .filter((r) => r?.name && starredKeys.has(recipeKey(r.name)) && !seen.has(recipeKey(r.name)))
        .map((r) => ({
          ...r,
          kcal: r.kcal ?? r.totalMacros?.kcal ?? 0,
          protein: r.protein ?? r.totalMacros?.protein ?? 0,
          fat: r.fat ?? r.totalMacros?.fat ?? 0,
          carbs: r.carbs ?? r.totalMacros?.carbs ?? 0,
          _isCatalog: true,
        }));
      return [...userList, ...catalogFavs];
    } catch {
      return userList;
    }
  }, [favTab]);
  const savedPlans = useMemo<any[]>(() => {
    const readArr = (key: string): any[] => {
      try {
        const v = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(v) ? v : [];
      } catch {
        return [];
      }
    };
    const nutritionPlans = readArr('he_saved_nutrition_plans').map((p: any) => ({
      ...p,
      kcal:
        Number(p?.dayPlan?.totals?.kcal) ||
        Number(p?.threeDayPlan?.days?.[0]?.totals?.kcal) ||
        Number(p?.weekPlan?.days?.[0]?.totals?.kcal) ||
        Number(p?.kcal) ||
        0,
      days: Array.isArray(p?.weekPlan?.days)
        ? p.weekPlan.days.length
        : Array.isArray(p?.threeDayPlan?.days)
          ? p.threeDayPlan.days.length
          : p?.dayPlan
            ? 1
            : 0,
    }));
    return nutritionPlans.length > 0 ? nutritionPlans : readArr('he_my_plans');
  }, [favTab]);
  const [pendingPlanKey, setPendingPlanKey] = useState<string | null>(null);
  const applySavedPlan = (plan: any) => {
    const planDay = plan?.dayPlan || plan?.threeDayPlan?.days?.[0] || plan?.weekPlan?.days?.[0] || plan;
    const meals = Array.isArray(planDay?.meals) ? planDay.meals : [];
    if (meals.length === 0) {
      setFavNotice({ text: 'В этом плане нет приёмов для переноса', ok: false });
      (window as any).showToast?.('В этом плане нет приёмов для переноса', 'warning');
      return;
    }
    const targetDate = readSelectedDiaryDate();
    const planKey = `${targetDate}:${String(plan?.name || plan?.date || planDay?.name || 'plan')}`;
    let data: any = {};
    try {
      data = readDiaryV2();
    } catch {
      data = {};
    }
    const existingDay = data?.[targetDate];
    const hasEntries =
      !!existingDay &&
      Object.values(existingDay.meals || {}).some((list: any) => Array.isArray(list) && list.length > 0);
    if (hasEntries && pendingPlanKey !== planKey) {
      setPendingPlanKey(planKey);
      setFavNotice({
        text: 'В дне уже есть записи — нажмите «＋ В дневник» ещё раз, чтобы добавить план',
        ok: false,
      });
      (window as any).showToast?.(
        'В дне уже есть записи — нажмите «＋ В дневник» ещё раз, чтобы добавить план',
        'warning',
      );
      return;
    }
    setPendingPlanKey(null);
    const nextMeals: Record<string, any[]> = { ...(existingDay?.meals || {}) };
    let added = 0;
    for (const meal of meals) {
      const label = String(meal?.label || 'Приём пищи').slice(0, 32);
      for (const item of Array.isArray(meal?.items) ? meal.items : []) {
        const name = String(item?.name || '').trim();
        if (!name || !Number.isFinite(Number(item?.kcal))) continue;
        const rawQty = Number(item?.amount);
        const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.max(1, Math.min(2000, Math.round(rawQty))) : 100;
        const factor = qty / 100;
        const food = item?.id ? FOOD_DB.find((f: any) => f.id === String(item.id)) : undefined;
        const per100: Record<string, number> = {};
        for (const [key, value] of Object.entries((food as any)?.micros || {})) {
          const n = Number(value);
          if (Number.isFinite(n)) per100[key] = n;
        }
        const scaledMicros =
          Object.keys(per100).length > 0
            ? Object.fromEntries(
                Object.entries(per100).map(([key, value]) => [key, Math.round(value * factor * 100) / 100]),
              )
            : undefined;
        const itemFiber = Number(item?.fiber);
        const micros = food
          ? addFiberMicros(scaledMicros, food as any, qty)
          : Number.isFinite(itemFiber) && itemFiber > 0
            ? { fiber_g: Math.round(itemFiber * 10) / 10 }
            : undefined;
        const entry: any = {
          name,
          qty,
          kcal: Math.max(0, Math.round(Number(item?.kcal) || 0)),
          p: Math.max(0, Math.round((Number(item?.p) || 0) * 10) / 10),
          f: Math.max(0, Math.round((Number(item?.f) || 0) * 10) / 10),
          c: Math.max(0, Math.round((Number(item?.c) || 0) * 10) / 10),
          category: (food as any)?.category || 'other',
          ...(item?.id ? { foodId: String(item.id) } : {}),
          ...(micros ? { micros } : {}),
        };
        nextMeals[label] = [...(nextMeals[label] || []), entry];
        added++;
      }
    }
    if (added === 0) {
      setFavNotice({ text: 'В этом плане нет позиций для переноса', ok: false });
      (window as any).showToast?.('В этом плане нет позиций для переноса', 'warning');
      return;
    }
    try {
      data[targetDate] = { ...(existingDay || {}), meals: nextMeals };
      writeDiaryV2(data);
      window.dispatchEvent(new Event('he-diary-updated'));
    } catch {
      setFavNotice({ text: '❌ Не удалось перенести план в дневник', ok: false });
      (window as any).showToast?.('❌ Не удалось перенести план в дневник', 'warning');
      return;
    }
    const dateNote = targetDate !== localIsoDate() ? ` · ${selectedDateLabel(targetDate)}` : '';
    setFavNotice({ text: `✅ ${added} поз. добавлено в дневник${dateNote}`, ok: true });
    (window as any).showToast?.(`＋ ${added} поз. → дневник${dateNote}`);
  };
  const [savedStacks] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_finder_saved_stacks') || '[]');
    } catch {
      return [];
    }
  });
  const addFavoriteFoodToDiary = (f: FavFood) => {
    try {
      const qty = servingQtyGrams(f) || 100;
      const factor = qty / 100;
      const targetDate = readSelectedDiaryDate();
      const targetMeal = favTargetMeal || mealForNow();
      addMealEntryV2(targetDate, targetMeal, {
        foodId: f.id,
        name: f.name,
        qty,
        kcal: Math.round((Number(f.kcal) || 0) * factor),
        p: Math.round((Number(f.protein) || 0) * factor * 10) / 10,
        f: Math.round((Number(f.fat) || 0) * factor * 10) / 10,
        c: Math.round((Number(f.carbs) || 0) * factor * 10) / 10,
        category: f.category || 'other',
        ...(f.fiber ? { fiber: Math.round(f.fiber * factor * 10) / 10 } : {}),
        ...(f.micros ? { micros: f.micros } : {}),
      });
      window.dispatchEvent(new Event('he-diary-updated'));
      const dateNote = targetDate !== localIsoDate() ? ` · ${selectedDateLabel(targetDate)}` : '';
      setFavNotice({ text: `✅ ${f.name} (${qty}г) → ${targetMeal}${dateNote}`, ok: true });
      (window as any).showToast?.(`✅ ${f.name} → ${targetMeal}${dateNote}`);
    } catch {
      setFavNotice({ text: '⚠ Не удалось добавить в дневник', ok: false });
    }
  };
  const addFavoriteRecipeToDiary = (raw: any) => {
    try {
      const isCustom = !raw?._isCatalog;
      const entry = buildRecipeDiaryEntry(isCustom ? customRecipeToRecipe(raw) : raw, { custom: isCustom });
      const weight = Math.max(10, Math.round(Number(entry.qty) || 100));
      const factor = weight / 100;
      const meal =
        raw?.meal === 'breakfast'
          ? 'Завтрак'
          : raw?.meal === 'dinner'
            ? 'Ужин'
            : raw?.meal === 'snack'
              ? 'Перекус'
              : raw?.meal === 'lunch'
                ? 'Обед'
                : 'Приём пищи';
      const targetDate = readSelectedDiaryDate();
      addMealEntryV2(targetDate, meal, {
        name: entry.name,
        qty: weight,
        kcal: Math.round((entry.kcal || 0) * factor),
        p: Math.round((entry.p || 0) * factor * 10) / 10,
        f: Math.round((entry.f || 0) * factor * 10) / 10,
        c: Math.round((entry.c || 0) * factor * 10) / 10,
        category: 'other',
        micros: recipeMicros(entry.recipe?.components || []),
        recipe: entry.recipe,
      });
      window.dispatchEvent(new Event('he-diary-updated'));
      const dateNote = targetDate !== localIsoDate() ? ` · ${selectedDateLabel(targetDate)}` : '';
      setFavNotice({ text: `🍲 ${entry.name} → Дневник (${meal})${dateNote}`, ok: true });
      try {
        (window as any).showToast?.(`🍲 ${entry.name} → Дневник (${meal})${dateNote}`);
      } catch {}
    } catch {
      setFavNotice({ text: '⚠ Рецепт без состава — не удалось добавить', ok: false });
    }
  };
  const catLabels: Record<string, string> = {
    protein: '🥩 Мясо',
    dairy: '🥛 Молочка',
    carb: '🍚 Крупы',
    grain: '🌾 Зерно',
    fat: '🧈 Жиры',
    veg_fruit: '🥦 Овощи',
    fast_food: '🍔 Фастфуд',
    supplement: '💊 Добавки',
    other: '📦 Прочее',
  };
  const normQ = favSearch.toLowerCase().replace(/ё/g, 'е').trim();
  const visibleFavs = normQ
    ? favs.filter((f) => (f.name || '').toLowerCase().replace(/ё/g, 'е').includes(normQ))
    : favs;
  const visibleRecipes = normQ
    ? myRecipes.filter((r) =>
        String(r.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .includes(normQ),
      )
    : myRecipes;
  const visiblePlans = normQ
    ? savedPlans.filter((p) =>
        String(p.name || p.date || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .includes(normQ),
      )
    : savedPlans;
  const visibleStacks = normQ
    ? savedStacks.filter((s) => JSON.stringify(s).toLowerCase().replace(/ё/g, 'е').includes(normQ))
    : savedStacks;
  const groups: Record<string, FavFood[]> = {};
  visibleFavs.forEach((f) => {
    const g = (f.category && catLabels[f.category]) || '📦 Прочее';
    if (!groups[g]) groups[g] = [];
    groups[g].push(f);
  });
  const pill = (t: string, icon: string, label: string) => (
    <button
      type="button"
      onClick={() => setFavTab(t as any)}
      aria-pressed={favTab === t}
      style={{
        padding: '10px 14px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: favTab === t ? 700 : 500,
        cursor: 'pointer',
        minHeight: 44,
        border: favTab === t ? '1px solid #00e68a' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        background: favTab === t ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
        color: favTab === t ? '#00e68a' : 'rgba(255,255,255,0.7)',
        boxShadow: favTab === t ? '0 2px 8px rgba(0,230,138,0.2)' : 'none',
      }}
    >
      {icon} {label}
    </button>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <ModernHero
        icon="⭐"
        title="Избранное"
        subtitle="Твои сохранённые продукты, рецепты и планы — быстрый перенос в дневник и корзину."
      />
      <ModernSearch value={favSearch} onChange={setFavSearch} placeholder="Поиск по избранному…" />
      {favNotice && (
        <div
          role="status"
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            fontSize: 11,
            background: favNotice.ok ? 'rgba(0,230,138,0.10)' : 'rgba(245,158,11,0.10)',
            border: `1px solid ${favNotice.ok ? 'rgba(0,230,138,0.25)' : 'rgba(245,158,11,0.25)'}`,
            color: favNotice.ok ? '#00e68a' : '#fbbf24',
          }}
        >
          {favNotice.text}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 12 }}>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', padding: '4px 0' }}>
          {pill('products', '⭐', `Продукты (${visibleFavs.length})`)}
          {pill('recipes', '🍳', `Рецепты (${visibleRecipes.length})`)}
          {pill('plans', '📋', `Планы (${visiblePlans.length})`)}
          {pill('stacks', '🧩', `Стеки (${visibleStacks.length})`)}
        </div>
        {favTab === 'products' && (
          <div style={{ padding: 14, ...modernCardBg }}>
            <div style={labelSec}>⭐ Избранные продукты ({visibleFavs.length}/100)</div>
            <div
              role="radiogroup"
              aria-label="Приём пищи для избранных продуктов"
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}
            >
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>В дневник →</span>
              {(['Завтрак', 'Обед', 'Ужин', 'Перекус'] as const).map((m) => {
                const active = favTargetMeal === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setFavTargetMeal(m)}
                    style={{
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 10,
                      border: active
                        ? '1px solid rgba(0,230,138,0.45)'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: active ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                      color: active ? '#00e68a' : 'rgba(255,255,255,0.78)',
                      fontSize: 11,
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
            {visibleFavs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 16, color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>
                {favs.length === 0 ? 'Нет избранных. Добавляйте из каталога ⭐.' : 'По запросу ничего не найдено.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {Object.entries(groups).map(([cat, items]) => (
                  <div key={cat}>
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: '#f97316',
                        marginBottom: 4,
                        padding: '2px 0',
                        borderBottom: '1px solid rgba(249,115,22,0.08)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {cat}{' '}
                      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', fontWeight: 400 }}>
                        ({items.length})
                      </span>
                    </div>
                    {items.map((f) => (
                      <div
                        key={f.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 14,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          marginBottom: 4,
                          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', overflowWrap: 'anywhere' }}>
                            {f.name}
                          </div>
                          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', marginTop: 2 }}>
                            {f.kcal}ккал • Б{f.protein} Ж{f.fat} У{f.carbs}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={() => addFavoriteFoodToDiary(f)}
                            aria-label={`Добавить ${f.name} в дневник`}
                            style={{
                              minHeight: 44,
                              padding: '0 10px',
                              borderRadius: 10,
                              fontSize: 10,
                              fontWeight: 800,
                              cursor: 'pointer',
                              background: 'rgba(0,230,138,0.12)',
                              border: '1px solid rgba(0,230,138,0.28)',
                              color: '#00e68a',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            ＋ В дневник
                          </button>
                          <button
                            type="button"
                            aria-label="В корзину"
                            onClick={() => {
                              const ok = addToCart({
                                name: f.name,
                                kcal: f.kcal,
                                amount: servingQtyGrams(f) || 100,
                                category: f.category,
                                protein: f.protein,
                                fat: f.fat,
                                carbs: f.carbs,
                              });
                              setFavNotice({ text: ok ? `🛒 ${f.name} в корзине` : '⚠ Ошибка корзины', ok });
                            }}
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 10,
                              fontSize: 14,
                              cursor: 'pointer',
                              background: 'rgba(96,165,250,0.12)',
                              border: '1px solid rgba(96,165,250,0.2)',
                              color: '#60a5fa',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            🛒
                          </button>
                          <button
                            type="button"
                            aria-label="Убрать из избранного"
                            onClick={() => removeFav(f.id)}
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 10,
                              border: 'none',
                              cursor: 'pointer',
                              background: 'rgba(239,68,68,0.12)',
                              color: '#ef4444',
                              fontSize: 14,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {favTab === 'recipes' && (
          <div style={{ padding: 14, ...modernCardBg }}>
            <div style={labelSec}>🍳 Избранные и свои рецепты ({visibleRecipes.length})</div>
            {visibleRecipes.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 16, color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>
                Нет рецептов. Создайте или отметьте ★ в 🍳 Рецепты.
              </div>
            ) : (
              visibleRecipes.slice(0, 50).map((r, i) => (
                <div
                  key={i}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid rgba(255,255,255,0.04)',
                    marginBottom: 4,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: '#fff', overflowWrap: 'anywhere' }}>
                      {r._isCatalog ? '★ ' : ''}
                      {r.name || 'Рецепт'}
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>
                      Ккал: {r.kcal || '—'} • Б{r.protein || 0} Ж{r.fat || 0} У{r.carbs || 0}
                      {r.ingredients?.length ? ` • ${r.ingredients.length} прод.` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addFavoriteRecipeToDiary(r)}
                    aria-label={`Добавить рецепт ${r.name || 'Рецепт'} в дневник`}
                    style={{
                      flexShrink: 0,
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      fontSize: 10,
                      fontWeight: 800,
                      border: '1px solid rgba(0,230,138,0.28)',
                      background: 'rgba(0,230,138,0.10)',
                      color: '#00e68a',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ＋ В дневник
                  </button>
                </div>
              ))
            )}
          </div>
        )}
        {favTab === 'plans' && (
          <div style={{ padding: 14, ...modernCardBg }}>
            <div style={labelSec}>📋 Сохранённые планы ({visiblePlans.length})</div>
            {visiblePlans.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 16, color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>
                Нет планов. Сохраните в 🥗 План.
              </div>
            ) : (
              visiblePlans.slice(0, 30).map((p, i) => {
                const firstDayMeals = (p.dayPlan || p.threeDayPlan?.days?.[0] || p.weekPlan?.days?.[0] || p)?.meals;
                return (
                  <div
                    key={i}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid rgba(255,255,255,0.04)',
                      marginBottom: 4,
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>
                      {p.name || p.date || `План ${i + 1}`}
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>
                      {[
                        p.name && p.date ? p.date : '',
                        p.kcal ? `${Math.round(p.kcal)} ккал` : '',
                        p.days ? `${p.days} дн.` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </div>
                    {Array.isArray(firstDayMeals) && firstDayMeals.length > 0 && (
                      <button
                        type="button"
                        onClick={() => applySavedPlan(p)}
                        style={{
                          marginTop: 6,
                          minHeight: 44,
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: '1px solid rgba(0,230,138,0.25)',
                          background: 'rgba(0,230,138,0.08)',
                          color: '#00e68a',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        ＋ В дневник
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
        {favTab === 'stacks' && (
          <div style={{ padding: 14, ...modernCardBg }}>
            <div style={labelSec}>🧩 Сохранённые стеки ({visibleStacks.length})</div>
            {visibleStacks.length > 0 && (
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', marginBottom: 6, lineHeight: 1.4 }}>
                Наборы, сохранённые из каталога Бадов. Включить стек можно в «Бады → Каталог стеков».
              </div>
            )}
            {visibleStacks.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 16, color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>
                Нет стеков. Сохраните в Бады → Готовые стеки.
              </div>
            ) : (
              visibleStacks.map((ids, i) => (
                <div
                  key={i}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid rgba(255,255,255,0.04)',
                    marginBottom: 4,
                  }}
                >
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>
                    {Array.isArray(ids) ? ids.join(', ') : JSON.stringify(ids)}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/** NutritionHeroStats — «съедено сегодня» в hero, ТОЛЬКО APK (isNativeApp гейт).
 *  Telegram его не рендерит вообще. */
const NutritionHeroStats: React.FC<{
  kcal: number;
  protein: number;
  targetKcal: number;
  targetProtein: number;
  dishes: number;
  waterMl?: number;
}> = ({ kcal, protein, targetKcal, targetProtein, dishes, waterMl = 0 }) => {
  const kcalPct = targetKcal > 0 ? Math.min(100, Math.round((kcal / targetKcal) * 100)) : 0;
  const pPct = targetProtein > 0 ? Math.min(100, Math.round((protein / targetProtein) * 100)) : 0;
  const bar = (pct: number) => (
    <span className="nutrition-hero-bar">
      <span className="nutrition-hero-bar-fill" style={{ width: `${pct}%` }} />
    </span>
  );
  return (
    <div className="nutrition-hero-stats" aria-label="Съедено сегодня">
      <div className="nutrition-hero-stat">
        <span className="nutrition-hero-stat-v">
          {Math.round(kcal)} / {targetKcal}
        </span>
        <span className="nutrition-hero-stat-l">ккал · {kcalPct}%</span>
        {bar(kcalPct)}
      </div>
      <div className="nutrition-hero-stat">
        <span className="nutrition-hero-stat-v">
          {Math.round(protein)} / {targetProtein} г
        </span>
        <span className="nutrition-hero-stat-l">белок · {pPct}%</span>
        {bar(pPct)}
      </div>
      <div className="nutrition-hero-stat">
        <span className="nutrition-hero-stat-v">
          {dishes}
          {waterMl > 0 ? ` · ${Math.round(waterMl / 100) / 10}л` : ''}
        </span>
        <span className="nutrition-hero-stat-l">{waterMl > 0 ? 'блюд · вода' : 'блюд сегодня'}</span>
      </div>
    </div>
  );
};

const NUTRITION_NAV_ALIASES: Record<string, { tab: ActiveTab; section: NutritionSection }> = {
  diary: { tab: 'diary', section: 'diary' },
  charts: { tab: 'charts', section: 'analytics' },
  reports: { tab: 'reports', section: 'analytics' },
  mealplan: { tab: 'mealplan', section: 'ration' },
  individual: { tab: 'mealplan', section: 'ration' },
  plan: { tab: 'mealplan', section: 'ration' },
  favorites: { tab: 'favorites', section: 'ration' },
  cart: { tab: 'cart', section: 'ration' },
  peak: { tab: 'peak', section: 'ration' },
  peak_week: { tab: 'peak', section: 'ration' },
  taper: { tab: 'peak', section: 'ration' },
  catalog: { tab: 'catalog', section: 'kitchen' },
  recipes: { tab: 'recipes', section: 'kitchen' },
  restaurant: { tab: 'restaurant', section: 'kitchen' },
  customfood: { tab: 'customfood', section: 'kitchen' },
  custom_food: { tab: 'customfood', section: 'kitchen' },
  reference: { tab: 'reference', section: 'analysis' },
  info: { tab: 'info', section: 'analysis' },
  usefulness: { tab: 'usefulness', section: 'analysis' },
  metabolic: { tab: 'metabolic', section: 'analysis' },
  proteinkidney: { tab: 'proteinkidney', section: 'analysis' },
  protein_kidney: { tab: 'proteinkidney', section: 'analysis' },
  kidney: { tab: 'proteinkidney', section: 'analysis' },
  planreport: { tab: 'planreport', section: 'analysis' },
  plan_report: { tab: 'planreport', section: 'analysis' },
  organload: { tab: 'organload', section: 'analysis' },
  organ_load: { tab: 'organload', section: 'analysis' },
  periodization: { tab: 'periodization', section: 'analysis' },
  overview: { tab: 'overview', section: 'overview' },
  progress: { tab: 'progress', section: 'all' },
  nutria: { tab: 'nutria', section: 'all' },
  advisor: { tab: 'nutria', section: 'all' },
  visualize: { tab: 'visualize', section: 'all' },
  achievements: { tab: 'achievements', section: 'all' },
  quests: { tab: 'quests', section: 'all' },
};

export const NutritionScreen: React.FC<{ initialSubTab?: string }> = ({ initialSubTab }) => {
  const linked = useDataLink();
  const [tab, setTab] = useState<ActiveTab>('mealplan');
  const [page, setPage] = useState<NutritionPage>('hero');
  const [scanOpen, setScanOpen] = useState(false);

  /**
   * Микросы сканера → канон дневника (`*_mg`/`*_mcg`). OFF отдаёт их на 100 г;
   * раньше объект терялся и отчёт заполнял витамины «по имени продукта».
   */
  const scanMicros = (src: any): Record<string, number> | undefined => {
    if (!src) return undefined;
    const map: Array<[string, number | undefined]> = [
      ['sodium_mg', src.sodium ?? src.Na],
      ['potassium_mg', src.potassium ?? src.K],
      ['magnesium_mg', src.magnesium ?? src.Mg],
      ['calcium_mg', src.calcium ?? src.Ca],
      ['iron_mg', src.iron ?? src.Fe],
      ['zinc_mg', src.zinc ?? src.Zn],
      ['vitamin_c_mg', src.vitaminC ?? src.VitC],
      ['vitamin_d_mcg', src.vitaminD ?? src.VitD],
      ['vitamin_b12_mcg', src.vitaminB12 ?? src.VitB12],
    ];
    const out: Record<string, number> = {};
    for (const [key, value] of map) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) out[key] = value;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const onScanProduct = (
    p: {
      name?: string;
      kcal?: number;
      protein?: number;
      fat?: number;
      carbs?: number;
      barcode?: string;
      category?: string;
      foodId?: string;
      micros?: Record<string, number>;
      [key: string]: any;
    },
    grams?: number,
    opts?: { keepOpen?: boolean },
  ) => {
    try {
      // Порция из карточки сканера: КБЖУ и микросы масштабируются на её вес,
      // а не пишутся как «100 г», что бы человек ни держал в руках.
      const qty = Math.max(1, Math.min(2000, Math.round(Number(grams) || 100)));
      const factor = qty / 100;
      const item = productToFoodItem(p as any);
      // Канон дат: календарный день — только из core/local-date. Здесь был
      // toISOString(), т.е. UTC: в вечерние часы на телефоне UTC+ скан уезжал
      // во ВЧЕРАШНИЙ день дневника, и итоги дня (а с ними и сравнение с
      // целями программы) считали не тот день.
      const today = localIsoDate();
      const foodId = (item as any).id || p.foodId;
      const category = (item as any).category || p.category;
      const microsPer100 = scanMicros(p.micros) || scanMicros(item);
      const scaledMicros = microsPer100
        ? Object.fromEntries(Object.entries(microsPer100).map(([k, v]) => [k, Math.round(v * factor * 100) / 100]))
        : undefined;
      const entry = {
        name: String(item.name || 'Сканированный продукт').slice(0, 120),
        kcal: Math.max(0, Math.round((item.kcal || 0) * factor)),
        p: Math.round((item.protein || 0) * factor * 10) / 10,
        f: Math.round((item.fat || 0) * factor * 10) / 10,
        c: Math.round((item.carbs || 0) * factor * 10) / 10,
        qty,
        // Раньше терялись: без foodId/категории позиция не участвовала в
        // отчётах по качеству, аллергенах и повторном скане.
        foodId: foodId || undefined,
        category: category || undefined,
        micros: addFiberMicros(scaledMicros, item as any, qty),
        barcode: p.barcode,
        source: p.barcode ? 'barcode' : 'offline',
      };
      // FIX (аудит NUT-05): ключ приёма — канонический 'Перекус' из MEAL_PRESETS,
      // а не английский 'snack' (его не знает ни список дня, ни отчёт).
      addMealEntryV2(today, 'Перекус', entry as any);
      // Сверка с действующими ограничениями программы (предупреждение, не запрет).
      const summary = summarizeImportChecks(
        [{ name: entry.name, foodId: foodId, category }],
        readProgramRestrictions(),
      );
      if (opts?.keepOpen) {
        // Несколько товаров подряд: карточка сканера остаётся, из дневника не уводим.
        try {
          const note = summary.text ? ` · ${summary.text}` : '';
          (window as any).showToast?.(
            `✓ ${entry.name} · ${qty} г → перекус${note}`,
            summary.text ? 'warning' : 'success',
          );
        } catch {
          /* ignore */
        }
        return;
      }
      setScanOpen(false);
      setTab('diary');
      setPage('tabs');
      setNutritionSection('diary');
      if (summary.text) {
        // Канон тостов проекта — window.showToast (ставится контуром питания).
        // Вызываем через guard: этот экран рендерится и без него.
        try {
          (window as any).showToast?.(summary.text, 'warning');
        } catch {
          /* ignore */
        }
      }
    } catch {
      if (!opts?.keepOpen) setScanOpen(false);
    }
  };
  const [nutritionSection, setNutritionSection] = useState<NutritionSection>('all');
  const [navOpen, setNavOpen] = useState(false);
  const [foodEntries, setFoodEntries] = useState<DiaryEntry[]>([]);
  const [dailyLogs, setDailyLogs] = useState<Record<string, DiaryEntry[]>>({});
  // «Сегодня» для hero: ЛОКАЛЬНЫЙ календарный день (был toISOString → UTC и в
  // вечерние часы показывал вчерашние итоги) + живое обновление после полуночи.
  const [todayIso, setTodayIso] = useState(() => localIsoDate());

  // Виджет «Питание»: «Скан»/«Фото» открывают Питание и сразу нужный сценарий.
  // Флаг в sessionStorage переживает поздний монтаж ленивого экрана.
  useEffect(() => {
    const openFromWidget = () => {
      let want: string | null = null;
      try {
        want = sessionStorage.getItem('he:nut-open');
        if (want) sessionStorage.removeItem('he:nut-open');
      } catch {
        return;
      }
      if (!want) return;
      setPage('tabs');
      setNutritionSection('diary');
      setTab('diary');
      if (want === 'photo') {
        // Камеру открывает дневник (useLabelScan) — флаг переживает его монтаж.
        try {
          sessionStorage.setItem('he:nut-label-cam', '1');
        } catch {
          /* ignore */
        }
        window.setTimeout(() => {
          window.dispatchEvent(new Event('he-nutrition-label-camera'));
        }, 500);
      } else if (want === 'add') {
        // «Записать приём пищи» (FAB «＋» / быстрый переход профиля): дневник
        // сразу открывается на вкладке «Добавить». Флаг читает NutritionDiary
        // при монтаже, событие — если дневник уже смонтирован.
        try {
          sessionStorage.setItem('he:nut-diary-tab', 'add');
        } catch {
          /* ignore */
        }
        window.setTimeout(() => {
          window.dispatchEvent(new Event('he-nutrition-diary-tab'));
        }, 120);
      } else {
        setScanOpen(true);
      }
    };
    openFromWidget();
    window.addEventListener('he-nutrition-open', openFromWidget);
    return () => window.removeEventListener('he-nutrition-open', openFromWidget);
  }, []);

  useEffect(() => {
    try {
      const diary = readDiaryV2();
      if (Object.keys(diary).length > 0) {
        const allEntries: DiaryEntry[] = [];
        const logs: Record<string, DiaryEntry[]> = {};
        Object.entries(diary).forEach(([date, d]: [string, any]) => {
          const dayEntries: DiaryEntry[] = [];
          Object.values(d.meals || {})
            .flat()
            .forEach((m: any) => {
              const entry: DiaryEntry = {
                name: m.name,
                kcal: m.kcal,
                p: m.p,
                f: m.f,
                c: m.c,
                date,
                foodId: m.foodId || m.id,
                qty: m.qty,
                fiber: m.fiber,
                micros: m.micros,
              };
              allEntries.push(entry);
              dayEntries.push(entry);
            });
          logs[date] = dayEntries;
        });
        setFoodEntries(allEntries);
        setDailyLogs(logs);
      }
    } catch {}
  }, []);

  const navigateToNutritionTab = React.useCallback((rawTarget: unknown) => {
    const rawKey = String(rawTarget || '').trim();
    if (!rawKey) return;
    if (rawKey === 'peri') {
      try {
        localStorage.setItem('he_plan_active_tab', 'peri');
      } catch {}
      setTab('mealplan');
      setPage('tabs');
      setNutritionSection('ration');
      return;
    }
    const resolved = NUTRITION_NAV_ALIASES[rawKey];
    if (!resolved) return;
    setTab(resolved.tab);
    setPage('tabs');
    setNutritionSection(resolved.section);
  }, []);

  useEffect(() => {
    if (initialSubTab) navigateToNutritionTab(initialSubTab);
  }, [initialSubTab, navigateToNutritionTab]);

  // B3: Reload diary data from localStorage when NutritionDiary reports changes
  const reloadDiary = () => {
    try {
      const diary = readDiaryV2();
      if (Object.keys(diary).length > 0) {
        const allEntries: DiaryEntry[] = [];
        const logs: Record<string, DiaryEntry[]> = {};
        Object.entries(diary).forEach(([date, d]: [string, any]) => {
          const dayEntries: DiaryEntry[] = [];
          Object.values(d.meals || {})
            .flat()
            .forEach((m: any) => {
              const entry: DiaryEntry = {
                name: m.name,
                kcal: m.kcal,
                p: m.p,
                f: m.f,
                c: m.c,
                date,
                foodId: m.foodId || m.id,
                qty: m.qty,
                fiber: m.fiber,
                micros: m.micros,
              };
              allEntries.push(entry);
              dayEntries.push(entry);
            });
          logs[date] = dayEntries;
        });
        setFoodEntries(allEntries);
        setDailyLogs(logs);
      } else {
        setFoodEntries([]);
        setDailyLogs({});
      }
    } catch {}
  };

  useEffect(() => onDiaryChangeV2(() => reloadDiary()), []);

  // Полночь/возврат в приложение: «сегодня» в hero переключается на новый день
  // без перезапуска, а внешние изменения (виджет/дневник) подхватываются по событиям.
  useEffect(() => {
    const checkMidnightOnly = () => {
      const now = localIsoDate();
      setTodayIso((prev) => (prev === now ? prev : now));
    };
    const onVisibleOrFocus = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkMidnightOnly();
      reloadDiary();
    };
    const onDiaryEvt = () => reloadDiary();
    onVisibleOrFocus();
    const id = window.setInterval(checkMidnightOnly, 60_000);
    window.addEventListener('he-diary-updated', onDiaryEvt);
    document.addEventListener('visibilitychange', onVisibleOrFocus);
    window.addEventListener('focus', onVisibleOrFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('he-diary-updated', onDiaryEvt);
      document.removeEventListener('visibilitychange', onVisibleOrFocus);
      window.removeEventListener('focus', onVisibleOrFocus);
    };
  }, []);

  useEffect(() => {
    reloadDiary();
  }, [todayIso]);

  // Open diary tab directly when navigated from Profile → diaries → Питание
  useEffect(() => {
    try {
      if (localStorage.getItem('he_nav_nutrition_diary') === '1') {
        localStorage.removeItem('he_nav_nutrition_diary');
        setTab('diary');
        setPage('tabs');
        setNutritionSection('diary');
      }
    } catch {}
  }, []);

  // Мост из глубины плана на верхние табы (напр. «🏁 Настроить тапер» в Настройках → топ-таб Тапер).
  // Поднятие провайдера разорвало прямой setPlanTab('peak') — событие чинит навигацию без связности.
  useEffect(() => {
    const onOpenTab = (e: Event) => {
      try {
        navigateToNutritionTab((e as CustomEvent<string>).detail);
      } catch {}
    };
    const onNutNav = (e: Event) => {
      try {
        const detail = (e as CustomEvent<any>).detail;
        const targetTab = typeof detail === 'string' ? detail : detail?.tab;
        if (targetTab) navigateToNutritionTab(targetTab);
      } catch {}
    };
    window.addEventListener('nutrition-open-tab', onOpenTab as EventListener);
    window.addEventListener('he-nut-nav', onNutNav as EventListener);
    return () => {
      window.removeEventListener('nutrition-open-tab', onOpenTab as EventListener);
      window.removeEventListener('he-nut-nav', onNutNav as EventListener);
    };
  }, [navigateToNutritionTab]);

  // Daily aggregates: group food entries by date for correct weekly averages and charts
  const dailyAggregates = useMemo(() => {
    const days = Object.entries(dailyLogs).sort(([a], [b]) => a.localeCompare(b));
    return days.map(([date, entries]) => ({
      date,
      kcal: entries.reduce((s, e) => s + (e.kcal || 0), 0),
      protein: entries.reduce((s, e) => s + (e.p || 0), 0),
      fat: entries.reduce((s, e) => s + (e.f || 0), 0),
      carbs: entries.reduce((s, e) => s + (e.c || 0), 0),
    }));
  }, [dailyLogs]);

  const avgDailyKcal = useMemo(() => {
    if (dailyAggregates.length === 0) return 0;
    return dailyAggregates.reduce((s, d) => s + d.kcal, 0) / dailyAggregates.length;
  }, [dailyAggregates]);
  const avgDailyProtein = useMemo(() => {
    if (dailyAggregates.length === 0) return 0;
    return dailyAggregates.reduce((s, d) => s + d.protein, 0) / dailyAggregates.length;
  }, [dailyAggregates]);
  const avgDailyFat = useMemo(() => {
    if (dailyAggregates.length === 0) return 0;
    return dailyAggregates.reduce((s, d) => s + d.fat, 0) / dailyAggregates.length;
  }, [dailyAggregates]);
  const avgDailyCarbs = useMemo(() => {
    if (dailyAggregates.length === 0) return 0;
    return dailyAggregates.reduce((s, d) => s + d.carbs, 0) / dailyAggregates.length;
  }, [dailyAggregates]);
  // FIX (аудит NUT-30): `microsIntake` не передавался — блок «Микронутриенты»
  // в обзоре не мог отрисоваться. Считаем среднее по дням с записями из
  // сохранённых микро дневника (тот же источник, что у карточки дня).
  const avgDailyMicros = useMemo(() => {
    const dates = Object.keys(dailyLogs);
    if (dates.length === 0) return {} as Record<string, number>;
    const sums: Record<string, number> = {};
    let days = 0;
    for (const date of dates) {
      const entries = dailyLogs[date] || [];
      if (entries.length === 0) continue;
      // FIX (ревью): день без микро (старые/ручные записи) не должен разбавлять
      // среднее; длинные ключи сканера канонизируем (iron_mg → Fe), иначе блок
      // показывал ложный дефицит при нормальном рационе.
      let dayHasMicros = false;
      for (const entry of entries) {
        const micros = (entry as any)?.micros;
        if (!micros || typeof micros !== 'object') continue;
        for (const [key, value] of Object.entries(micros)) {
          const n = Number(value);
          if (!Number.isFinite(n)) continue;
          const canon = canonicalMicroKey(key);
          sums[canon] = (sums[canon] || 0) + n;
          dayHasMicros = true;
        }
      }
      if (dayHasMicros) days++;
    }
    if (days === 0) return {} as Record<string, number>;
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(sums)) out[key] = Math.round((value / days) * 10) / 10;
    return out;
  }, [dailyLogs]);

  // Chart data arrays (7/14/30 day ranges)
  const chartKcalData = useMemo(() => {
    return dailyAggregates.slice(-30).map((d) => d.kcal);
  }, [dailyAggregates]);
  const chartProteinData = useMemo(() => {
    return dailyAggregates.slice(-30).map((d) => d.protein);
  }, [dailyAggregates]);
  const chartLabels = useMemo(() => {
    return dailyAggregates.slice(-30).map((d) => d.date.slice(5));
  }, [dailyAggregates]);

  const cartCount = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('he_nutrition_carts') || '[]').reduce(
        (s: number, st: any) => s + (st.items?.length || 0),
        0,
      );
    } catch {
      return 0;
    }
  }, [tab]);

  const [planTargetsSnapshot, setPlanTargetsSnapshot] = useState<PlanKbjuTargets | null>(() => readPlanTargets());
  const [customTargetsSnapshot, setCustomTargetsSnapshot] = useState(() => loadCustomTargets());
  useEffect(() => {
    const read = () => {
      setPlanTargetsSnapshot(readPlanTargets());
      setCustomTargetsSnapshot(loadCustomTargets());
    };
    window.addEventListener(PLAN_TARGETS_EVENT, read as EventListener);
    window.addEventListener('he:custom-targets-changed', read as EventListener);
    window.addEventListener('storage', read);
    window.addEventListener('focus', read);
    return () => {
      window.removeEventListener(PLAN_TARGETS_EVENT, read as EventListener);
      window.removeEventListener('he:custom-targets-changed', read as EventListener);
      window.removeEventListener('storage', read);
      window.removeEventListener('focus', read);
    };
  }, []);

  // Профильный расчёт — последний фолбэк, если нет целей плана/своих целей.
  const profileTargets = useMemo<PlanKbjuTargets | null>(() => {
    const s: any = linked.profile?.settings;
    const p = s?.personal;
    const tr = s?.training;
    if (!p?.weight) return null;
    const steps = Number(s?.lifestyle?.dailySteps ?? tr?.dailySteps) || 0;
    const pal = Math.min(
      1.9,
      derivePAL(tr?.daysPerWeek, tr?.minutesPerSession) + (steps >= 12000 ? 0.08 : steps >= 8000 ? 0.04 : 0),
    );
    const goal = s?.goals?.primaryGoal || s?.lifestyle?.goal || tr?.primaryGoal || 'maintenance';
    try {
      const t = calcNutrition({
        weightKg: p.weight,
        heightCm: p.height || 175,
        age: p.age || 30,
        sex: p.sex || 'male',
        pal,
        goal,
      });
      return { kcal: t.kcal, protein: t.protein, fats: t.fats, carbs: t.carbs };
    } catch {
      return null;
    }
  }, [linked.profile]);

  // Единый источник целей: сначала ФАКТИЧЕСКИЕ цели Плана, иначе пользовательские цели
  // (custom_targets_v1), иначе — профильный расчёт.
  const macroTargets = useMemo(() => {
    if (planTargetsSnapshot) return planTargetsSnapshot;
    if (customTargetsSnapshot && customTargetsSnapshot.kcal > 0) {
      return {
        kcal: Math.round(customTargetsSnapshot.kcal),
        protein: Math.round(customTargetsSnapshot.protein),
        fats: Math.round(customTargetsSnapshot.fat),
        carbs: Math.round(customTargetsSnapshot.carbs),
      };
    }
    if (profileTargets) return profileTargets;
    return { kcal: 2500, protein: 160, fats: 70, carbs: 300 };
  }, [planTargetsSnapshot, customTargetsSnapshot, profileTargets]);

  /**
   * Цель на КОНКРЕТНУЮ дату: день недельного/3-дневного/одиночного плана
   * (свои dayTargets, тренировка/отдых/рефид/диет-брейк) → плоская цель плана →
   * свои цели → профиль. Дневник и отчёт сравнивают день с его целью, а не со средним.
   */
  const resolveDayTargets = React.useCallback(
    (date: string) => {
      const settings: any = linked.profile?.settings;
      const personal = settings?.personal;
      const goal =
        settings?.goals?.primaryGoal || settings?.lifestyle?.goal || settings?.training?.primaryGoal || 'maintenance';
      const bfRaw = Number(personal?.bodyFatPct ?? personal?.bodyFat);
      const sexRaw = personal?.sex;
      const res = resolveDayTargetsForDate({
        date,
        plan: readPlanForDiary(),
        flatTargets: planTargetsSnapshot,
        customTargets: customTargetsSnapshot,
        profileTargets,
        goal,
        bodyFatPct: Number.isFinite(bfRaw) && bfRaw > 0 ? bfRaw : null,
        sex: sexRaw === 'female' ? 'female' : sexRaw === 'male' ? 'male' : undefined,
      });
      if (!res) return null;
      return {
        targets: res.targets,
        kind: res.kind,
        label: res.label,
        note: res.note,
        isRefeed: res.isRefeed,
      };
    },
    [linked.profile, planTargetsSnapshot, customTargetsSnapshot, profileTargets],
  );

  const [waterTick, setWaterTick] = useState(0);
  useEffect(() => {
    const onWater = () => setWaterTick((t) => t + 1);
    window.addEventListener('he-water-updated', onWater);
    window.addEventListener('storage', onWater);
    return () => {
      window.removeEventListener('he-water-updated', onWater);
      window.removeEventListener('storage', onWater);
    };
  }, []);

  const todayWaterMl = useMemo(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('he_water_log') || '[]');
      if (!Array.isArray(raw)) return 0;
      const row = raw.find((w: any) => w?.date === todayIso);
      return Number(row?.amountMl) || 0;
    } catch {
      return 0;
    }
  }, [todayIso, foodEntries, waterTick]);

  const v2AdjustmentChips = useMemo(() => {
    if (tab !== 'mealplan') return [] as string[];
    const nv2 = getNutritionV2Data();
    const s: any = linked.profile?.settings;
    let v2Result: { adjustment: number } | null = null;
    if (s) {
      const p = s.personal || {};
      const tr = s.training || {};
      const rawGoal = s?.goals?.primaryGoal || s?.lifestyle?.goal || tr.primaryGoal || 'maintenance';
      const engineGoal =
        (
          {
            mass: 'bulk',
            strength: 'strength',
            fat_loss: 'cut',
            cutting: 'cut',
            maintenance: 'maintenance',
            recomposition: 'recomp',
          } as any
        )[rawGoal] || 'maintenance';
      const steps = Number(s?.lifestyle?.dailySteps ?? tr?.dailySteps) || 0;
      const pal = Math.min(
        1.9,
        derivePAL(tr?.daysPerWeek, tr?.minutesPerSession) + (steps >= 12000 ? 0.08 : steps >= 8000 ? 0.04 : 0),
      );
      try {
        v2Result = calcNutritionV2({
          weightKg: p.weight || 80,
          heightCm: p.height || 175,
          age: p.age || 30,
          sex: p.sex || 'male',
          pal,
          goal: engineGoal,
          bodyFatPercent: p.bodyFat,
        });
      } catch {
        v2Result = null;
      }
    }
    const active: string[] = [];
    if (nv2.lazyDayActive) active.push('🛋 Ленивый день');
    if (nv2.cravingMode) active.push('🍬 Хочу сладкое');
    if (nv2.compensationActive) active.push(`⚖ Компенсация ${nv2.compensationRemaining}ккал`);
    if (nv2.hungryLevel > 7) active.push('🔴 Высокий голод');
    if (nv2.metabolicAdaptation > 0) active.push(`📉 Адаптация -${Math.round(nv2.metabolicAdaptation * 100)}%`);
    if (v2Result && v2Result.adjustment !== 0)
      active.push(`📊 TDEE корр. ${v2Result.adjustment > 0 ? '+' : ''}${v2Result.adjustment}ккал`);
    return active;
  }, [tab, linked.profile, foodEntries]);

  // B2: Build meal visualizer items from selected diary date first, then saved day plan
  const visualizerItems = useMemo(() => {
    try {
      const targetDate = readSelectedDiaryDate() || localIsoDate();
      const diary = readDiaryV2();
      const dayData = diary[targetDate];
      if (dayData?.meals) {
        const items = Object.values(dayData.meals)
          .flat()
          .map((it: any, i: number) => {
            const weightG = Math.max(
              1,
              Math.round(Number(it?.qty) || Number(it?.amount) || (Number(it?.kcal) > 0 ? Number(it.kcal) / 2 : 100)),
            );
            const microFiber = Number(it?.micros?.fiber_g);
            const topFiber = Number(it?.fiber);
            const resolvedFiber =
              Number.isFinite(microFiber) && microFiber >= 0
                ? microFiber
                : Number.isFinite(topFiber) && topFiber >= 0
                  ? (topFiber * weightG) / 100
                  : undefined;
            return {
              id: String(it?.foodId || it?.id || `${it?.name || 'food'}_${i}`),
              name: String(it?.name || ''),
              weightG,
              ...(Number.isFinite(Number(it?.kcal)) ? { kcal: Math.round(Number(it.kcal)) } : {}),
              ...(Number.isFinite(Number(it?.p)) ? { p: Number(it.p) } : {}),
              ...(Number.isFinite(Number(it?.f)) ? { f: Number(it.f) } : {}),
              ...(Number.isFinite(Number(it?.c)) ? { c: Number(it.c) } : {}),
              ...(resolvedFiber !== undefined ? { fiber: resolvedFiber } : {}),
              ...(it?.category ? { category: String(it.category) } : {}),
            };
          })
          .filter((it: any) => it.name && it.weightG > 0);
        if (items.length > 0) return items;
      }
    } catch {}
    try {
      const planRaw = localStorage.getItem('he_day_plan');
      if (planRaw) {
        const plan = JSON.parse(planRaw);
        if (plan?.meals) {
          const items = plan.meals
            .flatMap((m: any) =>
              (m.items || []).map((it: any) => ({
                id: String(it.id || it.name || ''),
                name: String(it.name || ''),
                weightG: Number(it.amount) || 100,
                ...(Number.isFinite(Number(it?.kcal)) ? { kcal: Math.round(Number(it.kcal)) } : {}),
                ...(Number.isFinite(Number(it?.protein ?? it?.p)) ? { p: Number(it.protein ?? it.p) } : {}),
                ...(Number.isFinite(Number(it?.fat ?? it?.f)) ? { f: Number(it.fat ?? it.f) } : {}),
                ...(Number.isFinite(Number(it?.carbs ?? it?.c)) ? { c: Number(it.carbs ?? it.c) } : {}),
              })),
            )
            .filter((it: any) => it.weightG > 0);
          if (items.length > 0) return items;
        }
      }
    } catch {}
    return [];
  }, [tab, foodEntries]);

  const renderContent = () => {
    switch (tab) {
      case 'diary':
        return (
          <InfoErrorBoundary label="Дневник питания">
            <NutritionDiary
              foodEntries={foodEntries}
              targets={macroTargets}
              resolveDayTargets={resolveDayTargets}
              weight={(linked.profile?.settings as any)?.personal?.weight}
              age={(linked.profile?.settings as any)?.personal?.age}
              sex={(linked.profile?.settings as any)?.personal?.sex}
              goal={
                (linked.profile?.settings as any)?.goals?.primaryGoal ||
                (linked.profile?.settings as any)?.lifestyle?.goal ||
                (linked.profile?.settings as any)?.training?.primaryGoal ||
                'maintenance'
              }
              activityLevel={(() => {
                // FIX (аудит NUT-17): карточка качества судилась по «maintain/moderate» для всех.
                const settingsAny = linked.profile?.settings as any;
                const st = settingsAny?.training;
                const steps = Number(settingsAny?.lifestyle?.dailySteps ?? st?.dailySteps) || 0;
                const days = Number(st?.daysPerWeek) || 0;
                return steps >= 10000 || days >= 5 ? 'high' : steps >= 5000 || days >= 3 ? 'moderate' : 'low';
              })()}
              onDiaryChange={reloadDiary}
            />
          </InfoErrorBoundary>
        );
      case 'charts':
        return (
          <InfoErrorBoundary label="Графики">
            <Suspense
              fallback={
                <div className="native-skeleton-row" style={{ padding: 20 }} aria-label="Загрузка графиков">
                  <div className="native-skeleton" />
                  <div className="native-skeleton" />
                  <div className="native-skeleton" />
                </div>
              }
            >
              <NutritionCharts
                kcalData={chartKcalData}
                proteinData={chartProteinData}
                labels={chartLabels}
                dailyLogs={dailyLogs}
                targets={macroTargets}
              />
            </Suspense>
          </InfoErrorBoundary>
        );
      case 'mealplan':
        return (
          <InfoErrorBoundary label="План питания">
            <IndividualPlan
              profile={linked.profile}
              course={linked.course}
              labs={linked.labs}
              labAnalysis={linked.labAnalysis}
              embedded
            />
          </InfoErrorBoundary>
        );
      case 'cart':
        return (
          <InfoErrorBoundary label="Корзина">
            <CartTab />
          </InfoErrorBoundary>
        );
      case 'restaurant':
        return (
          <InfoErrorBoundary label="Ресторан">
            <RestaurantTab />
          </InfoErrorBoundary>
        );
      case 'favorites':
        return (
          <InfoErrorBoundary label="Избранное">
            <FavoritesTab />
          </InfoErrorBoundary>
        );
      case 'catalog':
        return (
          <InfoErrorBoundary label="Каталог">
            <CatalogTab />
          </InfoErrorBoundary>
        );
      case 'reference':
        return (
          <InfoErrorBoundary label="Справочник">
            <ReferenceTab />
          </InfoErrorBoundary>
        );
      case 'recipes':
        return (
          <InfoErrorBoundary label="Рецепты">
            <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
              <RecipesTab />
            </Suspense>
          </InfoErrorBoundary>
        );
      case 'reports':
        return (
          <InfoErrorBoundary label="Отчёты">
            <ReportsTab
              foodEntries={foodEntries}
              profile={linked.profile}
              targets={macroTargets}
              resolveDayTargets={resolveDayTargets}
            />
          </InfoErrorBoundary>
        );
      case 'customfood':
        return (
          <InfoErrorBoundary label="Свои продукты">
            <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
              <NutritionCustomFood />
            </Suspense>
          </InfoErrorBoundary>
        );
      case 'overview':
        return (
          <InfoErrorBoundary label="Обзор">
            <NutritionOverview
              profile={linked.profile}
              avgDailyKcal={avgDailyKcal}
              avgDailyProtein={avgDailyProtein}
              avgDailyFat={avgDailyFat}
              avgDailyCarbs={avgDailyCarbs}
              microsIntake={avgDailyMicros}
              todayKcal={(dailyLogs[todayIso] || []).reduce((s, e) => s + (e.kcal || 0), 0)}
              todayProtein={(dailyLogs[todayIso] || []).reduce((s, e) => s + (e.p || 0), 0)}
              todayFat={(dailyLogs[todayIso] || []).reduce((s, e) => s + (e.f || 0), 0)}
              todayCarbs={(dailyLogs[todayIso] || []).reduce((s, e) => s + (e.c || 0), 0)}
              targets={macroTargets}
            />
          </InfoErrorBoundary>
        );
      case 'info':
        return (
          <InfoErrorBoundary label="Инфо">
            <InfoTab />
          </InfoErrorBoundary>
        );
      case 'progress':
        return (
          <InfoErrorBoundary label="Прогресс">
            <ProgressTracker />
          </InfoErrorBoundary>
        );
      case 'nutria':
        return (
          <InfoErrorBoundary label="Нутрициолог">
            <NutriAdvisor />
          </InfoErrorBoundary>
        );
      case 'visualize':
        return (
          <InfoErrorBoundary label="Блюдо">
            <MealVisualizer items={visualizerItems} />
          </InfoErrorBoundary>
        );
      case 'achievements':
        return (
          <InfoErrorBoundary label="Достижения">
            <Achievements />
          </InfoErrorBoundary>
        );
      case 'quests':
        return (
          <InfoErrorBoundary label="Квесты">
            <DailyQuests />
          </InfoErrorBoundary>
        );
      case 'usefulness':
        return (
          <InfoErrorBoundary label="Полезность">
            <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
              <ProductUsefulnessPlanner />
            </Suspense>
          </InfoErrorBoundary>
        );
      case 'metabolic':
        return (
          <InfoErrorBoundary label="Метаболика">
            <MetabolicHub />
          </InfoErrorBoundary>
        );
      case 'proteinkidney':
        return (
          <InfoErrorBoundary label="Белок и почки">
            <ProteinKidneyPanel />
          </InfoErrorBoundary>
        );
      case 'planreport':
        return (
          <InfoErrorBoundary label="Отчёт плана">
            <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
              <PlanReportTab />
            </Suspense>
          </InfoErrorBoundary>
        );
      case 'organload':
        return (
          <InfoErrorBoundary label="Нагрузка БЖУ">
            <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
              <OrganLoadCalculator />
            </Suspense>
          </InfoErrorBoundary>
        );
      case 'periodization':
        return (
          <InfoErrorBoundary label="Периодизация питания">
            <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
              <NutritionPeriodizationTab />
            </Suspense>
          </InfoErrorBoundary>
        );
      case 'peak':
        return (
          <InfoErrorBoundary label="Тапер ББ">
            <Suspense fallback={<div style={{ padding: 16, fontSize: 11, opacity: 0.7 }}>Загрузка…</div>}>
              <PeakWeekTab />
            </Suspense>
          </InfoErrorBoundary>
        );
      default:
        return null;
    }
  };

  if (page === 'hero') {
    const todayEntries = dailyLogs[todayIso] || [];
    const todayKcal = todayEntries.reduce((s, e) => s + (e.kcal || 0), 0);
    const todayProtein = todayEntries.reduce((s, e) => s + (e.p || 0), 0);
    return (
      <div
        className="nutrition-hero ath-scope"
        style={{
          position: 'fixed',
          inset: 0,
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          height: '100dvh',
          maxHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          background: '#000',
          overflow: 'hidden',
        }}
      >
        <HeroImg
          webp="/nutrition-hero.webp"
          src="/nutrition-hero.jpg"
          alt=""
          style={{
            position: 'absolute',
            inset: 0,
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center',
          }}
        />
        <div
          style={{ position: 'absolute', inset: 0, background: 'linear-gradient(transparent 40%, rgba(0,0,0,0.88))' }}
        />
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
            padding: '16px 16px calc(var(--nav-height, 76px) + max(env(safe-area-inset-bottom, 0px), 28px) + 12px)',
          }}
        >
          <h1
            className="nutrition-hero-title"
            style={{
              fontSize: 22,
              fontWeight: 800,
              color: '#fff',
              margin: '0 0 2px',
              textShadow: '0 2px 14px rgba(0,0,0,0.9)',
            }}
          >
            Питание
          </h1>
          <p
            className="nutrition-hero-sub"
            style={{ fontSize: 11, color: '#fff', margin: '0 0 10px', textShadow: '0 1px 8px rgba(0,0,0,0.8)' }}
          >
            Рекомендации и составление рациона под указанные параметры
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="nutrition-hero-quick-btn"
              onClick={() => {
                setPage('tabs');
                setNutritionSection('diary');
                setTab('diary');
              }}
              style={{
                minHeight: 44,
                padding: '8px 14px',
                borderRadius: 12,
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ＋ Записать приём
            </button>
            {!isNativeApp() && (
              <span
                style={{
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.88)',
                  textShadow: '0 1px 6px rgba(0,0,0,0.85)',
                  fontWeight: 600,
                }}
              >
                Сегодня: {Math.round(todayKcal)}/{macroTargets.kcal} ккал | Б {Math.round(todayProtein)}/
                {macroTargets.protein}г{todayWaterMl > 0 ? ` | 💧 ${todayWaterMl} мл` : ''}
              </span>
            )}
          </div>
          {isNativeApp() && (
            <NutritionHeroStats
              kcal={todayKcal}
              protein={todayProtein}
              targetKcal={macroTargets.kcal}
              targetProtein={macroTargets.protein}
              dishes={todayEntries.length}
              waterMl={todayWaterMl}
            />
          )}
          <div className="nutrition-hero-cards" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              {
                section: 'diary' as NutritionSection,
                tab: 'diary' as ActiveTab,
                icon: 'notebook' as const,
                title: 'Дневник и аналитика',
                desc: 'Дневник, графики, отчёты',
                color: '#22c55e',
              },
              {
                section: 'ration' as NutritionSection,
                tab: 'mealplan' as ActiveTab,
                icon: 'bowl' as const,
                title: 'Мой рацион',
                desc: 'План, избранное, корзина',
                color: '#f97316',
              },
              {
                section: 'kitchen' as NutritionSection,
                tab: 'catalog' as ActiveTab,
                icon: 'bag' as const,
                title: 'Кухня',
                desc: 'Каталог, рецепты, рестораны',
                color: '#eab308',
              },
              {
                section: 'analysis' as NutritionSection,
                tab: 'reference' as ActiveTab,
                icon: 'bookOpen' as const,
                title: 'Знания и анализ',
                desc: 'Справочник, метаболика, белок/почки',
                color: '#38bdf8',
              },
            ].map((card) => (
              <button
                key={card.tab}
                onClick={() => {
                  setPage('tabs');
                  setNutritionSection(card.section);
                  setTab(card.tab);
                }}
                className="nutrition-hero-card"
                data-section={card.section}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                  background: 'rgba(24,24,27,0.15)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  color: 'var(--text)',
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    background: card.color + '20',
                    color: card.color,
                  }}
                >
                  <NativeIcon name={card.icon} size={20} />
                </div>
                <div style={{ flex: 1 }}>
                  <div
                    style={{ fontSize: 13, fontWeight: 700, marginBottom: 1, color: card.color, letterSpacing: -0.2 }}
                  >
                    {card.title}
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)' }}>{card.desc}</div>
                </div>
                <span style={{ color: card.color, fontSize: 16, opacity: 0.5 }}>→</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="screen nutrition nutrition-screen nutrition-tabs ath-scope"
      style={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        padding: 0,
      }}
    >
      <div
        className="nutrition-tabs-head"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: 0,
          padding: '8px 12px',
          flexShrink: 0,
          background: 'var(--surface-1, #12161d)',
          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          position: 'relative',
          top: 'auto',
          zIndex: 1,
        }}
      >
        {/* Единый ряд навигации: назад + бургер + текущий раздел. Дубль-подпись раздела убран. */}
        <div
          className="nutrition-nav-compact"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexShrink: 0,
            background: 'transparent',
          }}
        >
          <button
            onClick={() => setPage('hero')}
            aria-label="Назад"
            style={{
              width: 48,
              height: 48,
              borderRadius: 'var(--ath-radius, 14px)',
              cursor: 'pointer',
              fontSize: 20,
              color: 'var(--text, #f8fafc)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            ←
          </button>
          <button
            onClick={() => setNavOpen((v) => !v)}
            aria-label="Меню питания"
            aria-expanded={navOpen}
            className="nutrition-burger"
            style={{
              width: 48,
              height: 48,
              borderRadius: 'var(--ath-radius, 14px)',
              cursor: 'pointer',
              fontSize: 22,
              fontWeight: 800,
              flexShrink: 0,
              background: navOpen
                ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                : 'var(--surface-2, #181d26)',
              border: navOpen
                ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              color: navOpen ? 'var(--accent-contrast, #06281c)' : 'var(--text, #f8fafc)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ☰
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 15,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                letterSpacing: -0.3,
                lineHeight: 1.15,
              }}
            >
              Питание
            </div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--text-secondary, rgba(248,250,252,0.82))',
                whiteSpace: 'normal',
                overflowWrap: 'anywhere',
                lineHeight: 1.3,
              }}
            >
              {TAB_LABELS[tab] || tab}
              <span style={{ color: 'var(--text-muted, rgba(248,250,252,0.58))', fontWeight: 400 }}>
                {' '}
                ·{' '}
                {nutritionSection === 'diary'
                  ? 'Дневник'
                  : nutritionSection === 'ration'
                    ? 'Рацион'
                    : nutritionSection === 'kitchen'
                      ? 'Кухня'
                      : nutritionSection === 'analysis'
                        ? 'Анализ'
                        : nutritionSection === 'overview'
                          ? 'Обзор'
                          : 'Всё'}
              </span>
            </div>
          </div>
          {(isNativeApp() || isDesktopApp()) && (
            <button
              onClick={() => setScanOpen(true)}
              aria-label="Сканировать штрихкод"
              title="Сканировать штрихкод"
              className="nutrition-scan-btn"
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                cursor: 'pointer',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                color: 'var(--accent, #00e68a)',
              }}
            >
              <NativeIcon name="scan" size={18} />
            </button>
          )}
        </div>
        <div
          className="nutrition-quick-tabs"
          role="tablist"
          aria-label="Быстрое переключение вкладок питания"
          style={{
            display: 'flex',
            gap: 6,
            padding: '0 8px 8px',
            overflowX: 'auto',
            scrollbarWidth: 'none',
          }}
        >
          {(
            [
              { id: 'overview', label: '📊 Обзор', section: 'overview' },
              { id: 'diary', label: '📝 Дневник', section: 'diary' },
              { id: 'mealplan', label: '🥗 План', section: 'ration' },
              { id: 'charts', label: '📈 Графики', section: 'analytics' },
              { id: 'reports', label: '📋 Отчёты', section: 'analytics' },
              { id: 'recipes', label: '🍳 Рецепты', section: 'kitchen' },
            ] as const
          ).map((q) => {
            const active = tab === q.id;
            return (
              <button
                key={q.id}
                type="button"
                role="tab"
                aria-selected={active}
                className="nutrition-quick-tab"
                onClick={() => {
                  setTab(q.id);
                  setNutritionSection(q.section);
                }}
                style={{
                  padding: '8px 12px',
                  minHeight: 44,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: active
                    ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  color: active ? 'var(--accent, #00e68a)' : 'var(--text-secondary, rgba(248,250,252,0.82))',
                  fontSize: 12,
                  fontWeight: active ? 800 : 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {q.label}
              </button>
            );
          })}
        </div>
      </div>
      {/* Меню питания — ВНЕ .nutrition-tabs-head: backdrop-filter шапки
          превращал position:fixed в containing block, и выдвижная панель
          обрезалась высотой шапки (подвкладки были недоступны). Теперь это
          absolute-оверлей всего экрана Питания. */}
      {navOpen && (
        <div
          role="dialog"
          aria-label="Меню питания"
          style={{ position: 'absolute', inset: 0, zIndex: 1000 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setNavOpen(false);
          }}
        >
          <div
            style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)' }}
            onClick={() => setNavOpen(false)}
          />
          <div
            className="nutrition-nav-drawer"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: 'min(84vw,320px)',
              background: 'var(--surface-1, #12161d)',
              borderRight: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              boxShadow: 'var(--ath-shadow-elevated, 0 14px 36px rgba(0,0,0,0.42))',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              touchAction: 'pan-y',
              // §UI: панель живёт в stacking-контексте `.screen` (z-index:1), поэтому
              // плавающая нижняя навигация (`z-index:100`) остаётся сверху и перехватывает
              // тапы. Прежний зазор учитывал только safe-area, и последние подвкладки
              // уходили под пилюлю — «докрутил до конца, а нижних разделов нет».
              // Зазор — тот же `--tabbar-clear`, что у скролл-тела экрана.
              minHeight: 0,
              padding: '12px 12px calc(12px + var(--tabbar-clear, 110px))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ flex: 1, fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>Питание</div>
              <button
                onClick={() => setNavOpen(false)}
                aria-label="Закрыть меню"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
                  cursor: 'pointer',
                  fontSize: 16,
                }}
              >
                ✕
              </button>
            </div>
            {[
              { id: 'diary' as NutritionSection, label: '📓 Дневник' },
              { id: 'ration' as NutritionSection, label: '🥗 Рацион' },
              { id: 'kitchen' as NutritionSection, label: '🍳 Кухня' },
              { id: 'analysis' as NutritionSection, label: '📊 Анализ' },
            ].map((s) => (
              <div key={s.id} style={{ marginBottom: 10 }}>
                <button
                  onClick={() => {
                    setNutritionSection(s.id);
                    const first = (SECTION_TABS[s.id] || [])[0];
                    if (first) setTab(first as ActiveTab);
                  }}
                  className="nutrition-section"
                  data-active={nutritionSection === s.id}
                  aria-pressed={nutritionSection === s.id}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    minHeight: 44,
                    textAlign: 'left',
                    fontSize: 12,
                    fontWeight: 800,
                    border:
                      nutritionSection === s.id
                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: nutritionSection === s.id ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'transparent',
                    color:
                      nutritionSection === s.id
                        ? 'var(--accent, #00e68a)'
                        : 'var(--text-secondary, rgba(248,250,252,0.82))',
                  }}
                >
                  {s.label}
                </button>
                <div
                  className="nutrition-chips"
                  style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}
                >
                  {(SECTION_TABS[s.id] || []).map((t) => {
                    const isActive = tab === t;
                    return (
                      <button
                        key={t}
                        onClick={() => {
                          setTab(t as ActiveTab);
                          setNutritionSection(s.id);
                          setNavOpen(false);
                        }}
                        className="nutrition-chip"
                        data-active={isActive}
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: 10,
                          cursor: 'pointer',
                          minHeight: 44,
                          textAlign: 'left',
                          fontSize: 12,
                          fontWeight: isActive ? 800 : 600,
                          border: isActive
                            ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: isActive
                            ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                            : 'var(--surface-2, #181d26)',
                          color: isActive ? 'var(--accent-contrast, #06281c)' : 'var(--text, #f8fafc)',
                        }}
                      >
                        {TAB_LABELS[t] || t}
                        {t === 'cart' && cartCount > 0 && (
                          <span
                            style={{
                              marginLeft: 6,
                              background: isActive ? 'rgba(0,0,0,0.12)' : 'var(--accent-soft, rgba(0,230,138,0.14))',
                              borderRadius: 999,
                              padding: '2px 7px',
                              fontSize: 10,
                              fontWeight: 800,
                              color: isActive ? 'var(--accent-contrast, #06281c)' : 'var(--accent, #00e68a)',
                            }}
                          >
                            {cartCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div style={{ marginTop: 4 }}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'rgba(255,255,255,0.45)',
                  letterSpacing: 0.6,
                  textTransform: 'uppercase',
                  padding: '4px 2px 6px',
                }}
              >
                Ещё
              </div>
              <div className="nutrition-chips" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {EXTRA_SECTION_TABS.map((t) => {
                  const isActive = tab === t;
                  return (
                    <button
                      key={t}
                      onClick={() => {
                        setTab(t);
                        setNutritionSection('all');
                        setNavOpen(false);
                      }}
                      className="nutrition-chip"
                      data-active={isActive}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: 10,
                        cursor: 'pointer',
                        minHeight: 44,
                        textAlign: 'left',
                        fontSize: 12,
                        fontWeight: isActive ? 800 : 600,
                        border: isActive
                          ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                          : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        background: isActive
                          ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                          : 'var(--surface-2, #181d26)',
                        color: isActive ? 'var(--accent-contrast, #06281c)' : 'var(--text, #f8fafc)',
                      }}
                    >
                      {TAB_LABELS[t] || t}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      {(isNativeApp() || isDesktopApp()) && scanOpen && (
        <BarcodeScanner
          onProductFound={(p, grams) => onScanProduct(p, grams)}
          // «＋ В очередь»: пишем в перекус, но карточку не закрываем — второй
          // товар без повторного входа в сканер.
          onQuickAdd={(p, grams) => onScanProduct(p, grams, { keepOpen: true })}
          quickAddLabel="＋ В дневник"
          onClose={() => setScanOpen(false)}
        />
      )}

      {/* V2 adjustments bar — shows on mealplan tab */}
      {tab === 'mealplan' && v2AdjustmentChips.length > 0 && (
        <div
          style={{
            display: 'flex',
            gap: 4,
            padding: '4px 8px',
            overflowX: 'auto',
            scrollbarWidth: 'none',
            flexShrink: 0,
          }}
        >
          {v2AdjustmentChips.map((a, i) => (
            <span
              key={i}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                fontSize: 10,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                whiteSpace: 'nowrap',
              }}
            >
              {a}
            </span>
          ))}
        </div>
      )}

      <div
        className="nutrition-tabs-body"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 8px var(--tabbar-clear,110px)' }}
      >
        <NutritionPlanScope
          profile={linked.profile}
          course={linked.course}
          labs={linked.labs}
          labAnalysis={linked.labAnalysis}
        >
          <div style={{ animation: 'fadeSlideIn 0.3s ease' }}>{renderContent()}</div>
        </NutritionPlanScope>
      </div>
    </div>
  );
};
