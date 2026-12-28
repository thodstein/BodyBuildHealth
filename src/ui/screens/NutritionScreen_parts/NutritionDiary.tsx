import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { findFood, quantityToGrams } from '../../../engines/nutrition-ocr-parser';
import { findFoodById } from '../../../core/nutrition-database';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { localIsoDate } from '../../../core/local-date';
import { getProfile } from '../../../core/profile-manager';
import { loadCustomTargets } from '../../../engines/meal-custom-food';
import { analyzeDailyMpsDistribution } from './diary/leucine-mps';
import { copyOrShareText, saveTextFileApk, saveCsvApk, printHtmlApk, shareOutcomeLabel } from '../../../core/apk-share';
import {
  readDiaryV2,
  exportDiaryJSON,
  exportDiaryCSV,
  importDiaryJSON,
  importDiaryCSV,
  parseDiaryCSV,
  getStorageInfo,
} from './diary-storage-v2';
import { DIARY_SAVE_FAILED_TOAST } from './diary/diary-save-toast';
import { NutritionDiaryCharts } from './NutritionDiaryCharts';
import { NutritionQualityCard } from '../../components/NutritionQualityCard';
import { ModernHero, modernCardBg } from './nutrition-modern-kit';
import { useDiaryToast } from './diary/hooks/useDiaryToast';
import { useDiaryData } from './diary/hooks/useDiaryData';
import { useDiarySearch } from './diary/hooks/useDiarySearch';
import { useDiaryMealTypes } from './diary/hooks/useDiaryMealTypes';
import { useDiaryQueue } from './diary/hooks/useDiaryQueue';
import { useDiaryDay } from './diary/hooks/useDiaryDay';
import { useDiaryDayOps, type DiaryConfirmRequest } from './diary/hooks/useDiaryDayOps';
import { useDiaryPresets } from './diary/hooks/useDiaryPresets';

// Extracted components
import { DiarySection } from './diary/DiarySection';
import { WeekDaySelector } from './diary/WeekDaySelector';
import { StorageErrorBanner } from './diary/StorageErrorBanner';
import { MacroSummary } from './diary/MacroSummary';
import { fiberTargetG } from '../../../core/fiber-target';
import { MealCard } from './diary/MealCard';
import { AddFoodPanel } from './diary/AddFoodPanel';
import { parseVoiceFoodUtterance } from './diary/voice-food-parser';
import type { VoiceOutcome } from './diary/VoiceFoodPanel';
import { DayMealsList } from './diary/DayMealsList';
import { QualityInsights } from './diary/QualityInsights';
import { WeekView } from './diary/WeekView';
import { FrequentFoodsPanel } from './diary/FrequentFoodsPanel';
import { clampItemGrams } from './diary/portion-limits';
import { stampDiaryItem } from './diary/diary-item-stamp';
import { TrainingTimelineCard } from './diary/TrainingTimelineCard';
import { StimulantCard } from './diary/StimulantCard';
import { MonthHeatCard } from './diary/MonthHeatCard';
import { WeightGoalHint } from './diary/WeightGoalHint';
import { NutrientLimitsCard } from './diary/NutrientLimitsCard';
import { evaluateNutrientLimits, flattenMealItems } from './diary/nutrient-limits';
import { resolveWaterTargetMl } from './water-target';
import { readPlanForDiary } from './IndividualPlan/plan-day-targets';
import { EatingWindowCard } from './diary/EatingWindowCard';
import { getWeightLog } from '../../../engines/profile-store';

export type { FoodItemLike } from './types';

interface NutritionTargets {
  kcal: number;
  protein: number;
  fats: number;
  carbs: number;
}

const MONTHS_RU = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
/** `2026-11-08` → `8 ноя` (без Date: ISO-строка парсится как UTC и может съехать на день). */
function shortRuDate(iso: string): string {
  const [, m, d] = String(iso || '').split('-');
  const day = Number(d);
  const month = MONTHS_RU[Number(m) - 1];
  return day && month ? `${day} ${month}` : iso;
}

export const NutritionDiary: React.FC<{
  foodEntries: { name: string; kcal: number; p: number; f: number; c: number }[];
  targets?: NutritionTargets;
  /**
   * Цель КОНКРЕТНОЙ даты (день плана: тренировка/отдых/рефид → плоская → профиль).
   * Если не передан (тесты/изолированный рендер) — берётся `targets`.
   */
  resolveDayTargets?: (date: string) => {
    targets: NutritionTargets;
    kind?: string;
    label?: string;
    note?: string;
    isRefeed?: boolean;
  } | null;
  weight?: number;
  age?: number;
  sex?: 'male' | 'female';
  /** FIX (аудит NUT-17): цель профиля и уровень активности — для карточки качества. */
  goal?: string;
  activityLevel?: 'low' | 'moderate' | 'high';
  onDiaryChange?: () => void;
}> = ({ foodEntries, targets, resolveDayTargets, weight: w, age: a, sex: s, goal, activityLevel, onDiaryChange }) => {
  const weight = w || 80;
  const age = a || 30;
  const sex = s || 'male';
  // Дневник открывается на «Дне»: пользователь приходит смотреть, что съел,
  // а не сразу в поиск. Добавление — вкладка «Добавить» / «＋» в приёмах.
  // Флаг he:nut-diary-tab='add' (FAB «＋» → приём пищи) открывает сразу «Добавить».
  const [tab, setTab] = useState<'add' | 'day' | 'week'>(() => {
    try {
      if (sessionStorage.getItem('he:nut-diary-tab') === 'add') {
        sessionStorage.removeItem('he:nut-diary-tab');
        return 'add';
      }
    } catch {
      /* ignore */
    }
    return 'day';
  });
  React.useEffect(() => {
    const openAdd = () => {
      try {
        sessionStorage.removeItem('he:nut-diary-tab');
      } catch {
        /* ignore */
      }
      setTab('add');
    };
    window.addEventListener('he-nutrition-diary-tab', openAdd);
    return () => window.removeEventListener('he-nutrition-diary-tab', openAdd);
  }, []);
  const [showOCR, setShowOCR] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [showBarcode, setShowBarcode] = useState(false);

  // Состояние разбито по хукам diary/hooks/* (структурный разрез, поведение 1-в-1)
  const { toast, showToast, safeSet } = useDiaryToast();
  const { diaryData, setDiaryData, refreshKey, bumpRefresh, saveDiary, storageError, setStorageError } = useDiaryData({
    onDiaryChange,
  });
  const { foodSearch, setFoodSearch, debouncedSearch, usdaFoods } = useDiarySearch();
  const { mealType, setMealType, allMealTypes, customMealInput, setCustomMealInput, addCustomMeal } = useDiaryMealTypes(
    { tab, safeSet, showToast },
  );
  const {
    selectedDate,
    setSelectedDate,
    weekDays,
    dayMeals,
    dayTotals,
    dayMicros,
    mealQuality,
    dayQuality,
    favoriteFoods,
    recentFoods,
  } = useDiaryDay({ diaryData, refreshKey });
  const [pendingConfirm, setPendingConfirm] = useState<DiaryConfirmRequest | null>(null);
  const requestConfirm = useCallback((req: DiaryConfirmRequest) => {
    setPendingConfirm(req);
  }, []);
  const isToday = selectedDate === localIsoDate();
  const {
    ocrText,
    setOcrText,
    parsedItems,
    setParsedItems,
    ocrError,
    ocrHint,
    ocrFileLoading,
    ocrProgress,
    showCustomFood,
    setShowCustomFood,
    customFoodName,
    setCustomFoodName,
    customFoodKcal,
    setCustomFoodKcal,
    customFoodP,
    setCustomFoodP,
    customFoodF,
    setCustomFoodF,
    customFoodC,
    setCustomFoodC,
    addFoodFromDB,
    addRecipeToQueue,
    handleDirectAdd,
    handleBarcodeProduct,
    fillQueuedMicros,
    convertVoiceMeals,
    appendParsedItems,
    handleOcrFileUpload,
    handleOCR,
    saveItemsToDiary,
    addCustomFood,
    updateParsedItemQty,
    extractQty,
    addPresetItems,
    labelOpen,
    labelLoading,
    labelProgress,
    labelHint,
    labelError,
    labelDraft,
    labelRawText,
    labelBarcodeLoading,
    openLabelScan,
    openManualDraft,
    closeLabelScan,
    handleLabelCamera,
    handleLabelGallery,
    handleLabelFieldChange,
    handleLabelSaveToBase,
    handleLabelAddToDiary,
    handleLabelBarcodeScan,
  } = useDiaryQueue({
    diaryData,
    selectedDate,
    mealType,
    usdaFoods,
    saveDiary,
    showToast,
    bumpRefresh,
    setShowBarcode,
    requestConfirm,
  });
  const {
    editItem,
    setEditItem,
    editQty,
    setEditQty,
    editTime,
    setEditTime,
    editTargetMeal,
    setEditTargetMeal,
    copySource,
    setCopySource,
    copiedDay,
    clearDayConfirmOpen,
    setClearDayConfirmOpen,
    foodPatterns,
    foodTriggers,
    mealMood,
    deleteItem,
    undoDelete,
    undoDeleteState,
    dismissUndoDelete,
    clearDay,
    confirmClearDay,
    openEdit,
    saveEdit,
    duplicateEditItem,
    copyMeal,
    pasteMeal,
    copyDay,
    pasteDay,
    repeatPreviousDay,
    saveMealMood,
    saveMealNote,
    savePatterns,
    saveTriggers,
    importFromPlan,
    fillDayMicros,
  } = useDiaryDayOps({ diaryData, selectedDate, saveDiary, showToast, safeSet, requestConfirm });
  const {
    dayPresets,
    mealPresets,
    presetDialog,
    setPresetDialog,
    presetName,
    setPresetName,
    dayPresetDialogOpen,
    setDayPresetDialogOpen,
    dayPresetName,
    setDayPresetName,
    savePreset,
    confirmSavePreset,
    saveDayPreset,
    confirmSaveDayPreset,
    loadDayPreset,
    deleteMealPreset,
    deleteDayPreset,
  } = useDiaryPresets({ diaryData, selectedDate, saveDiary, showToast, safeSet, extractQty });

  const [editQtyText, setEditQtyText] = useState('');
  React.useEffect(() => {
    setEditQtyText(editItem ? String(editQty) : '');
  }, [editItem, editQty]);

  // Цель выбранного дня из плана (свой dayTargets у тренировки/отдыха/рефида),
  // иначе — переданные targets (плоская цель/свои цели/профиль).
  const dayTargetResolution = resolveDayTargets?.(selectedDate) ?? null;
  const effectiveTargets: NutritionTargets = dayTargetResolution?.targets ??
    targets ?? { kcal: 2500, protein: 160, fats: 70, carbs: 300 };
  const dayKindLabel = dayTargetResolution?.label;
  const dayRefeedNote = dayTargetResolution?.isRefeed ? dayTargetResolution?.note : undefined;

  // kind: 'goal' — ориентир «добрать» (витамины/минералы/клетчатка),
  // 'limit' — верхний предел «не больше» (натрий): превышение красное, а не зелёное.
  const microLabels: Record<string, { name: string; unit: string; target: number; kind: 'goal' | 'limit' }> = {
    sodium_mg: { name: 'Натрий', unit: 'мг', target: 2300, kind: 'limit' },
    potassium_mg: { name: 'Калий', unit: 'мг', target: 3500, kind: 'goal' },
    magnesium_mg: { name: 'Магний', unit: 'мг', target: 400, kind: 'goal' },
    calcium_mg: { name: 'Кальций', unit: 'мг', target: 1000, kind: 'goal' },
    iron_mg: { name: 'Железо', unit: 'мг', target: sex === 'female' ? 18 : 8, kind: 'goal' },
    zinc_mg: { name: 'Цинк', unit: 'мг', target: sex === 'female' ? 8 : 11, kind: 'goal' },
    vitamin_c_mg: { name: 'Витамин C', unit: 'мг', target: sex === 'female' ? 75 : 90, kind: 'goal' },
    vitamin_d_mcg: { name: 'Витамин D', unit: 'мкг', target: 15, kind: 'goal' },
    vitamin_b12_mcg: { name: 'Витамин B12', unit: 'мкг', target: 2.4, kind: 'goal' },
    // Норма клетчатки — 14 г/1000 ккал дневной цели (AI, PMID 26514720),
    // а не одно число «30 г» для всех целей и калорий.
    fiber_g: { name: 'Клетчатка', unit: 'г', target: fiberTargetG(effectiveTargets.kcal), kind: 'goal' },
  };

  /** Плоский список позиций дня: нужен лимитам и окну питания. */
  const dayItems = useMemo(() => flattenMealItems(dayMeals), [dayMeals]);

  const userProfileData = useMemo(() => {
    try {
      const p: any = getProfile()?.settings?.personal || {};
      return {
        weightKg: w || Number(p.weight) || weight,
        age: a || Number(p.age) || age,
      };
    } catch {
      return { weightKg: weight, age };
    }
  }, [w, a, weight, age]);

  const mpsSummary = useMemo(() => analyzeDailyMpsDistribution(dayMeals, userProfileData), [dayMeals, userProfileData]);

  /** История веса (канон he_weight_log) для подсказки по цели — только чтение, цель не трогаем. */
  const weightEntriesForHint = useMemo(() => {
    try {
      return getWeightLog()
        .filter((e: any) => e && typeof e.weight === 'number' && Number.isFinite(e.weight) && e.date)
        .map((e: any) => ({ date: String(e.date).slice(0, 10), weight: Number(e.weight) }));
    } catch {
      return [];
    }
  }, [refreshKey]);

  const readDateWater = useCallback((isoDate: string): number => {
    try {
      const raw = JSON.parse(localStorage.getItem('he_water_log') || '[]');
      if (!Array.isArray(raw)) return 0;
      const row = raw.find((r: any) => r?.date === isoDate);
      return Math.max(0, Math.round(Number(row?.amountMl) || 0));
    } catch {
      return 0;
    }
  }, []);

  const [dayWaterMl, setDayWaterMl] = useState<number>(() => readDateWater(selectedDate));
  useEffect(() => {
    const sync = () => setDayWaterMl(readDateWater(selectedDate));
    sync();
    window.addEventListener('he-water-updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('he-water-updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, [selectedDate, readDateWater]);

  // Цель воды — из плана (waterCalc) → профиля (lifestyle.dailyWaterLiters) → фолбэк 35 мл/кг.
  const waterProfileSettings = (() => {
    try {
      return getProfile()?.settings;
    } catch {
      return undefined;
    }
  })();
  const waterTargetMl = resolveWaterTargetMl({
    plan: readPlanForDiary(),
    profile: waterProfileSettings,
    customWaterMl: (() => {
      try {
        return Number(loadCustomTargets()?.water) || undefined;
      } catch {
        return undefined;
      }
    })(),
    weightKg: userProfileData.weightKg,
  }).ml;
  const addDayWater = useCallback(
    (deltaMl: number) => {
      const next = Math.max(0, Math.min(10000, dayWaterMl + deltaMl));
      setDayWaterMl(next);
      try {
        const raw = JSON.parse(localStorage.getItem('he_water_log') || '[]');
        const list = Array.isArray(raw) ? raw : [];
        const updated = list.some((r: any) => r?.date === selectedDate)
          ? list.map((r: any) => (r?.date === selectedDate ? { ...r, amountMl: next } : r))
          : [...list, { date: selectedDate, amountMl: next }];
        localStorage.setItem('he_water_log', JSON.stringify(updated));
        window.dispatchEvent(new Event('he-water-updated'));
      } catch {}
    },
    [dayWaterMl, selectedDate],
  );

  const [quickMacroOpen, setQuickMacroOpen] = useState(false);
  const [quickMacroName, setQuickMacroName] = useState('');
  const [quickMacroMeal, setQuickMacroMeal] = useState('');
  const [quickMacroP, setQuickMacroP] = useState('');
  const [quickMacroF, setQuickMacroF] = useState('');
  const [quickMacroC, setQuickMacroC] = useState('');
  const [quickMacroKcal, setQuickMacroKcal] = useState('');

  const parsedQuickP = Math.max(0, Number.parseFloat(quickMacroP.replace(',', '.')) || 0);
  const parsedQuickF = Math.max(0, Number.parseFloat(quickMacroF.replace(',', '.')) || 0);
  const parsedQuickC = Math.max(0, Number.parseFloat(quickMacroC.replace(',', '.')) || 0);
  const autoQuickKcal = Math.round(parsedQuickP * 4 + parsedQuickF * 9 + parsedQuickC * 4);
  const parsedManualKcal = Number.parseFloat(quickMacroKcal.replace(',', '.'));
  const effectiveQuickKcal =
    quickMacroKcal.trim() !== '' && Number.isFinite(parsedManualKcal)
      ? Math.max(0, Math.round(parsedManualKcal))
      : autoQuickKcal;

  const submitQuickMacro = useCallback(() => {
    const p = Math.round(parsedQuickP * 10) / 10;
    const f = Math.round(parsedQuickF * 10) / 10;
    const c = Math.round(parsedQuickC * 10) / 10;
    const kcal = effectiveQuickKcal;
    if (kcal <= 0 && p <= 0 && f <= 0 && c <= 0) {
      showToast('❌ Укажите белки, жиры, углеводы или калории');
      return;
    }
    const targetMeal = (quickMacroMeal || mealType || 'Перекус').trim() || 'Перекус';
    const itemName = quickMacroName.trim() || `Быстрые макросы (${kcal} ккал)`;
    const data = { ...diaryData };
    const day = data[selectedDate]
      ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
      : { meals: {} as Record<string, any[]> };
    day.meals[targetMeal] = [
      ...(day.meals[targetMeal] || []),
      stampDiaryItem(
        {
          name: itemName,
          qty: 100,
          kcal,
          p,
          f,
          c,
          category: 'quick_macros',
        },
        { source: 'manual' },
      ),
    ];
    data[selectedDate] = day;
    if (saveDiary(data) === false) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    bumpRefresh();
    setQuickMacroName('');
    setQuickMacroP('');
    setQuickMacroF('');
    setQuickMacroC('');
    setQuickMacroKcal('');
    setQuickMacroOpen(false);
    showToast(`⚡ Добавлено в «${targetMeal}» (${kcal} ккал)`);
  }, [
    parsedQuickP,
    parsedQuickF,
    parsedQuickC,
    effectiveQuickKcal,
    quickMacroMeal,
    mealType,
    quickMacroName,
    diaryData,
    selectedDate,
    saveDiary,
    bumpRefresh,
    showToast,
  ]);

  const handleAddToMeal = useCallback(
    (meal: string) => {
      setMealType(meal);
      setTab('add');
    },
    [setMealType],
  );

  const [historySearchOpen, setHistorySearchOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const historyHits = useMemo(() => {
    const q = historyQuery.toLowerCase().replace(/ё/g, 'е').trim();
    if (q.length < 2) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const out: Array<{ date: string; meal: string; item: any }> = [];
    const dates = Object.keys(diaryData || {}).sort((a, b) => b.localeCompare(a));
    for (const date of dates) {
      const meals = diaryData[date]?.meals;
      if (!meals || typeof meals !== 'object') continue;
      for (const [meal, items] of Object.entries(meals)) {
        if (!Array.isArray(items)) continue;
        for (const item of items) {
          const name = String(item?.name || '')
            .toLowerCase()
            .replace(/ё/g, 'е');
          if (!name) continue;
          if (tokens.every((t) => name.includes(t))) {
            out.push({ date, meal, item });
            if (out.length >= 20) return out;
          }
        }
      }
    }
    return out;
  }, [diaryData, historyQuery]);

  const logFromHistory = useCallback(
    (hit: { date: string; meal: string; item: any }) => {
      const data = { ...diaryData };
      const day = data[selectedDate]
        ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
        : { meals: {} as Record<string, any[]> };
      const targetMeal = hit.meal || mealType || 'Перекус';
      // Из истории: время — СЕЙЧАС (не время исходной записи), источник оригинала сохраняем.
      const historyClone = JSON.parse(JSON.stringify(hit.item));
      delete historyClone.time;
      day.meals[targetMeal] = [...(day.meals[targetMeal] || []), stampDiaryItem(historyClone)];
      data[selectedDate] = day;
      if (saveDiary(data) === false) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return;
      }
      bumpRefresh();
      showToast(`✅ «${hit.item.name}» → ${targetMeal}`);
    },
    [diaryData, selectedDate, mealType, saveDiary, bumpRefresh, showToast],
  );

  // Состояние поиска/очереди/дня/пресетов — см. diary/hooks/* (разрез без смены поведения)

  // Запись дневника хранит КБЖУ на ВСЮ порцию (не на 100 г), поэтому превью
  // правки считаем от текущего веса записи. Раньше делили на 100 и показывали
  // КБЖУ в разы больше реального — особенно заметно на рецептах (400–800 г).
  const editSavedQty = editItem ? extractQty(editItem.item) : 100;
  const editFactor = editSavedQty > 0 ? editQty / editSavedQty : 1;

  const ocrFileRef = useRef<HTMLInputElement>(null);
  const ocrCameraRef = useRef<HTMLInputElement>(null);
  const addSheetRef = useRef<HTMLDivElement>(null);

  const closeAddSheet = useCallback(() => {
    setTab('day');
    setShowVoice(false);
    // Новый заход в лист — с чистым поиском; набранная очередь (черновик) остаётся.
    setFoodSearch('');
  }, [setFoodSearch]);

  /**
   * Голосовая фраза → позиции очереди + автопереключение приёма пищи.
   * Разбор чистый (voice-food-parser), конвертация — тем же путём, что OCR:
   * позиции попадают в общую очередь, где их можно поправить и сохранить.
   */
  const handleVoiceUtterance = useCallback(
    (raw: string): VoiceOutcome => {
      const parsed = parseVoiceFoodUtterance(raw);
      if (parsed.mealType) setMealType(parsed.mealType);
      const converted = parsed.items.length
        ? convertVoiceMeals([{ mealType: parsed.mealType || mealType || 'Приём пищи', items: parsed.items }])
        : [];
      if (converted.length) appendParsedItems(converted);
      return {
        raw: parsed.raw,
        normalized: parsed.normalized,
        mealType: parsed.mealType,
        items: converted.map((it) => {
          const grams = Number(it.qty) || 100;
          return {
            name: it.name,
            grams,
            kcal: Math.round(((Number(it.kcal) || 0) * grams) / 100),
          };
        }),
        unresolved: parsed.unresolved,
      };
    },
    [setMealType, convertVoiceMeals, appendParsedItems, mealType],
  );

  /** Дневник → «Еда голосом»: один тап открывает лист и сразу слушает. */
  const openVoiceFromDay = useCallback(() => {
    setFoodSearch('');
    setShowOCR(false);
    setShowVoice(true);
    setTab('add');
  }, [setFoodSearch]);

  useEffect(() => {
    if (tab !== 'add' && showVoice) setShowVoice(false);
  }, [tab, showVoice]);

  // Панель камеры этикетки рендерится внутри листа «Добавить». Открыть её
  // можно и снаружи (виджет «Фото» → событие из NutritionScreen), поэтому
  // при её открытии принудительно переключаемся на «Добавить» — иначе панель
  // отрендерится в невидимой ветке.
  React.useEffect(() => {
    if (labelOpen && tab !== 'add') setTab('add');
  }, [labelOpen, tab]);

  const [clearDiaryConfirmOpen, setClearDiaryConfirmOpen] = useState(false);

  // Системная «назад» на Android: сначала закрываем вложенные слои листа
  // (штрихкод → упаковка → текст), и только потом сам лист. Без этого
  // «назад» из добавления еды выбрасывала на главную вкладку.
  useAndroidBackHandler(
    tab === 'add' ||
      showVoice ||
      !!editItem ||
      quickMacroOpen ||
      historySearchOpen ||
      !!presetDialog ||
      dayPresetDialogOpen ||
      clearDayConfirmOpen ||
      clearDiaryConfirmOpen ||
      !!pendingConfirm,
    () => {
      if (pendingConfirm) {
        setPendingConfirm(null);
        return;
      }
      if (clearDiaryConfirmOpen) {
        setClearDiaryConfirmOpen(false);
        return;
      }
      if (clearDayConfirmOpen) {
        setClearDayConfirmOpen(false);
        return;
      }
      if (dayPresetDialogOpen) {
        setDayPresetDialogOpen(false);
        return;
      }
      if (presetDialog) {
        setPresetDialog(null);
        return;
      }
      if (editItem) {
        setEditItem(null);
        return;
      }
      if (historySearchOpen) {
        setHistorySearchOpen(false);
        return;
      }
      if (quickMacroOpen) {
        setQuickMacroOpen(false);
        return;
      }
      if (showBarcode) {
        setShowBarcode(false);
        return;
      }
      if (labelOpen) {
        closeLabelScan();
        return;
      }
      if (showVoice) {
        setShowVoice(false);
        return;
      }
      if (showOCR) {
        setShowOCR(false);
        return;
      }
      closeAddSheet();
    },
  );

  // Web/десктоп: Esc закрывает лист так же, как ✕.
  React.useEffect(() => {
    if (tab !== 'add') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showBarcode) {
        setShowBarcode(false);
        return;
      }
      if (labelOpen) {
        closeLabelScan();
        return;
      }
      if (showVoice) {
        setShowVoice(false);
        return;
      }
      if (showOCR) {
        setShowOCR(false);
        return;
      }
      closeAddSheet();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, showBarcode, labelOpen, showVoice, showOCR, closeLabelScan, closeAddSheet]);

  // Пока лист открыт, фоновая страница не должна «резиниться» под ним.
  React.useEffect(() => {
    if (tab !== 'add') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [tab]);

  // После сохранения очереди уводим на «День» и показываем сами приёмы пищи,
  // а не только карточку КБЖУ: иначе кажется, что еда «где-то там».
  const scrollToMealsAfterSave = React.useRef(false);
  React.useEffect(() => {
    if (tab !== 'day' || !scrollToMealsAfterSave.current) return;
    scrollToMealsAfterSave.current = false;
    const timer = window.setTimeout(() => {
      const el = document.querySelector('.nd-sec-meals');
      if (el && typeof el.scrollIntoView === 'function') {
        try {
          el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        } catch {
          /* noop */
        }
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [tab]);

  // Фокус в лист: скринридер объявляет диалог, клавиатура не выскакивает.
  React.useEffect(() => {
    if (tab !== 'add') return;
    const el = addSheetRef.current;
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch {
      try {
        el.focus();
      } catch {
        /* ignore */
      }
    }
  }, [tab]);

  // (хуки данных/поиска/типов приёмов/недели — см. выше)

  // (итоги/микро дня — useDiaryDay; microLabels определён выше в композиции)

  // (качество/избранное/недавнее — useDiaryDay)

  // (очередь/OCR/поиск еды — useDiaryQueue)

  // (операции дня/правка/копирование/настроение — useDiaryDayOps)
  const confirmClearDiary = useCallback(() => {
    // FIX button-audit: очистка писала в localStorage напрямую и закрывала диалог
    // даже при quota-ошибке — «Дневник очищен» звучал при живых данных. Теперь
    // идём через saveDiary: на false данные остаются, показываем честную ошибку.
    if (!saveDiary({})) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    setClearDiaryConfirmOpen(false);
    showToast('🗑 Дневник очищен');
  }, [showToast, saveDiary]);

  // FIX button-audit: быстрые чипы («частые» и «недавние») пушили еду прямо в
  // массив из diaryData (мутация состояния до записи) и тостили «добавлено»
  // даже когда saveDiary падал по quota. Теперь день/приём копируются, успех
  // показывается только после true, а на провале панель остаётся открытой.
  const addFoodToDay = useCallback(
    (food: any, meal: string): boolean => {
      const data = { ...diaryData };
      const day = data[selectedDate]
        ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
        : { meals: {} as Record<string, any[]> };
      const target = meal || 'Перекус';
      day.meals[target] = [...(day.meals[target] || []), stampDiaryItem({ ...food })];
      data[selectedDate] = day;
      if (!saveDiary(data)) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return false;
      }
      return true;
    },
    [diaryData, selectedDate, saveDiary, showToast],
  );

  // (своя еда/пресеты очереди — useDiaryQueue)

  // (пресеты приёмов/дней — useDiaryPresets; clearDiaryConfirmOpen — шелл ниже)

  // FIX button-audit: window.open(...).print() в Capacitor WebView не работает
  // (попапы заблокированы) — печать идёт через apk-share: native → .html в
  // Documents + Share-диалог (системная печать), web → прежнее окно печати.
  const printDay = useCallback(async () => {
    const day = diaryData[selectedDate];
    if (!day?.meals) {
      showToast('❌ День пуст — нечего печатать');
      return;
    }
    const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    // qty в новых записях — число граммов, в старых — строка «250 г».
    const qtyLabel = (q: any) => (typeof q === 'number' ? `${Math.round(q)} г` : String(q || ''));
    const rows = Object.entries(day.meals)
      .flatMap(([meal, items]: any) =>
        (items as any[]).map(
          (it: any) =>
            `<tr><td>${esc(meal)}</td><td>${esc(it.name)}</td><td>${esc(qtyLabel(it.qty))}</td><td>${it.kcal || 0}</td><td>${it.p || 0}</td><td>${it.f || 0}</td><td>${it.c || 0}</td></tr>`,
        ),
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Дневник ${selectedDate}</title><style>body{font-family:system-ui;padding:20px;color:#111}h2{margin:0 0 10px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:6px;font-size:12px;text-align:left}th{background:#f5f5f5}tfoot td{font-weight:700;background:#f9f9f9}</style></head><body><h2>🍽 Дневник ${selectedDate} — ${Math.round(dayTotals.kcal)} ккал (Б${Math.round(dayTotals.p)} Ж${Math.round(dayTotals.f)} У${Math.round(dayTotals.c)})</h2><table><tr><th>Приём</th><th>Продукт</th><th>Кол-во</th><th>Ккал</th><th>Б</th><th>Ж</th><th>У</th></tr>${rows}<tr><td colspan="3"><b>Итого</b></td><td><b>${Math.round(dayTotals.kcal)}</b></td><td><b>${Math.round(dayTotals.p)}</b></td><td><b>${Math.round(dayTotals.f)}</b></td><td><b>${Math.round(dayTotals.c)}</b></td></tr></table><p style="font-size:10px;color:#666;margin-top:10px">Печать из BodyBuildHealth • ${new Date().toLocaleDateString('ru-RU')}</p></body></html>`;
    if (typeof printHtmlApk === 'function') {
      const outcome = await printHtmlApk(html, `diary_${selectedDate}.html`);
      // FIX button-audit: успех — только когда слой выдачи реально отдал файл/окно.
      if (outcome === 'failed') {
        showToast('❌ Не удалось напечатать день');
        return;
      }
      // native: .html сохранён в Documents + Share (системная печать); web: окно печати открыто.
      showToast(outcome === 'saved' ? '🖨 Отчёт готов к печати' : shareOutcomeLabel(outcome));
      return;
    }
    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) {
      showToast('❌ Не удалось напечатать день');
      return;
    }
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => {
      try {
        w.print();
      } catch {}
    }, 300);
  }, [diaryData, selectedDate, dayTotals, showToast]);

  return (
    <div className="food-diary nd-root" data-tab={tab} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {toast && (
        <div
          className="nut-diary-toast"
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 999,
            padding: '10px 24px',
            borderRadius: 14,
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
            color: '#fff',
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: '-0.1px',
          }}
        >
          {toast}
        </div>
      )}

      {/* Живой баннер ошибок хранилища (PRO-стекло + детали; без recovery-кнопок: экспорта хватает в секции Данные) */}
      <StorageErrorBanner
        error={storageError}
        onDismiss={() => setStorageError(null)}
        // FIX (аудит NUT-28): при квоте баннер предлагал экспорт, но кнопки не было.
        onExport={async () => {
          const json = exportDiaryJSON();
          const outcome = await saveTextFileApk(`diary_${localIsoDate()}.json`, json, 'application/json;charset=utf-8');
          showToast(outcome === 'failed' ? '❌ Не удалось сохранить файл' : shareOutcomeLabel(outcome));
        }}
      />

      {/* FIX (аудит NUT-36): удаление записи можно отменить, пока баннер виден. */}
      {undoDeleteState && (
        <div
          data-undo-delete="1"
          style={{
            position: 'fixed',
            left: '50%',
            transform: 'translateX(-50%)',
            bottom: 74,
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 12,
            background: 'var(--surface-2, #181d26)',
            border: '1px solid rgba(0,230,138,0.25)',
            boxShadow: '0 4px 20px rgba(0,0,0,0.35)',
          }}
        >
          <span style={{ fontSize: 11, color: '#fff', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            Удалено: {undoDeleteState.label}
          </span>
          <button
            onClick={() => undoDelete()}
            style={{
              minHeight: 44,
              padding: '6px 12px',
              borderRadius: 8,
              border: 'none',
              background: '#00e68a',
              color: '#000',
              fontWeight: 700,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            ↩ Вернуть
          </button>
          <button
            onClick={dismissUndoDelete}
            aria-label="Скрыть отмену"
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'transparent',
              color: 'rgba(255,255,255,0.7)',
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>
      )}

      <ModernHero
        icon="📓"
        title="Дневник питания"
        subtitle="Учёт приёмов, КБЖУ, микронутриенты и качество — голосом, с OCR, штрихкодом и аналитикой. Все данные локально."
        count={Object.keys(diaryData).length}
        stats={[
          { k: 'Дней', v: Object.keys(diaryData).length, sub: 'записей', col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
          // «сегодня» — только для сегодняшней даты: на другом дне подпись врала.
          {
            k: 'Ккал',
            v: Math.round(dayTotals.kcal),
            sub: isToday ? 'сегодня' : shortRuDate(selectedDate),
            col: '#f59e0b',
            bg: 'rgba(245,158,11,0.08)',
          },
          {
            k: 'Приёмов',
            v: Object.values(dayMeals).filter((list) => Array.isArray(list) && list.length > 0).length,
            sub: isToday ? 'сегодня' : shortRuDate(selectedDate),
            col: '#60a5fa',
            bg: 'rgba(96,165,250,0.08)',
          },
        ]}
      />

      {/* Week day selector */}
      <WeekDaySelector
        weekDays={weekDays}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        diaryData={diaryData}
        targets={effectiveTargets}
      />

      {/* Tab bar — сегменты дневника: липкая лента в APK (§89), в TG — те же инлайны */}
      <div
        className="nd-tabs"
        role="tablist"
        aria-label="Разделы дневника"
        style={{
          display: 'flex',
          gap: 8,
          padding: 8,
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-1, #12161d)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
        }}
      >
        {(
          [
            {
              key: 'add',
              label: 'Добавить',
              icon: '➕',
              badge: parsedItems.length > 0 ? parsedItems.length : null,
              color: '#00e68a',
              desc: 'поиск',
            },
            {
              key: 'day',
              label: 'День',
              icon: '📋',
              badge: Object.values(dayMeals).filter((l) => Array.isArray(l) && l.length > 0).length || null,
              color: '#60a5fa',
              desc: 'приёмы',
            },
            {
              key: 'week',
              label: 'Неделя',
              icon: '📊',
              badge: Object.keys(diaryData).length || null,
              color: '#a78bfa',
              desc: 'итоги',
            },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            aria-label={t.label}
            data-active={tab === t.key}
            className="nd-tab"
            onClick={() => setTab(t.key as any)}
            style={{
              flex: 1,
              padding: '14px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: tab === t.key ? 800 : 600,
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              border:
                tab === t.key ? `1px solid ${t.color}66` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: tab === t.key ? `${t.color}1a` : 'var(--surface-2, #181d26)',
              color: tab === t.key ? t.color : 'var(--text-secondary, rgba(248,250,252,0.82))',
              minHeight: 56,
              transition: 'background 0.15s ease, color 0.15s ease, border-color 0.15s ease',
              boxShadow: 'none',
              transform: 'none',
            }}
          >
            <span style={{ fontSize: 18, filter: tab === t.key ? 'none' : 'grayscale(0.2)', transition: 'all 0.2s' }}>
              {t.icon}
            </span>
            <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: -0.2 }}>{t.label}</span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                color: tab === t.key ? t.color + 'b0' : 'rgba(255,255,255,0.45)',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              {t.desc}
            </span>
            {t.badge ? (
              <span
                style={{
                  position: 'absolute',
                  top: 6,
                  right: 8,
                  fontSize: 9,
                  background: tab === t.key ? t.color : 'rgba(255,255,255,0.08)',
                  color: tab === t.key ? '#000' : t.color,
                  padding: '2px 6px',
                  borderRadius: 999,
                  fontWeight: 800,
                  minWidth: 18,
                  textAlign: 'center',
                  boxShadow: tab === t.key ? `0 2px 6px ${t.color}40` : 'none',
                }}
              >
                {t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* Macro summary — modern card */}
      <div
        className="nd-macros-card"
        style={{ ...modernCardBg, padding: 12, border: '1px solid rgba(0,230,138,0.10)' }}
      >
        <div
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.5)',
            letterSpacing: 0.6,
            textTransform: 'uppercase',
            marginBottom: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(0,230,138,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 10,
            }}
          >
            📊
          </span>{' '}
          КБЖУ за день
          {dayKindLabel && (
            <span
              className="nd-daykind"
              data-day-kind={dayTargetResolution?.kind}
              data-refeed={dayTargetResolution?.isRefeed ? 'true' : undefined}
              title={dayRefeedNote || 'Цель дня взята из плана/профиля на выбранную дату'}
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '3px 7px',
                borderRadius: 999,
                background: dayTargetResolution?.isRefeed ? 'rgba(139,92,246,0.16)' : 'rgba(255,255,255,0.06)',
                color: dayTargetResolution?.isRefeed ? '#c4b5fd' : 'rgba(255,255,255,0.7)',
                border: `1px solid ${dayTargetResolution?.isRefeed ? 'rgba(139,92,246,0.32)' : 'rgba(255,255,255,0.08)'}`,
                whiteSpace: 'nowrap',
              }}
            >
              {dayKindLabel}
            </span>
          )}
          <span
            style={{
              marginLeft: 'auto',
              fontSize: 9,
              padding: '3px 7px',
              borderRadius: 999,
              background: dayTotals.kcal > effectiveTargets.kcal ? 'rgba(239,68,68,0.10)' : 'rgba(0,230,138,0.08)',
              color: dayTotals.kcal > effectiveTargets.kcal ? '#ef4444' : '#00e68a',
              border: `1px solid ${dayTotals.kcal > effectiveTargets.kcal ? 'rgba(239,68,68,0.15)' : 'rgba(0,230,138,0.12)'}`,
            }}
          >
            {Math.round(dayTotals.kcal)}/{effectiveTargets.kcal} ккал
          </span>
        </div>
        <MacroSummary dayTotals={dayTotals} targets={effectiveTargets} fiber={Number(dayMicros.fiber_g) || 0} />
      </div>

      {tab === 'day' && (
        <div className="nd-day-quick-bio" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
          {/* Голосовой ввод — один тап из дневника: лист открывается уже слушающим */}
          <button
            type="button"
            onClick={openVoiceFromDay}
            aria-label="Сказать, что съел голосом"
            className="nd-voice-cta nd-voice-day-cta"
            style={{ width: '100%' }}
          >
            <span className="nd-voice-cta-ico" aria-hidden>
              🎤
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="nd-voice-cta-title">Еда голосом</span>
              <span className="nd-voice-cta-sub">
                Скажите: «курица двести грамм» — разберу в КБЖУ и добавлю в дневник
              </span>
            </span>
            <span className="nd-voice-cta-go" aria-hidden>
              Сказать
            </span>
          </button>

          {/* Быстрый трекер воды за выбранный день */}
          <div
            className="nd-water-card"
            style={{
              padding: '10px 12px',
              borderRadius: 14,
              background: 'rgba(59,130,246,0.06)',
              border: '1px solid rgba(59,130,246,0.16)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#93c5fd' }}>
                💧 Вода ({shortRuDate(selectedDate)})
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                {dayWaterMl} / {waterTargetMl} мл ({Math.round((dayWaterMl / Math.max(1, waterTargetMl)) * 100)}%)
              </span>
            </div>
            <div
              style={{
                height: 4,
                borderRadius: 2,
                background: 'rgba(255,255,255,0.08)',
                overflow: 'hidden',
                marginBottom: 8,
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, Math.round((dayWaterMl / Math.max(1, waterTargetMl)) * 100))}%`,
                  background: '#3b82f6',
                  borderRadius: 2,
                  transition: 'width 0.25s',
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => addDayWater(250)}
                aria-label="Добавить 250 мл воды в дневник"
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(59,130,246,0.28)',
                  background: 'rgba(59,130,246,0.14)',
                  color: '#93c5fd',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                +250 мл
              </button>
              <button
                type="button"
                onClick={() => addDayWater(500)}
                aria-label="Добавить 500 мл воды в дневник"
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(0,230,138,0.28)',
                  background: 'rgba(0,230,138,0.12)',
                  color: '#00e68a',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                +500 мл
              </button>
              {dayWaterMl > 0 && (
                <button
                  type="button"
                  onClick={() => addDayWater(-250)}
                  aria-label="Убавить 250 мл воды в дневник"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'rgba(255,255,255,0.04)',
                    color: 'rgba(255,255,255,0.75)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  −250
                </button>
              )}
            </div>
          </div>

          <StimulantCard selectedDate={selectedDate} />

          {/* Окно питания и оценка голода по временам приёмов (цель — из профиля) */}
          <EatingWindowCard dayMeals={dayMeals} profileSettings={waterProfileSettings} />

          {/* Суточное анаболическое распределение белка (MPS / лейцин) */}
          {mpsSummary.totalMeals > 0 && mpsSummary.totalProteinG > 0 && (
            <div
              className="nd-mps-summary"
              style={{
                padding: '9px 12px',
                borderRadius: 14,
                background: mpsSummary.grade === 'A' ? 'rgba(0,230,138,0.06)' : 'rgba(139,92,246,0.06)',
                border: `1px solid ${mpsSummary.grade === 'A' ? 'rgba(0,230,138,0.18)' : 'rgba(139,92,246,0.18)'}`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{ fontSize: 11, fontWeight: 700, color: mpsSummary.grade === 'A' ? '#00e68a' : '#c4b5fd' }}
                >
                  🧬 Импульсы MPS: {mpsSummary.anabolicMeals}/{mpsSummary.targetAnabolicMeals} приёмов ≥ mTOR
                </span>
                <span style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>
                  Равномерность {mpsSummary.evennessPct}% · Оценка {mpsSummary.grade}
                </span>
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', marginTop: 3, lineHeight: 1.4 }}>
                {mpsSummary.tip}
              </div>
            </div>
          )}

          <TrainingTimelineCard selectedDate={selectedDate} dayMeals={dayMeals} onAddToMeal={handleAddToMeal} />

          {/* Быстрый ввод макросов (Quick-Add КБЖУ без поиска продукта) */}
          <div
            className="nd-quick-macros"
            style={{
              padding: '8px 12px',
              borderRadius: 14,
              background: 'rgba(16,185,129,0.06)',
              border: '1px solid rgba(16,185,129,0.18)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setQuickMacroMeal((prev) => prev || mealType || 'Перекус');
                setQuickMacroOpen((v) => !v);
              }}
              aria-expanded={quickMacroOpen}
              aria-label="Быстрые КБЖУ"
              style={{
                width: '100%',
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                background: 'transparent',
                border: 'none',
                padding: 0,
                color: '#00e68a',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span>⚡ Быстрые КБЖУ (без поиска продукта)</span>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>
                {quickMacroOpen ? 'Свернуть ▲' : 'Открыть ▼'}
              </span>
            </button>
            {quickMacroOpen && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div
                  role="radiogroup"
                  aria-label="Приём пищи для быстрых КБЖУ"
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                >
                  {allMealTypes.slice(0, 6).map((m) => {
                    const active = (quickMacroMeal || mealType || 'Перекус') === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setQuickMacroMeal(m)}
                        style={{
                          padding: '6px 10px',
                          minHeight: 44,
                          borderRadius: 10,
                          border: active
                            ? '1px solid rgba(0,230,138,0.45)'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: active ? 'rgba(0,230,138,0.16)' : 'var(--surface-2, #181d26)',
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
                <input
                  type="text"
                  value={quickMacroName}
                  onChange={(e) => setQuickMacroName(e.target.value)}
                  placeholder="Название (необязательно)"
                  aria-label="Название для быстрых КБЖУ"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'var(--surface-1, #12161d)',
                    color: '#fff',
                    fontSize: 12,
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={quickMacroP}
                    onChange={(e) => setQuickMacroP(e.target.value)}
                    placeholder="Б (г)"
                    aria-label="Белки (г)"
                    style={{
                      width: '100%',
                      minHeight: 44,
                      padding: '8px 6px',
                      borderRadius: 10,
                      border: '1px solid rgba(96,165,250,0.28)',
                      background: 'var(--surface-1, #12161d)',
                      color: '#60a5fa',
                      fontSize: 12,
                      fontWeight: 700,
                      textAlign: 'center',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={quickMacroF}
                    onChange={(e) => setQuickMacroF(e.target.value)}
                    placeholder="Ж (г)"
                    aria-label="Жиры (г)"
                    style={{
                      width: '100%',
                      minHeight: 44,
                      padding: '8px 6px',
                      borderRadius: 10,
                      border: '1px solid rgba(251,191,36,0.28)',
                      background: 'var(--surface-1, #12161d)',
                      color: '#fbbf24',
                      fontSize: 12,
                      fontWeight: 700,
                      textAlign: 'center',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={quickMacroC}
                    onChange={(e) => setQuickMacroC(e.target.value)}
                    placeholder="У (г)"
                    aria-label="Углеводы (г)"
                    style={{
                      width: '100%',
                      minHeight: 44,
                      padding: '8px 6px',
                      borderRadius: 10,
                      border: '1px solid rgba(251,146,60,0.28)',
                      background: 'var(--surface-1, #12161d)',
                      color: '#fb923c',
                      fontSize: 12,
                      fontWeight: 700,
                      textAlign: 'center',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={quickMacroKcal}
                    onChange={(e) => setQuickMacroKcal(e.target.value)}
                    placeholder={`Ккал (${autoQuickKcal})`}
                    aria-label="Калории (ккал)"
                    style={{
                      width: '100%',
                      minHeight: 44,
                      padding: '8px 6px',
                      borderRadius: 10,
                      border: '1px solid rgba(0,230,138,0.28)',
                      background: 'var(--surface-1, #12161d)',
                      color: '#00e68a',
                      fontSize: 12,
                      fontWeight: 700,
                      textAlign: 'center',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={submitQuickMacro}
                  aria-label="Записать быстрые КБЖУ"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    borderRadius: 12,
                    border: 'none',
                    background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                    color: '#000',
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ✓ Записать ({effectiveQuickKcal} ккал)
                </button>
              </div>
            )}
          </div>

          {/* Поиск по всей истории дневника */}
          <div
            className="nd-history-search"
            style={{
              padding: '8px 12px',
              borderRadius: 14,
              background: 'rgba(139,92,246,0.06)',
              border: '1px solid rgba(139,92,246,0.18)',
            }}
          >
            <button
              type="button"
              onClick={() => setHistorySearchOpen((v) => !v)}
              aria-expanded={historySearchOpen}
              aria-label="Поиск по истории дневника"
              style={{
                width: '100%',
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                background: 'transparent',
                border: 'none',
                padding: 0,
                color: '#c4b5fd',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span>🔍 Поиск по истории дневника</span>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>
                {historySearchOpen ? 'Свернуть ▲' : 'Найти ▼'}
              </span>
            </button>
            {historySearchOpen && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Найти продукт или блюдо в истории…"
                  aria-label="Поиск по истории дневника (строка)"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(139,92,246,0.28)',
                    background: 'var(--surface-1, #12161d)',
                    color: '#fff',
                    fontSize: 12,
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                {historyQuery.trim().length >= 2 && (
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>
                    Найдено записей: <strong style={{ color: '#c4b5fd' }}>{historyHits.length}</strong>
                  </div>
                )}
                {historyHits.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
                    {historyHits.map((hit, idx) => (
                      <div
                        key={`${hit.date}-${hit.meal}-${idx}`}
                        className="nd-history-hit"
                        style={{
                          padding: '8px 10px',
                          borderRadius: 10,
                          background: 'rgba(24,24,27,0.9)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', overflowWrap: 'anywhere' }}>
                            {hit.item.name}
                          </div>
                          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                            {shortRuDate(hit.date)} · {hit.meal} ·{' '}
                            {typeof hit.item.qty === 'number' ? `${Math.round(hit.item.qty)}г` : hit.item.qty || '100г'}{' '}
                            ·{' '}
                            <span style={{ color: '#00e68a', fontWeight: 700 }}>
                              {Math.round(hit.item.kcal || 0)} ккал
                            </span>{' '}
                            (Б {hit.item.p || 0} / Ж {hit.item.f || 0} / У {hit.item.c || 0})
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDate(hit.date);
                              setHistorySearchOpen(false);
                            }}
                            aria-label={`Открыть день ${hit.date}`}
                            style={{
                              minHeight: 44,
                              padding: '6px 8px',
                              borderRadius: 8,
                              border: '1px solid rgba(139,92,246,0.28)',
                              background: 'rgba(139,92,246,0.12)',
                              color: '#c4b5fd',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            📅 Открыть
                          </button>
                          <button
                            type="button"
                            onClick={() => logFromHistory(hit)}
                            aria-label={`Добавить ${hit.item.name} на выбранный день`}
                            style={{
                              minHeight: 44,
                              padding: '6px 8px',
                              borderRadius: 8,
                              border: '1px solid rgba(0,230,138,0.28)',
                              background: 'rgba(0,230,138,0.12)',
                              color: '#00e68a',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            ＋ На день
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Перехода «＋ Добавить еду» в середине экрана больше нет: он дублировал
          вкладку «Добавить» в nd-tabs и на телефоне занимал центр экрана.
          Добавление открывается вкладкой «＋ Добавить» и кнопками внутри дня. */}

      {/* Tab content */}
      {tab === 'add' && (
        <div
          className="nd-addsheet"
          role="dialog"
          aria-modal="true"
          aria-label="Добавление еды"
          aria-labelledby="nd-addsheet-title"
          ref={addSheetRef}
          tabIndex={-1}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            display: 'flex',
            flexDirection: 'column',
            outline: 'none',
            background: 'var(--surface-canvas, #090b0f)',
          }}
        >
          <div
            className="nd-addsheet-head"
            style={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 12px',
              background: '#141417',
              borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <button
              onClick={closeAddSheet}
              aria-label="Закрыть добавление"
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                cursor: 'pointer',
                flexShrink: 0,
                fontSize: 18,
                border: '1px solid rgba(255,255,255,0.10)',
                background: 'var(--surface-2, #181d26)',
                color: '#fff',
              }}
            >
              ✕
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div id="nd-addsheet-title" style={{ fontSize: 14, fontWeight: 800, color: '#fff', letterSpacing: -0.2 }}>
                Добавление еды
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.55)',
                  whiteSpace: 'normal',
                  overflowWrap: 'anywhere',
                  lineHeight: 1.25,
                }}
              >
                {mealType || 'приём не выбран'} · {shortRuDate(selectedDate)}
              </div>
            </div>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '4px 9px',
                borderRadius: 999,
                flexShrink: 0,
                background: parsedItems.length > 0 ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.05)',
                color: parsedItems.length > 0 ? '#00e68a' : 'rgba(255,255,255,0.6)',
                border: `1px solid ${parsedItems.length > 0 ? 'rgba(0,230,138,0.25)' : 'rgba(255,255,255,0.08)'}`,
              }}
            >
              {parsedItems.length > 0 ? `${parsedItems.length} в очереди` : showVoice ? '🎤 голос' : 'поиск'}
            </span>
          </div>
          <DiarySection
            id="add"
            icon="🔍"
            title="Добавление"
            sub="голос · поиск · штрихкод · фото · очередь"
            color="#00e68a"
            count={parsedItems.length > 0 ? `${parsedItems.length} в очереди` : null}
            fill
          >
            <AddFoodPanel
              foodSearch={foodSearch}
              onFoodSearchChange={setFoodSearch}
              debouncedSearch={debouncedSearch}
              usdaFoods={usdaFoods}
              mealType={mealType}
              onMealTypeChange={setMealType}
              allMealTypes={allMealTypes}
              onAddFoodFromDB={addFoodFromDB}
              onAddRecipe={addRecipeToQueue}
              onDirectAdd={handleDirectAdd}
              onFavoritesChanged={bumpRefresh}
              customMealInput={customMealInput}
              onCustomMealInputChange={setCustomMealInput}
              onAddCustomMeal={addCustomMeal}
              onShowBarcode={() => {
                setShowVoice(false);
                setShowBarcode(true);
              }}
              onCloseBarcode={() => setShowBarcode(false)}
              showBarcode={showBarcode}
              onBarcodeProduct={handleBarcodeProduct}
              labelOpen={labelOpen}
              labelLoading={labelLoading}
              labelProgress={labelProgress}
              labelHint={labelHint}
              labelError={labelError}
              labelDraft={labelDraft}
              labelRawText={labelRawText}
              labelBarcodeLoading={labelBarcodeLoading}
              onOpenLabelScan={() => {
                setShowVoice(false);
                openLabelScan();
              }}
              onCloseLabelScan={closeLabelScan}
              onLabelCamera={handleLabelCamera}
              onLabelGallery={handleLabelGallery}
              onLabelFieldChange={handleLabelFieldChange}
              onLabelSaveToBase={handleLabelSaveToBase}
              onLabelAddToDiary={handleLabelAddToDiary}
              onLabelBarcodeScan={handleLabelBarcodeScan}
              onOcrFile={(file) => {
                setShowVoice(false);
                handleOcrFileUpload(file);
              }}
              ocrFileLoading={ocrFileLoading}
              ocrProgress={ocrProgress}
              onShowOCR={() => {
                setShowVoice(false);
                setShowOCR(!showOCR);
              }}
              showOCR={showOCR}
              voiceOpen={showVoice}
              onToggleVoice={() => {
                if (showVoice) {
                  setShowVoice(false);
                } else {
                  setShowOCR(false);
                  setShowVoice(true);
                }
              }}
              onCloseVoice={() => setShowVoice(false)}
              onVoiceUtterance={handleVoiceUtterance}
              ocrText={ocrText}
              onOcrTextChange={setOcrText}
              onOcrSubmit={handleOCR}
              ocrError={ocrError}
              ocrHint={ocrHint}
              onOcrClose={() => {
                setShowOCR(false);
                setOcrText('');
              }}
              parsedItems={parsedItems}
              onRemoveParsedItem={(i) => setParsedItems((prev) => prev.filter((_, j) => j !== i))}
              onUpdateParsedItemQty={updateParsedItemQty}
              onFillMicros={fillQueuedMicros}
              onSaveItems={() => {
                if (parsedItems.length === 0) return;
                // FIX button-audit: лист закрывался и уводил на «День» даже когда
                // запись падала (quota) — очередь с экрана исчезала, а еды в дне
                // не было. saveItemsToDiary возвращает boolean и сам показывает
                // текст ошибки; при false оставляем лист и очередь как есть.
                if (!saveItemsToDiary(parsedItems)) return;
                // Распознанное должно быть ВИДНО: уводим на «День», иначе кажется,
                // что кнопка ничего не добавила (очередь просто исчезла).
                setShowOCR(false);
                setShowVoice(false);
                scrollToMealsAfterSave.current = true;
                closeAddSheet();
              }}
              onEditParsedItem={(idx, updated) =>
                setParsedItems((prev) => prev.map((item, i) => (i === idx ? { ...item, ...updated } : item)))
              }
              onFixAllLowConfidence={() =>
                setParsedItems((prev) =>
                  prev.map((item) => {
                    if (typeof item.confidence === 'number' && item.confidence < 0.5) {
                      const food = findFood(item.name);
                      if (food) {
                        const qty = Math.max(1, item.qtyGrams || quantityToGrams(String(item.qty ?? '100 г'), food));
                        const mult = qty / 100;
                        return {
                          ...item,
                          name: food.name,
                          qty,
                          qtyGrams: qty,
                          kcal: Math.round(food.kcal * mult),
                          p: Math.round(food.protein * mult * 10) / 10,
                          f: Math.round(food.fat * mult * 10) / 10,
                          c: Math.round(food.carbs * mult * 10) / 10,
                          foodId: food.id,
                          category: food.category,
                          confidence: 0.9,
                        };
                      }
                    }
                    return item;
                  }),
                )
              }
              favoriteFoods={favoriteFoods}
              mealPresets={mealPresets}
              onAddPreset={addPresetItems}
              onDeleteMealPreset={deleteMealPreset}
              onOpenLabelManual={openManualDraft}
              onToast={showToast}
              showCustomFood={showCustomFood}
              onToggleCustomFood={() => setShowCustomFood(!showCustomFood)}
              customFoodName={customFoodName}
              onCustomFoodNameChange={setCustomFoodName}
              customFoodKcal={customFoodKcal}
              customFoodP={customFoodP}
              customFoodF={customFoodF}
              customFoodC={customFoodC}
              onCustomFoodFieldChange={(f, v) => {
                if (f === 'customFoodKcal') setCustomFoodKcal(v);
                else if (f === 'customFoodP') setCustomFoodP(v);
                else if (f === 'customFoodF') setCustomFoodF(v);
                else if (f === 'customFoodC') setCustomFoodC(v);
              }}
              onAddCustomFood={addCustomFood}
              ocrFileRef={ocrFileRef}
              ocrCameraRef={ocrCameraRef}
              onClearQueue={() => setParsedItems([])}
              below={
                <>
                  {/* FatSecret-уровень: частые продукты 1-клик */}
                  <FrequentFoodsPanel
                    diary={diaryData}
                    defaultMealType={mealType || 'Перекус'}
                    mealTypes={allMealTypes}
                    onAddFood={(food, mealType) => {
                      // FIX button-audit: «добавлено» — только после подтверждённой
                      // записи; на провале панель не закрываем и не врём тостом.
                      if (!addFoodToDay(food, mealType)) return;
                      showToast(`⚡ ${food.name} → ${mealType}`);
                    }}
                  />
                  {recentFoods.length > 0 && (
                    <div
                      className="nd-recent"
                      style={{
                        padding: 12,
                        borderRadius: 16,
                        background: 'rgba(59,130,246,0.08)',
                        border: '1px solid rgba(59,130,246,0.12)',
                        marginTop: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 8,
                            background: 'var(--info, #1e90ff)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                          }}
                        >
                          🕒
                        </span>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>Недавние</div>
                        <span
                          style={{
                            fontSize: 9,
                            background: 'rgba(59,130,246,0.12)',
                            color: '#60a5fa',
                            padding: '2px 7px',
                            borderRadius: 999,
                            border: '1px solid rgba(59,130,246,0.18)',
                            fontWeight: 700,
                          }}
                        >
                          1-клик
                        </span>
                        <span style={{ marginLeft: 'auto', fontSize: 9, color: 'rgba(255,255,255,0.4)' }}>
                          {recentFoods.length} блюд
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {recentFoods.slice(0, 8).map((f) => (
                          <button
                            key={f.name}
                            onClick={() => {
                              const mt = mealType || 'Перекус';
                              // FIX button-audit: успешный тост — только после true от
                              // saveDiary; при quota-ошибке чин остаётся на месте.
                              if (!addFoodToDay(f, mt)) return;
                              showToast(`🕒 ${f.name} → ${mt}`);
                            }}
                            className="nd-recent-chip"
                            style={{
                              padding: '10px 14px',
                              borderRadius: 999,
                              fontSize: 12,
                              cursor: 'pointer',
                              minHeight: 44,
                              background: 'rgba(59,130,246,0.08)',
                              border: '1px solid rgba(59,130,246,0.14)',
                              color: '#60a5fa',
                              maxWidth: '100%',
                              whiteSpace: 'normal',
                              overflowWrap: 'anywhere',
                              textAlign: 'left',
                              fontWeight: 600,
                              transition: 'all 0.15s',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(59,130,246,0.14)')}
                            onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(59,130,246,0.08)')}
                          >
                            {f.name} <span style={{ opacity: 0.7, fontWeight: 400 }}>· {Math.round(f.kcal)}ккал</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              }
            />
          </DiarySection>
        </div>
      )}

      {tab === 'day' && (
        <>
          {/* Лимиты «не больше» видны сразу, без раскрытия свёрнутой секции микро:
              превышение сахара/натрия/насыщенных жиров — предупреждение, а не «зелёная цель». */}
          {dayItems.length > 0 && <NutrientLimitsCard items={dayItems} kcalTarget={effectiveTargets.kcal} />}

          {/* Полезность — внутри секции «Качество дня» ниже */}

          {Object.entries(dayMicros).some(([k]) => microLabels[k] && microLabels[k].kind !== 'limit') && (
            <DiarySection
              id="micros"
              icon="🧪"
              title="Микронутриенты"
              sub="витамины · минералы · клетчатка"
              color="#22c55e"
              collapsible
              defaultOpen={false}
            >
              <div
                className="nd-micros"
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(34,197,94,0.06)',
                  border: '1px solid rgba(34,197,94,0.15)',
                  marginBottom: 6,
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#86efac' }}>🧪 Микронутриенты за день</div>
                  <button
                    onClick={async () => {
                      const limitTxt = evaluateNutrientLimits(dayItems, { kcalTarget: effectiveTargets.kcal })
                        .map((r) =>
                          r.value === null
                            ? `${r.label}: нет данных (лимит ${r.limit} ${r.unit})`
                            : `${r.label}: ${r.value} ${r.unit} из ${r.limit} ${r.unit} (${r.pct}% лимита${r.status === 'over' ? ' — превышение' : ''})`,
                        )
                        .join('\n');
                      const goalTxt = Object.entries(dayMicros)
                        .filter(([k]) => microLabels[k] && microLabels[k].kind !== 'limit')
                        .map(([k, v]) => {
                          const info = microLabels[k];
                          return `${info.name}: ${Math.round(v * 10) / 10} ${info.unit} (${Math.round((v / info.target) * 100)}%)`;
                        })
                        .join('\n');
                      const txt = [limitTxt, goalTxt].filter(Boolean).join('\n');
                      // FIX button-audit: WebView без navigator.clipboard больше не врёт об успехе —
                      // copyOrShareText пробует clipboard, затем textarea+execCommand, в APK — Share.
                      const outcome = await copyOrShareText(`Микро ${selectedDate}\n${txt}`, 'Микронутриенты');
                      if (outcome === 'copied') showToast('📋 Микро скопированы');
                      else if (outcome === 'shared') showToast('📋 Микро отправлены через «Поделиться»');
                      else showToast('❌ Не удалось скопировать');
                    }}
                    aria-label="Копировать микронутриенты"
                    style={{
                      padding: '4px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: 'rgba(255,255,255,0.04)',
                      color: 'rgba(255,255,255,0.7)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      minHeight: 44,
                      minWidth: 44,
                    }}
                  >
                    📋
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                  {Object.entries(dayMicros)
                    .filter(([key]) => microLabels[key] && microLabels[key].kind !== 'limit')
                    .map(([key, value]) => {
                      const info = microLabels[key];
                      const pct = Math.round((value / info.target) * 100);
                      return (
                        <div
                          key={key}
                          style={{ padding: '4px 6px', borderRadius: 7, background: 'rgba(255,255,255,0.04)' }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
                            <span style={{ color: 'rgba(255,255,255,0.75)' }}>{info.name}</span>
                            <span style={{ color: pct >= 80 ? '#22c55e' : '#f59e0b', fontWeight: 700 }}>
                              {Math.round(value * 10) / 10} {info.unit}
                            </span>
                          </div>
                          <div
                            style={{ marginTop: 3, height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.08)' }}
                          >
                            <div
                              style={{
                                height: '100%',
                                width: `${Math.min(100, pct)}%`,
                                borderRadius: 2,
                                background: pct >= 80 ? '#22c55e' : '#f59e0b',
                              }}
                            />
                          </div>
                          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.48)', marginTop: 2 }}>
                            {pct}% от ориентира
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </DiarySection>
          )}
          <DiarySection id="actions" icon="⚡" title="Действия дня" sub="копия · шаблоны · печать" color="#00e68a">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                onClick={copyDay}
                className="nd-copyday"
                style={{
                  padding: '12px',
                  borderRadius: 12,
                  border: '1px solid rgba(0,230,138,0.18)',
                  background: 'rgba(0,230,138,0.08)',
                  color: '#00e68a',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 8,
                    background: 'rgba(0,230,138,0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                  }}
                >
                  📋
                </span>{' '}
                Копировать день
              </button>
              {copiedDay ? (
                <button
                  onClick={() => pasteDay(selectedDate)}
                  className="nd-pasteday"
                  style={{
                    padding: '12px',
                    borderRadius: 12,
                    border: '1px solid rgba(139,92,246,0.18)',
                    background: 'rgba(139,92,246,0.08)',
                    color: '#a78bfa',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 8,
                      background: 'rgba(139,92,246,0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                    }}
                  >
                    📥
                  </span>{' '}
                  Вставить {copiedDay.slice(5)}
                </button>
              ) : (
                <button
                  onClick={saveDayPreset}
                  className="nd-daypreset-save"
                  style={{
                    padding: '12px',
                    borderRadius: 12,
                    border: '1px solid rgba(245,158,11,0.18)',
                    background: 'rgba(245,158,11,0.08)',
                    color: '#f59e0b',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 8,
                      background: 'rgba(245,158,11,0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                    }}
                  >
                    💾
                  </span>{' '}
                  Шаблон дня
                </button>
              )}
              <button
                onClick={printDay}
                className="nd-printday"
                style={{
                  padding: '12px',
                  borderRadius: 12,
                  border: '1px solid rgba(59,130,246,0.18)',
                  background: 'rgba(59,130,246,0.08)',
                  color: '#60a5fa',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  gridColumn: copiedDay ? 'span 2' : 'auto',
                }}
              >
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 8,
                    background: 'rgba(59,130,246,0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                  }}
                >
                  🖨
                </span>{' '}
                Печать дня
              </button>
            </div>
            {dayPresets.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                {dayPresets.slice(0, 6).map((p: any, i: number) => (
                  <div key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <button
                      onClick={() => loadDayPreset(p)}
                      className="nd-daypreset"
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        fontSize: 12,
                        cursor: 'pointer',
                        minHeight: 44,
                        background: 'rgba(245,158,11,0.08)',
                        border: '1px solid rgba(245,158,11,0.15)',
                        color: '#f59e0b',
                      }}
                    >
                      📦 {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDayPreset(i)}
                      aria-label={`Удалить пресет дня ${p.name}`}
                      title="Удалить пресет"
                      className="nd-daypreset-del"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        border: '1px solid rgba(239,68,68,0.2)',
                        background: 'rgba(239,68,68,0.08)',
                        color: '#f87171',
                        fontSize: 12,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      🗑
                    </button>
                  </div>
                ))}
              </div>
            )}
          </DiarySection>
          <DiarySection
            id="meals"
            icon="🍽"
            title="Приёмы пищи"
            sub={selectedDate}
            color="#60a5fa"
            count={`${Object.values(dayMeals).flat().length} поз.`}
          >
            <DayMealsList
              dayMeals={dayMeals}
              onEditItem={openEdit}
              onDeleteItem={deleteItem}
              onCopyMeal={copyMeal}
              onSavePreset={savePreset}
              onImportFromPlan={importFromPlan}
              onClearDay={clearDay}
              onFillMicros={fillDayMicros}
              selectedDate={selectedDate}
              copySource={copySource}
              onPasteMeal={pasteMeal}
              onCancelCopy={() => setCopySource(null)}
              onRepeatYesterday={repeatPreviousDay}
              onAddFood={() => setTab('add')}
              onVoiceAdd={openVoiceFromDay}
              onAddToMeal={handleAddToMeal}
              mealNotes={(diaryData[selectedDate] as any)?.mealNotes || {}}
              onSaveMealNote={saveMealNote}
              userWeightKg={userProfileData.weightKg}
              userAge={userProfileData.age}
            />
          </DiarySection>
          <DiarySection
            id="quality"
            icon="⭐"
            title="Качество дня"
            sub="полезность · настроение · паттерны"
            color="#a78bfa"
            collapsible
            defaultOpen={false}
          >
            {dayQuality && dayQuality.scoredCount > 0 && (
              <div
                className="nd-useful"
                style={{
                  padding: '10px 14px',
                  borderRadius: 14,
                  background: 'rgba(139,92,246,0.08)',
                  border: '1px solid rgba(139,92,246,0.15)',
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}
                >
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa' }}>⭐ Полезность продуктов</span>
                  <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>
                    {dayQuality.scoredCount}/{dayQuality.total} оценено · средний {dayQuality.avg}/10
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {dayQuality.perProduct.slice(0, 12).map((p, i) => (
                    <span
                      key={i}
                      title={`${p.name}: ${p.score}/10`}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 600,
                        maxWidth: '100%',
                        background: `${p.color}18`,
                        border: `1px solid ${p.color}30`,
                        color: p.color,
                        whiteSpace: 'normal',
                        overflowWrap: 'anywhere',
                        lineHeight: 1.25,
                      }}
                    >
                      {p.name} {p.score}
                    </span>
                  ))}
                  {dayQuality.perProduct.length > 12 && (
                    <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.5)', padding: '3px 6px' }}>
                      +{dayQuality.perProduct.length - 12} ещё
                    </span>
                  )}
                </div>
              </div>
            )}
            <QualityInsights
              mealQuality={mealQuality}
              selectedDate={selectedDate}
              dayMeals={dayMeals}
              foodPatterns={foodPatterns}
              foodTriggers={foodTriggers}
              onSavePattern={savePatterns}
              onSaveTrigger={saveTriggers}
              mealMood={mealMood}
              onSaveMealMood={saveMealMood}
            />

            <NutritionQualityCard
              meals={Object.entries(dayMeals).map(([mealName, raw]: [string, any]) => {
                const items = Array.isArray(raw) ? raw : [];
                return {
                  foods: items.map((i: any) => {
                    const grams = parseFloat(String(i.qty ?? i.amount ?? 100).replace(',', '.')) || 100;
                    // FIX button-audit: карточка получала fiber: 0 на каждую запись —
                    // «Качество питания» писало «0 г клетчатки» и нулевое качество
                    // углеводов, хотя шкала выше показывала реальные 30 г. Берём
                    // клетчатку порции из micros, иначе — FOOD_DB × граммы/100.
                    const microFiber = Number(i.micros?.fiber_g) || 0;
                    const dbFood = microFiber > 0 ? undefined : findFoodById(i.foodId || i.id);
                    const fiber =
                      microFiber > 0 ? microFiber : Math.round((((dbFood?.fiber || 0) * grams) / 100) * 10) / 10;
                    return {
                      id: i.name || 'unknown',
                      name: i.name || '',
                      grams,
                      protein: i.p || 0,
                      fat: i.f || 0,
                      carbs: i.c || 0,
                      kcal: i.kcal || 0,
                      fiber,
                    };
                  }),
                };
              })}
              weight={weight}
              age={age}
              sex={sex}
              goal={
                goal === 'cutting' || goal === 'cut' || goal === 'fat_loss'
                  ? 'cut'
                  : goal === 'mass' || goal === 'bulk' || goal === 'strength'
                    ? 'bulk'
                    : 'maintain'
              }
              activityLevel={activityLevel || 'moderate'}
            />
          </DiarySection>
          {Object.keys(dayMeals).length > 0 && (
            <DiarySection
              id="charts"
              icon="📈"
              title="Аналитика"
              sub="баланс · динамика · топ продуктов"
              color="#8b5cf6"
              collapsible
              defaultOpen={false}
            >
              <NutritionDiaryCharts
                dayMeals={dayMeals}
                dayTotals={dayTotals}
                targets={effectiveTargets}
                diaryData={diaryData}
                selectedDate={selectedDate}
                refreshKey={refreshKey}
                onPickFood={(name) => {
                  setFoodSearch(name);
                  setTab('add');
                }}
              />
            </DiarySection>
          )}
        </>
      )}

      {tab === 'week' && (
        <DiarySection id="week" icon="📊" title="Неделя" sub="итоги · по дням" color="#a78bfa">
          <WeekView
            diaryData={diaryData}
            targets={effectiveTargets}
            resolveTargets={resolveDayTargets ? (date) => resolveDayTargets(date)?.targets ?? null : undefined}
            selectedDate={selectedDate}
            onSelectDate={(d) => {
              setSelectedDate(d);
              setTab('day');
            }}
            // FIX button-audit: «‹ Пред / След ›» листает неделю, не уводя на «День».
            onShiftWeek={(d0: Date) =>
              setSelectedDate(
                `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`,
              )
            }
          />
          <MonthHeatCard
            diaryData={diaryData}
            targetKcal={effectiveTargets.kcal}
            selectedDate={selectedDate}
            onSelectDate={(d) => {
              setSelectedDate(d);
              setTab('day');
            }}
          />
          <WeightGoalHint
            diaryData={diaryData}
            weightEntries={weightEntriesForHint}
            targetKcal={effectiveTargets.kcal}
            goal={goal}
          />
        </DiarySection>
      )}

      {/* Edit modal */}
      {editItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Изменить количество"
          className="nd-edit"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.7)',
            padding: '12px',
          }}
          onClick={() => setEditItem(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditItem(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="nd-editsheet"
            style={{
              width: '100%',
              maxWidth: 400,
              padding: '16px 20px 28px',
              borderRadius: '20px',
              background: 'var(--surface-1, #12161d)',
              boxShadow: '0 18px 54px rgba(0,0,0,0.5)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div
              style={{
                width: 36,
                height: 4,
                borderRadius: 2,
                background: 'rgba(255,255,255,0.15)',
                margin: '0 auto 16px',
              }}
            />
            <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', marginBottom: 2, letterSpacing: -0.3 }}>
              ✎ {editItem.item.name}
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', marginBottom: 12 }}>Изменить количество</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <button
                onClick={() => setEditQty(clampItemGrams(editQty - 10))}
                aria-label="Уменьшить количество"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 18,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                −
              </button>
              <div style={{ flex: 1, textAlign: 'center' }}>
                <input
                  type="number"
                  inputMode="decimal"
                  value={editQtyText}
                  onChange={(e) => {
                    const txt = e.target.value;
                    setEditQtyText(txt);
                    const raw = parseFloat(txt.replace(',', '.'));
                    if (Number.isFinite(raw) && raw > 0) {
                      setEditQty(clampItemGrams(Math.round(raw)));
                    }
                  }}
                  onBlur={() => {
                    const clamped = clampItemGrams(
                      Math.round(parseFloat(editQtyText.replace(',', '.')) || editQty || 10),
                    );
                    setEditQty(clamped);
                    setEditQtyText(String(clamped));
                  }}
                  aria-label="Количество, грамм"
                  style={{
                    width: 80,
                    padding: '8px',
                    borderRadius: 10,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: '#fff',
                    fontSize: 20,
                    fontWeight: 700,
                    textAlign: 'center',
                    outline: 'none',
                  }}
                />
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>грамм</div>
              </div>
              <button
                onClick={() => setEditQty(clampItemGrams(editQty + 10))}
                aria-label="Увеличить количество"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-2, #181d26)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 18,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                +
              </button>
            </div>
            <div style={{ display: 'flex', gap: 5, justifyContent: 'center', marginBottom: 10 }}>
              {[50, 100, 150, 200, 300].map((v) => (
                <button
                  key={v}
                  onClick={() => setEditQty(v)}
                  aria-label={`${v} грамм`}
                  aria-pressed={editQty === v}
                  className="nd-editqty"
                  style={{
                    padding: '6px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: editQty === v ? 'rgba(0,230,138,0.12)' : 'var(--surface-2, #181d26)',
                    color: editQty === v ? '#00e68a' : 'rgba(255,255,255,0.8)',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: editQty === v ? 600 : 400,
                    minHeight: 44,
                  }}
                >
                  {v}г
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>🕐 Время приёма:</span>
              <input
                type="time"
                value={editTime}
                onChange={(e) => setEditTime(e.target.value)}
                aria-label="Время приёма"
                className="nd-edittime"
                style={{
                  flex: 1,
                  minHeight: 44,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: '#fff',
                  fontSize: 14,
                  outline: 'none',
                }}
              />
              {editTime && (
                <button
                  type="button"
                  onClick={() => setEditTime('')}
                  aria-label="Сбросить время приёма"
                  className="nd-edittime-clear"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-2, #181d26)',
                    color: 'rgba(255,255,255,0.7)',
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  ✕
                </button>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 12, textAlign: 'center' }}>
              →{' '}
              <span style={{ color: '#00e68a', fontWeight: 700 }}>
                {Math.round((editItem.item.kcal || 0) * editFactor)} ккал
              </span>{' '}
              ·<span style={{ color: '#60a5fa' }}> {Math.round((editItem.item.p || 0) * editFactor * 10) / 10}г Б</span>{' '}
              ·<span style={{ color: '#fbbf24' }}> {Math.round((editItem.item.f || 0) * editFactor * 10) / 10}г Ж</span>{' '}
              ·<span style={{ color: '#fb923c' }}> {Math.round((editItem.item.c || 0) * editFactor * 10) / 10}г У</span>
            </div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginBottom: 6 }}>
                Перенести в приём пищи:
              </div>
              <div
                role="radiogroup"
                aria-label="Приём пищи для позиции"
                style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
              >
                {Array.from(new Set([editItem.meal, ...allMealTypes]))
                  .slice(0, 7)
                  .map((m) => {
                    const active = (editTargetMeal || editItem.meal) === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setEditTargetMeal(m)}
                        style={{
                          padding: '6px 10px',
                          minHeight: 44,
                          borderRadius: 10,
                          border: active
                            ? '1px solid rgba(0,230,138,0.45)'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: active ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                          color: active ? '#00e68a' : 'rgba(255,255,255,0.8)',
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
            </div>
            <button
              onClick={saveEdit}
              aria-label="Сохранить изменения"
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: 12,
                border: 'none',
                cursor: 'pointer',
                background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                color: '#000',
                fontWeight: 700,
                fontSize: 13,
                minHeight: 48,
                boxShadow: '0 4px 20px rgba(0,230,138,0.2)',
              }}
            >
              ✓ Сохранить
            </button>
            <button
              type="button"
              onClick={duplicateEditItem}
              aria-label="Дублировать позицию в выбранный приём"
              style={{
                width: '100%',
                marginTop: 8,
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid rgba(139,92,246,0.32)',
                cursor: 'pointer',
                background: 'rgba(139,92,246,0.12)',
                color: '#c4b5fd',
                fontWeight: 700,
                fontSize: 12,
                minHeight: 44,
              }}
            >
              📋 Дублировать в приём
            </button>
          </div>
        </div>
      )}

      {/* Данные: экспорт/импорт/очистка — modern PRO (хуки nd-import/nd-wipeall сохранены для APK-CSS) */}
      <DiarySection id="data" icon="💾" title="Данные" sub="экспорт · импорт · очистка" color="#60a5fa">
        <div className="nd-data-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button
            onClick={async () => {
              const json = exportDiaryJSON();
              // FIX button-audit: <a download> в Capacitor WebView файл никуда не пишет —
              // выгрузка идёт через apk-share (native: Documents+Share, web: тот же download).
              const outcome = await saveTextFileApk(
                `diary_${localIsoDate()}.json`,
                json,
                'application/json;charset=utf-8',
              );
              if (outcome === 'failed') {
                showToast('❌ Не удалось сохранить файл');
                return;
              }
              showToast(shareOutcomeLabel(outcome));
            }}
            className="nd-data-btn"
            style={{
              padding: '12px',
              borderRadius: 14,
              border: '1px solid rgba(0,230,138,0.18)',
              background: 'rgba(0,230,138,0.06)',
              color: '#00e68a',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
              minHeight: 52,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: 8,
                background: 'rgba(0,230,138,0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
              }}
            >
              📥
            </span>{' '}
            Экспорт JSON
          </button>

          <button
            onClick={async () => {
              const csv = exportDiaryCSV();
              // FIX button-audit: тот же дефект WebView, что у JSON, — через apk-share.
              const outcome = await saveCsvApk(`diary_${localIsoDate()}.csv`, csv);
              if (outcome === 'failed') {
                showToast('❌ Не удалось сохранить файл');
                return;
              }
              showToast(shareOutcomeLabel(outcome));
            }}
            className="nd-data-btn"
            style={{
              padding: '12px',
              borderRadius: 14,
              border: '1px solid rgba(59,130,246,0.20)',
              background: 'rgba(59,130,246,0.06)',
              color: '#60a5fa',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
              minHeight: 52,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: 8,
                background: 'rgba(59,130,246,0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
              }}
            >
              📥
            </span>{' '}
            Экспорт CSV
          </button>

          <label
            className="nd-import"
            style={{
              gridColumn: 'span 2',
              padding: '12px',
              borderRadius: 14,
              border: '1px solid rgba(245,158,11,0.20)',
              background: 'rgba(245,158,11,0.06)',
              color: '#fbbf24',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
              minHeight: 52,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: 8,
                background: 'rgba(245,158,11,0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
              }}
            >
              📤
            </span>{' '}
            Импорт JSON
            <input
              type="file"
              accept=".json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const inputEl = e.currentTarget;
                const file = inputEl.files?.[0];
                inputEl.value = '';
                if (file) {
                  const reader = new FileReader();
                  reader.onload = (ev) => {
                    const json = ev.target?.result as string;
                    const applyImport = () => {
                      const result = importDiaryJSON(json);
                      if (result.success) {
                        setDiaryData(readDiaryV2());
                        bumpRefresh();
                        showToast('✅ Импорт дневника завершён');
                      } else {
                        setStorageError('Ошибка импорта: ' + result.error);
                      }
                    };
                    // FIX (аудит NUT-29): повторный импорт молча удваивал дневник.
                    if (Object.keys(diaryData).length > 0) {
                      requestConfirm({
                        title: 'Импорт дневника JSON',
                        body: `В дневнике уже ${Object.keys(diaryData).length} дн. Импорт ДОБАВИТ записи к существующим (возможны дубликаты). Продолжить?`,
                        confirmLabel: 'Импортировать',
                        onConfirm: applyImport,
                      });
                      return;
                    }
                    applyImport();
                  };
                  reader.readAsText(file);
                }
              }}
            />
          </label>

          <label
            className="nd-import-csv"
            style={{
              gridColumn: 'span 2',
              padding: '12px',
              borderRadius: 14,
              border: '1px solid rgba(20,184,166,0.22)',
              background: 'rgba(20,184,166,0.06)',
              color: '#5eead4',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
              minHeight: 52,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: 8,
                background: 'rgba(20,184,166,0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
              }}
            >
              📤
            </span>{' '}
            Импорт CSV
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Импорт дневника CSV"
              style={{ display: 'none' }}
              onChange={(e) => {
                const inputEl = e.currentTarget;
                const file = inputEl.files?.[0];
                inputEl.value = '';
                if (!file) return;
                const reader = new FileReader();
                reader.onload = (ev) => {
                  const csvText = String(ev.target?.result || '');
                  const preview = parseDiaryCSV(csvText);
                  if (preview.error || preview.rows.length === 0) {
                    setStorageError(
                      'Ошибка импорта CSV: ' +
                        (preview.error ||
                          `нет валидных строк${preview.skipped.length ? ` (пропущено ${preview.skipped.length})` : ''}`),
                    );
                    return;
                  }
                  // Предпросмотр перед записью: сколько позиций/дней, сколько строк битые
                  // и какая политика слияния (добавить новые, дубликаты пропустить).
                  requestConfirm({
                    title: 'Импорт дневника CSV',
                    body:
                      `Найдено ${preview.rows.length} поз. за ${preview.days.length} дн.` +
                      (preview.skipped.length > 0 ? ` Пропущено битых строк: ${preview.skipped.length}.` : '') +
                      ' Новые позиции добавляются к существующим приёмам; точные дубликаты ' +
                      '(дата + приём + название + порция + КБЖУ) пропускаются.',
                    confirmLabel: 'Импортировать',
                    onConfirm: () => {
                      const result = importDiaryCSV(csvText);
                      if (result.success) {
                        setDiaryData(readDiaryV2());
                        bumpRefresh();
                        const parts = [`+${result.imported} поз.`];
                        if (result.duplicates > 0) parts.push(`дубликатов пропущено ${result.duplicates}`);
                        if (result.skipped > 0) parts.push(`битых строк ${result.skipped}`);
                        showToast(`✅ Импорт CSV: ${parts.join(', ')}`);
                      } else {
                        setStorageError('Ошибка импорта CSV: ' + (result.error || 'неизвестная ошибка'));
                      }
                    },
                  });
                };
                reader.readAsText(file);
              }}
            />
          </label>
        </div>
        <button
          onClick={() => setClearDiaryConfirmOpen(true)}
          aria-label="Очистить весь дневник"
          className="nd-wipeall"
          style={{
            width: '100%',
            padding: '12px',
            borderRadius: 14,
            border: '1px solid rgba(239,68,68,0.20)',
            background: 'rgba(239,68,68,0.06)',
            color: '#ef4444',
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 700,
            minHeight: 52,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(239,68,68,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
            }}
          >
            🗑
          </span>{' '}
          Очистить всё
        </button>
        <div className="nd-data-meta" style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', textAlign: 'center' }}>
          {Object.keys(diaryData).length} дн. в дневнике · данные только локально
          {process.env.NODE_ENV === 'development' &&
            (() => {
              const info = getStorageInfo();
              return (
                <span>
                  {' '}
                  · {info.daysStored} дн. · {info.estimatedSizeKB.toFixed(1)} KB
                </span>
              );
            })()}
        </div>
      </DiarySection>
      {/* Modern popups */}
      {presetDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Сохранить набор"
          className="nd-pdlg"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetDialog(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="nd-pdlg-sheet"
            style={{
              width: '100%',
              maxWidth: 380,
              padding: 20,
              borderRadius: 20,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(0,230,138,0.2)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6), 0 0 0 1px rgba(0,230,138,0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                }}
              >
                📦
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#00e68a' }}>Сохранить набор</div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                  {presetDialog.items.length} поз. • {presetDialog.meal}
                </div>
              </div>
              <button
                onClick={() => setPresetDialog(null)}
                aria-label="Закрыть"
                className="nd-pdlg-close"
                style={{
                  marginLeft: 'auto',
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.6)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                ✕
              </button>
            </div>
            <input
              autoFocus
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmSavePreset();
                if (e.key === 'Escape') setPresetDialog(null);
              }}
              placeholder="Название набора, например: Завтрак спортсмена"
              aria-label="Название набора"
              className="nd-pdlg-input"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: '#fff',
                fontSize: 16,
                outline: 'none',
                minHeight: 48,
              }}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button
                onClick={() => setPresetDialog(null)}
                className="nd-pdlg-cancel"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.7)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                Отмена
              </button>
              <button
                onClick={confirmSavePreset}
                className="nd-pdlg-save"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: 'none',
                  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                  color: '#000',
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 48,
                  boxShadow: '0 4px 16px rgba(0,230,138,0.25)',
                }}
              >
                💾 Сохранить
              </button>
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 8, textAlign: 'center' }}>
              Сохранит КБЖУ на 100г • при сборке можно менять граммы
            </div>
          </div>
        </div>
      )}
      {dayPresetDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Шаблон дня"
          className="nd-ddlg"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDayPresetDialogOpen(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="nd-ddlg-sheet"
            style={{
              width: '100%',
              maxWidth: 380,
              padding: 20,
              borderRadius: 20,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(245,158,11,0.2)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--warning, #ffa502)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                }}
              >
                💾
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#f59e0b' }}>Шаблон дня</div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                  {selectedDate} • {Object.values(dayMeals).flat().length} поз.
                </div>
              </div>
              <button
                onClick={() => setDayPresetDialogOpen(false)}
                aria-label="Закрыть"
                className="nd-ddlg-close"
                style={{
                  marginLeft: 'auto',
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.6)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                ✕
              </button>
            </div>
            <input
              autoFocus
              value={dayPresetName}
              onChange={(e) => setDayPresetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmSaveDayPreset();
                if (e.key === 'Escape') setDayPresetDialogOpen(false);
              }}
              placeholder="Название шаблона"
              aria-label="Название шаблона"
              className="nd-ddlg-input"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: '#fff',
                fontSize: 16,
                outline: 'none',
                minHeight: 48,
              }}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button
                onClick={() => setDayPresetDialogOpen(false)}
                className="nd-ddlg-cancel"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.7)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                Отмена
              </button>
              <button
                onClick={confirmSaveDayPreset}
                className="nd-ddlg-save"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: 'none',
                  background: 'var(--warning, #ffa502)',
                  color: '#000',
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                💾 Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
      {clearDayConfirmOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Очистить день"
          className="nd-confirm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setClearDayConfirmOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setClearDayConfirmOpen(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="nd-confirm-sheet"
            style={{
              width: '100%',
              maxWidth: 360,
              padding: 20,
              borderRadius: 20,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(239,68,68,0.25)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: '#ef4444', marginBottom: 8 }}>⚠️ Очистить день?</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', lineHeight: 1.5, marginBottom: 16 }}>
              Все приёмы за <b style={{ color: '#fff' }}>{selectedDate}</b> будут удалены. Это нельзя отменить.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setClearDayConfirmOpen(false)}
                className="nd-confirm-cancel"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                Отмена
              </button>
              <button
                onClick={confirmClearDay}
                className="nd-confirm-go"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: 'none',
                  background: 'var(--danger, #ff4757)',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                🗑 Очистить
              </button>
            </div>
          </div>
        </div>
      )}
      {clearDiaryConfirmOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Очистить весь дневник"
          className="nd-confirm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setClearDiaryConfirmOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setClearDiaryConfirmOpen(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="nd-confirm-sheet"
            style={{
              width: '100%',
              maxWidth: 360,
              padding: 20,
              borderRadius: 20,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(239,68,68,0.25)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: '#ef4444', marginBottom: 8 }}>
              ⚠️ Очистить весь дневник?
            </div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', lineHeight: 1.5, marginBottom: 16 }}>
              Удалятся все дни и приёмы без возможности восстановления. Рекомендуем сначала сделать экспорт JSON/CSV.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setClearDiaryConfirmOpen(false)}
                className="nd-confirm-cancel"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                Отмена
              </button>
              <button
                onClick={confirmClearDiary}
                className="nd-confirm-go"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: 'none',
                  background: 'var(--danger, #ff4757)',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                🗑 Удалить всё
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingConfirm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label={pendingConfirm.title}
          className="nd-confirm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingConfirm(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPendingConfirm(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="nd-confirm-sheet"
            style={{
              width: '100%',
              maxWidth: 360,
              padding: 20,
              borderRadius: 20,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(251,191,36,0.28)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: pendingConfirm.danger ? '#ef4444' : '#fbbf24',
                marginBottom: 8,
              }}
            >
              {pendingConfirm.title}
            </div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', lineHeight: 1.5, marginBottom: 16 }}>
              {pendingConfirm.body}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="nd-confirm-cancel"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = pendingConfirm.onConfirm;
                  setPendingConfirm(null);
                  fn();
                }}
                className="nd-confirm-go"
                style={{
                  flex: 1,
                  padding: '11px',
                  borderRadius: 12,
                  border: 'none',
                  background: pendingConfirm.danger
                    ? 'var(--danger, #ff4757)'
                    : 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                  color: pendingConfirm.danger ? '#fff' : '#0b0e14',
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 48,
                }}
              >
                {pendingConfirm.confirmLabel || 'Продолжить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
