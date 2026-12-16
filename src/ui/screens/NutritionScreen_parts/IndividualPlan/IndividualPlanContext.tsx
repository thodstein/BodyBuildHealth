import React, { useState, useMemo, useEffect, useRef, createContext, useContext, useCallback } from 'react';
import { applyBBNutritionToTargets } from './planner-bb-nutrition';
import { buildDayPlanAsync } from './meal-plan-worker-client';
import { addToCart } from '../../../../core/nutrition-utils';
import {
  FOOD_DB,
  FOOD_ALLERGEN_DIET,
  compositeQualityScore,
  findFoodById,
  findFoodByName,
} from '../../../../core/nutrition-database';
import { PHARMA_DB } from '../../../../core/pharma-database';
import { updateProfile, getProfile } from '../../../../core/profile-manager';
import { getRecipes, getRecipesByMeal, type Recipe } from '../../../../engines/nutrition-periodization.engine';
import { recipeKey, readUserRecipes } from '../diary/user-recipes';
import {
  calcMealScoreV2,
  calcMealDIAAS,
  analyzeDailyDiet,
  getDefaultProfile,
  type DailyDietReport,
  type MealScoreV2,
} from '../../../../engines/product-usefulness-v2.engine';
import {
  scoreFoodsForKBJU,
  getMealKBJUTarget,
  getMealCurrentKBJU,
  parseServingSizeGrams,
} from '../../../../engines/kbju-food-match.engine';
import type { NutritionReport } from '../../../../engines/nutrition-report.engine';
import type { UserProfile, LabPoint } from '../../../../core/types';
import { getContraindications, saveContraindications } from '../../../../core/contraindications';
import { updateSection } from '../../../../core/profile-manager';
import { getWeightLog, saveWeightLog } from '../../../../engines/profile-store';
import { getNutritionV2Data, saveNutritionV2Data } from '../../../../core/nutrition-v2-data';
import { ALL_SUBSTANCES } from '../../../../data/support-substances';
import {
  computePlannerTargets,
  contextualCarbCapGPerKg,
  plannerGoalCategory,
  realWeightSeries,
  applyCarbWave,
  CARB_WAVE_HARD_CAP_G_PER_KG,
} from './planner-targets';
import { writeMealsToPlanDay, shouldMirrorToDayPlan, mergePlanDayIntoDiary } from './planner-plan-write';
import { buildDayTargets } from './planner-day-targets';
import { validatePlannerInputs } from './planner-input-validation';
import { MANUAL_GOAL_FLOORS } from './planner-day-limits';
import { awakeHoursFromTimes, planMealStructure } from './planner-meal-count';
import { isWorkDayForIndex } from './planner-work';
import { readWeightMode, writeWeightMode } from './planner-weight-mode';
import { applyCarbPeriodizationMods, carbPeriodizationLabel, isHeavyDayForOffset } from './planner-carb-periodization';
import { microDeficitToPreferIds, diaasWeakLinkToPreferIds, repairDiaasWeakLinks } from './planner-micro-pools';
import { applyMealTargetOverrides } from './planner-meal-targets';
import { publishPlanTargets } from './plan-targets-bridge';
import { readActivePlan, rotateActivePlan, publishPlanTargetsFor } from './planner-plan-archive';
import { correctDayToTargets, plannerCanonPct } from './day-target-corrector';
import { applySmartSwapAndRebalance } from './planner-smart-swap';
import { safeWriteJSON, migratePlannerStorage } from './planner-storage';
import { readPlannerPrefs, writePlannerPrefsPatch } from './planner-prefs';
import {
  readPeriSync,
  subscribePeriSync,
  subscribePeriApply,
  notifyRationUpdated,
  writePeriSync,
  clearPeriSync,
  resolvePeriBudget,
  periBudgetForEngine,
  type PeriSyncState,
} from './planner-peri-budget';
import { readPlannedSession, planSignature, todayDowIndex, plannedDayCount } from './planner-planned-tonnage';
import { naAfterResize, itemSodiumMg, mealSodiumMg, sumKnownNa } from './planner-meal-sodium';
import { localIsoDate, stepLocalIsoDate } from './planner-date-utils';
import { loadVarietyLedger, saveVarietyLedger, LEDGER_WEEK_FAMILIES_CAP } from './planner-variety-ledger';
// P1-7: чистые функции отчётов вынесены в planner-report-state.ts (Хвост-1)
import { buildMealPrep } from './planner-mealprep'; // P1-7: generateMealPrep вынесен
import { buildCalorieBankingSchedule } from './planner-calorie-banking';
import { useRenderMealList } from './MealListRender'; // P1-7: renderMealList вынесен
import { usePlannerReportState } from './planner-report-state'; // Хвост-1: состояние отчётов вынесено в под-хук
import { usePlannerDerivedSync } from './planner-derived-sync'; // G2: единый конвергер закупок/готовки/рекомендаций
import { buildWaterTimeline, sweatMlPerHour } from './planner-water-timeline';
import { sumMicros, analyzeMicroCoverage } from './planner-micro-coverage';
import { sodiumTargetMg } from './planner-meal-sodium';
import { usePlannerSpecialMealState, effectiveSpecialMealTarget } from './planner-special-meal-state'; // Хвост-1: спец-режимы/рекомендации в под-хук
import { readSpecialMeals, specialMealKey, writeSpecialMeals } from './planner-special-meals-store';
import { getAutoExcludedFoodIds } from './OrganLoadBadges'; // P2-12: organ-load auto restrictions
import {
  loadReplaceHistory,
  recordReplacement,
  getDeprioritizedIds,
  clearReplaceHistory,
  expandRecipePreferred,
  matchesCategoryPref,
  filterByIntolerance,
  type CategoryPref,
  type Intolerances,
  type TasteProfile,
} from './planner-preferences'; // Bug-infra: квота-безопасная запись // Bug-4: чистая функция расчёта КБЖУ-целей
import {
  resolveAllExcludedFoodIds,
  resolveDietTypeExclusions,
  countExcludedByAllergens,
  matchesSelectedAllergen,
  selectedAllergenTags,
  getFoodAllergenTags,
} from './planner-restrictions'; // FIX allergens-restrictions: единый резолвер аллергенов/ограничений
import {
  DEFAULT_TRAIN_SCHEDULE,
  normalizeTrainSchedule,
  isTrainingDayFor,
  weeklyTrainingCount,
  buildTrainSchedule,
  type TrainScheduleType,
  type TrainSchedule,
} from './planner-training-schedule'; // FIX train-bind: плавающий график тренировок
import {
  decomposeRecipe,
  pickRecipeForMeal,
  pickRecipesForMeal,
  cookProfileFromSettings,
  prepTimeBudgetPerMeal,
  filterByCookSkill,
  type CookProfile,
} from './recipe-engine';
import {
  kbjuFormulaDeviationPct,
  isMainMealLabel,
  mealTypeFromLabel,
  flattenRecipeOption,
  rebuildRecipeFromFlat,
  buildRecipeMealItems,
  sumMealTotals,
  sumDayTotals,
  totalsAfterGramChange,
  pickRecipeOptions,
  rebalanceDayAfterRecipes,
  buildShoppingFromPlans,
  buildRecipeCookingPlan,
  collectAppliedRecipes,
  assembleRecipeDay,
  scaleRecipeToTarget,
  recipeCompatibility,
  shrinkFirstForSecond,
  filterRecipePoolForBand,
} from './planner-recipe-mode';
import type { FlatRecipeOption } from './planner-recipe-mode';
import { SUPPORT_CATALOG_DATA } from '../../../../data/support-catalog-data';
import type { LabCompositeResult } from '../../../../engines/lab-analysis.engine';
import {
  buildDayPlan as buildDayPlanV2,
  snapPortionG,
  type DayPlanV2,
  type MealPlanInput,
  type BreakfastStyle,
  type BreakfastTemplateId,
} from './meal-plan-engine';
import { stapleFamilyOf, isPeriLikeMeal } from './food-availability';
import {
  getYesterdaySummary,
  computeCompensation,
  computeRollingCompensation,
  type CompensationResult,
} from './planner-diary-adaptation';
import {
  getMenstrualPhaseNutrition,
  getCalciumTarget,
  calciumDoseSplitNote,
  getFemaleSupplementRules,
  type MenstrualPhase,
  getLifeStageNote,
  type LifeStage,
  computeEnergyAvailability,
} from './planner-female-cycle';
import { autoCyclePhase, CYCLE_PHASE_RU } from './planner-cycle-calendar';
import { suppSlotFor, suppSlotForMealType } from './planner-supplement-timing.engine';
import { addDayScore } from '../../../../engines/day-score-trend';
import { getBBCategory, type BBCategory, getCategoryDeficitMod, getCombinedDeficitMod } from './planner-categories';
import {
  computePeakWeekNutritionTargets,
  deserializeBBPrepConfig,
  serializeBBPrepConfig,
  legacyConfigFromProfile,
  isoToday,
  isoAddDays,
  planFromStored,
  configFromPlan,
  nutritionTargetsForPrepDate,
  prepPhaseForDate,
  PREP_SODIUM_BASE_MG,
  type BBContestPrepConfig,
  type BBContestPrepPlan,
} from '../../../../engines/bb/bb-contest-prep.engine';
import { reconcileDayTargets } from './planner-target-reconciler';
import {
  saveContestPrepEverywhere,
  clearContestPrepEverywhere,
  migrateLegacyContestPrepIfNeeded,
  CONTEST_PREP_UPDATED_EVENT,
} from '../../../../engines/bb/bb-contest-prep-sync';
import { annualPlanPhaseForDate } from '../../../../engines/annual-training/block-builders.engine';
import { loadAnnualTrainingPlan } from '../../../../engines/annual-training/annual-training-storage';
import type { AnnualTrainingPlan, AnnualBlockState } from '../../../../engines/annual-training/annual-training.types';
import {
  GOALS,
  PHASES,
  BUDGET_LEVELS,
  PROTEIN_PRESETS,
  PLAN_TYPES,
  ALLERGEN_LIST,
  HEALTH_ISSUES,
  type GoalId,
  type PhaseId,
  type BudgetLevel,
  type NutritionLevel,
  type PlanType,
  type PlannerMode,
  type CarbPeriodization,
  type VarietyLevel,
  type ProteinSourceMode,
  DEFAULT_PROTEIN_ANCHORS,
} from './types';
import type { DrugInjection, MealPrepStep, SavedPlan } from './types';
import { getProfileSafe, GlassCard, PillBtn, inputStyle, selectStyle, greenBtn, reportPillStyle } from './ui';
import { readDiaryV2, writeDiaryV2 } from '../diary-storage-v2';
import { dietPrefsToNutritionPatch, dietPrefsFromNutrition } from './planner-diet-prefs';
import { resolveTrainType, isTrainType } from './planner-train-type';
export interface PlanCtx {
  profile: UserProfile | null;
  labs: LabPoint[];
  labAnalysis: LabCompositeResult | null | undefined;
  s: any;
  courseEntries: any[];
  weight: number;
  setWeight: (v: number) => void;
  height: number;
  setHeight: (v: number) => void;
  age: number;
  setAge: (v: number) => void;
  sex: 'male' | 'female';
  setSex: (v: 'male' | 'female') => void;
  dailySteps: number;
  setDailySteps: (v: number) => void;
  cookTimeMin: number;
  setCookTimeMin: (v: number) => void;
  cookingSkill: 'basic' | 'medium' | 'advanced';
  setCookingSkill: (v: 'basic' | 'medium' | 'advanced') => void;
  cookingFrequency: 'daily' | 'every_3_days' | 'weekly';
  setCookingFrequency: (v: 'daily' | 'every_3_days' | 'weekly') => void;
  batchCooking: boolean;
  setBatchCooking: (v: boolean) => void;
  cravingMode: boolean;
  setCravingMode: (v: boolean) => void;
  calorieBankEventDay: number | null;
  setCalorieBankEventDay: (v: number | null) => void;
  buildDayPlanAsync: typeof buildDayPlanAsync;
  cravingDays: number;
  setCravingDays: (v: number) => void;
  lazyDayMode: boolean;
  setLazyDayMode: (v: boolean) => void;
  lazyDayDays: number;
  setLazyDayDays: (v: number) => void;
  trainType: string;
  setTrainType: (v: any) => void;
  trainIntensity: string;
  setTrainIntensity: (v: any) => void;
  intraWorkoutEnabled: boolean;
  setIntraWorkoutEnabled: (v: boolean) => void;
  bodyFatPct: number;
  setBodyFatPct: (v: number) => void;
  sleepHours: number;
  setSleepHours: (v: number) => void;
  sleepQuality: number;
  setSleepQuality: (v: number) => void;
  stressLevel: number;
  setStressLevel: (v: number) => void;
  weightAdaptMode: boolean;
  setWeightAdaptMode: (v: boolean) => void;
  weightLogWeek: number[];
  setWeightLogWeek: (v: number[]) => void;
  expectedLossKgWeek: number;
  setExpectedLossKgWeek: (v: number) => void;
  showWeightAdaptModal: boolean;
  setShowWeightAdaptModal: (v: boolean) => void;
  weightLogEntries: { date: string; weight: number }[];
  setWeightLogEntries: (v: any) => void;
  weightLogPeriod: string;
  setWeightLogPeriod: (v: any) => void;
  metabolicAdaptEnabled: boolean;
  setMetabolicAdaptEnabled: (v: boolean) => void;
  metabolicAdaptPct: number;
  setMetabolicAdaptPct: (v: number) => void;
  manualGPerKg: Record<string, number>;
  setManualGPerKg: (v: any) => void;
  monthPlanMode: boolean;
  setMonthPlanMode: (v: boolean) => void;
  monthPlan: any[];
  setMonthPlan: (v: any[]) => void;
  /** P0-месяц: загрузить неделю месяца в weekPlan (без stale-замыкания). */
  loadMonthWeekIntoPlan: (wi: number) => boolean;
  selectedWeek: number;
  setSelectedWeek: (v: number) => void;
  goal: GoalId;
  setGoal: (v: GoalId) => void;
  phase: PhaseId;
  setPhase: (v: PhaseId) => void;
  autoGoal: GoalId;
  goalUserSet: boolean;
  setGoalUserSet: (v: boolean) => void;
  injections: DrugInjection[];
  setInjections: (v: any) => void;
  injName: string;
  setInjName: (v: string) => void;
  injTime: string;
  setInjTime: (v: string) => void;
  injDose: number;
  setInjDose: (v: number) => void;
  injUnit: string;
  setInjUnit: (v: string) => void;
  injType: string;
  setInjType: (v: string) => void;
  injEster: string;
  setInjEster: (v: any) => void;
  trainStart: string;
  setTrainStart: (v: string) => void;
  trainEnd: string;
  setTrainEnd: (v: string) => void;
  linkToTraining: boolean;
  setLinkToTraining: (v: boolean) => void;
  trainScheduleType: TrainScheduleType;
  setTrainScheduleType: (v: TrainScheduleType) => void;
  trainPattern: { work: number; off: number };
  setTrainPattern: (v: { work: number; off: number }) => void;
  isTrainDay: (offset: number) => boolean;
  injectDrugTypes: string[];
  calcTargets: {
    kcal: number;
    protein: number;
    fats: number;
    carbs: number;
    bmr?: number;
    tdee?: number;
    adjustment?: number;
  };
  profileTargets: any;
  effectiveKcal: number;
  effectiveP: number;
  effectiveF: number;
  effectiveC: number;
  /**
   * §4.2: дневные моды генерации (менструальная фаза × дефицит категории +
   * дневниковая компенсация) — для карточки периодизации и «Недели vs план»
   * (ожидание недели = фактическая сумма целей сгенерированных дней).
   */
  dayModsByOffset: (offset: number, isTraining: boolean) => { kcalMod: number; carbMod: number; kcalDelta: number };
  /** Эпик A: человекочитаемый разбор целей (TDEE → модификаторы → макросы). */
  dayTargetsBreakdown: string[];
  carbCapClipped: boolean;
  carbCapGPerKg: number;
  rawCarbsForCap: number;
  kbjuMode: string;
  setKbjuMode: (v: any) => void;
  switchKbjuMode: (mode: any) => void;
  manualKcal: number | null;
  setManualKcal: (v: any) => void;
  manualP: number | null;
  setManualP: (v: any) => void;
  manualF: number | null;
  setManualF: (v: any) => void;
  manualC: number | null;
  setManualC: (v: any) => void;
  resultsRef: React.RefObject<HTMLDivElement | null>;
  budget: BudgetLevel;
  setBudget: (v: BudgetLevel) => void;
  /** Эпик 3: белок-пресет (1.8-2.4 г/кг) — единственный «уровень белка» (legacy nutrLevel удалён). */
  proteinPreset: NutritionLevel;
  setProteinPreset: (v: NutritionLevel) => void;
  variety: string;
  setVariety: (v: any) => void;
  diaryAdaptation: boolean;
  setDiaryAdaptation: (v: boolean) => void;
  varietyStrictness: 'soft' | 'strict';
  setVarietyStrictness: (v: 'soft' | 'strict') => void;
  /** P1-6 (HV-стиль 800-1500У/500Б): real = дефолт (байт-в-байт). */
  hvStyle: 'real' | 'practical' | 'mixed';
  setHvStyle: (v: 'real' | 'practical' | 'mixed') => void;
  /** P1-9: «Снять потолок» — явный оверрайд диетологического потолка углей г/кг. */
  carbCapOverride: boolean;
  setCarbCapOverride: (v: boolean) => void;
  /** v6: единое разнообразие (low/medium/high = variety+strictness) */
  varietyLevel: VarietyLevel;
  setVarietyLevel: (v: VarietyLevel) => void;
  wakeTime: string;
  setWakeTime: (v: string) => void;
  bedTime: string;
  setBedTime: (v: string) => void;
  lunchTime: string;
  setLunchTime: (v: string) => void;
  dinnerTime: string;
  setDinnerTime: (v: string) => void;
  mealsCount: number;
  workFood: string;
  setWorkFood: (v: any) => void;
  morningTrainLoad: boolean;
  setMorningTrainLoad: (v: boolean) => void;
  allergens: string[];
  setAllergens: (v: any) => void;
  healthIssues: string[];
  setHealthIssues: (v: any) => void;
  eveningLowCarb: boolean;
  setEveningLowCarb: (v: boolean) => void;
  nightCarbs: number;
  setNightCarbs: (v: number) => void;
  addMilkToBreakfast: boolean;
  setAddMilkToBreakfast: (v: boolean) => void;
  // G4: coconutOilBoost удалена из типа (мёртвая настройка — никогда не влияла на генерацию)
  breakfastStyle: BreakfastStyle;
  setBreakfastStyle: (v: BreakfastStyle) => void;
  breakfastTemplate: BreakfastTemplateId;
  setBreakfastTemplate: (v: BreakfastTemplateId) => void;
  /** Синхронизация с пери-воркаутом (тумблер): рацион берёт бюджет окон из плана тренировок. */
  periSync: boolean;
  setPeriSync: (v: boolean) => void;
  /** Текущее состояние синка (тоннаж/длительность/источник/подпись плана). */
  periSyncState: PeriSyncState | null;
  /** true — план тренировок перегенерили после синка (бюджет устарел). */
  periSyncStale: boolean;
  /** Кнопка «Взять из плана тренировок» → синк + перегенерация текущего дня. */
  syncPeriFromPlan: () => boolean;
  /** Сброс синка (карточка снова считает от последней сессии). */
  resetPeriSync: () => void;
  /** Режим белка: 'balanced' — как раньше, 'meat_fish' — мясо/рыба в обед/ужин. */
  proteinSourceMode: ProteinSourceMode;
  setProteinSourceMode: (v: ProteinSourceMode) => void;
  /** Якоря режима «мясо и рыба» (лосось/говядина по умолчанию). */
  proteinAnchors: string[];
  setProteinAnchors: (v: string[]) => void;
  planType: PlanType;
  setPlanType: (v: PlanType) => void;
  preferredFoods: string[];
  setPreferredFoods: (v: any) => void;
  /** «Рацион только по любимым»: строгий фильтр с fallback, чтобы не ухудшить сходимость. */
  favoritesOnly: boolean;
  setFavoritesOnly: (v: boolean) => void;
  /** Строгий all-day: весь белок — мясо/рыба (или рыба при пескетарианской диете). */
  strictFlesh: boolean;
  setStrictFlesh: (v: boolean) => void;
  excludedFoods: string[];
  setExcludedFoods: (v: any) => void;
  preferredByMeal: Record<string, string[]>;
  setPreferredByMeal: (v: any) => void;

  intolerances: Intolerances;
  setIntolerances: (v: any) => void;
  tasteProfile: TasteProfile;
  setTasteProfile: (v: any) => void;
  excludedCategories: string[];
  setExcludedCategories: (v: any) => void;
  allergenExcludedCount: number;
  setAllergenExcludedCount: (v: number) => void;
  planTargets: any;
  setPlanTargets: (v: any) => void;
  /** v6+ (Эпик 1): единая периодизация углеводов (legacy cyclingMode/dietPause/periodizationEnabled удалены). */
  carbPeriodization: CarbPeriodization;
  setCarbPeriodization: (v: CarbPeriodization) => void;
  heavyTrainDay: string;
  setHeavyTrainDay: (v: string) => void;
  workScheduleEnabled: boolean;
  setWorkScheduleEnabled: (v: boolean) => void;
  workStartTime: string;
  setWorkStartTime: (v: string) => void;
  workEndTime: string;
  setWorkEndTime: (v: string) => void;
  workDays: boolean[];
  setWorkDays: (v: any) => void;
  workScheduleType: string;
  setWorkScheduleType: (v: string) => void;
  trainingDays: boolean[];
  setTrainingDays: (v: any) => void;
  DAY_LABELS: string[];
  generated: boolean;
  setGenerated: (v: boolean) => void;
  planBusy: boolean;
  planDays: 1 | 3 | 7;
  setPlanDays: (v: 1 | 3 | 7) => void;
  selectedDayIndex: number;
  setSelectedDayIndex: (v: number) => void;
  planView: 'list' | 'calendar';
  setPlanView: (v: 'list' | 'calendar') => void;
  dayPlan: any;
  setDayPlan: (v: any) => void;
  threeDayPlan: any;
  setThreeDayPlan: (v: any) => void;
  weekPlan: any;
  setWeekPlan: (v: any) => void;
  shoppingList: any;
  setShoppingList: (v: any) => void;
  waterCalc: any;
  setWaterCalc: (v: any) => void;
  savedPlans: SavedPlan[];
  setSavedPlans: (v: any) => void;
  lockedFoodIds: Set<string>;
  toggleLockFood: (id: string) => void;
  expandedSavedId: number | null;
  setExpandedSavedId: (v: any) => void;
  editItem: any;
  setEditItem: (v: any) => void;
  editAmount: number;
  setEditAmount: (v: number) => void;
  recipePickerMeal: any;
  setRecipePickerMeal: (v: any) => void;
  dayPlanNotes: string;
  setDayPlanNotes: (v: string) => void;
  draggedItem: any;
  setDraggedItem: (v: any) => void;
  dropTarget: number | null;
  setDropTarget: (v: any) => void;
  undoStack: any[];
  setUndoStack: (v: any) => void;
  undoLast: () => void;
  canUndo: boolean;
  redoStack: any[];
  redoLast: () => void;
  canRedo: boolean;
  weekEditDay: number | null;
  /** B8: индекс дня, открытого для правки в 3-дневном плане (null — не открыт). */
  threeEditDay: number | null;
  openWeekDayForEdit: (di: number) => void;
  /** B8: открыть день 3-дневного плана для правки (dayPlan = копия дня, синк обратно). */
  openThreeDayForEdit: (di: number) => void;
  switchPlanDays: (d: 1 | 3 | 7) => void;
  userRecipes: any[];
  setUserRecipes: (v: any) => void;
  showRecipeCreator: boolean;
  setShowRecipeCreator: (v: boolean) => void;
  showAddDrug: boolean;
  setShowAddDrug: (v: boolean) => void;
  showDrugTypePicker: boolean;
  setShowDrugTypePicker: (v: boolean) => void;
  takenSupplements: string[];
  setTakenSupplements: (v: any) => void;
  showSuppPicker: boolean;
  setShowSuppPicker: (v: boolean) => void;
  suppSearch: string;
  setSuppSearch: (v: string) => void;
  newRecipe: any;
  setNewRecipe: (v: any) => void;
  saveUndo: () => void;
  quickAddMealIdx: number | null;
  setQuickAddMealIdx: (v: number | null) => void;
  quickAddSearch: string;
  setQuickAddSearch: (v: string) => void;
  moveFoodItem: (a: number, b: number, c: number, dayIdx?: number) => void;
  findSimilarFoods: (item: any, count?: number) => any[];
  replaceFoodItem: (a: number, b: number, c: number, d: any) => void;
  updateItemAmount: (a: number, b: number, c: number, d: number) => void;
  removeFoodItem: (a: number, b: number, c: number) => void;
  replaceMealWithRecipe: (recipe: Recipe, mealIdx: number, dayIdx?: number) => void;
  addSecondRecipeToMeal: (
    recipe: Recipe,
    mealIdx: number,
    dayIdx: number,
    opts?: {
      shrinkFirst?: boolean;
      forceFull?: boolean;
      acceptedMini?: boolean;
      mealsOverride?: any[];
      snackFreedKcal?: number;
    },
  ) => void;
  /** P4a-диалог: конфликт второго рецепта с закрытым приёмом (null — нет конфликта). */
  secondRecipeConflict: {
    dayIdx: number;
    mealIdx: number;
    recipe: Recipe;
    targetKcal: number;
    firstKcal: number;
    roomKcal: number;
    miniKcal: number;
  } | null;
  setSecondRecipeConflict: (v: any) => void;
  /** P4a-диалог: добавить второй ПОЛНОСТЬЮ, ужав перекусы (комната из снеков). */
  addSecondRecipeWithSnackRoom: () => void;
  /** v2.1: ручной масштаб ВТОРОГО рецепта (кнопки ×0.5/×1/×1.5/×2). Первый — автомасштаб, не трогается. Остальные приёмы пересобираются ребалансом (якорь). */
  rescaleSecondRecipeInMeal: (mealIdx: number, dayIdx: number, scale: number) => void;
  /** v2.1: убрать второй рецепт из приёма (первый остаётся). Остальные приёмы пересобираются. */
  removeSecondRecipeFromMeal: (mealIdx: number, dayIdx: number) => void;
  addFoodToMeal: (dayIdx: number, mealIdx: number, food: any) => void;
  addSnackComboToMeal: (dayIdx: number, mealIdx: number) => void;
  generatePlan: (
    days: 1 | 3 | 7,
    weekIndex?: number,
    dayIndex?: number,
    opts?: {
      skipUndo?: boolean;
      async?: boolean;
      overrides?: {
        mealsCount?: number;
        /** FIX stale-closure (button-audit): ручные цели ТОЛЬКО для этого прогона.
         *  Раньше `setManualKcal(x)` + `generatePlan(1)` в одном тике собирали план по
         *  старым (авто) целям — замыкание генератора ещё не видело state. */
        manualTargets?: { kcal?: number; protein?: number; fat?: number; carbs?: number };
      };
    },
  ) => Promise<boolean>;
  /** Режим генерации: продукты (классика) или рецепты (основные приёмы из готовых рецептов). */
  generationMode: 'products' | 'recipes';
  setGenerationMode: (v: 'products' | 'recipes') => void;
  /** G1 (сырое/готовое): режим отображения веса — 'cooked' (как на тарелке) / 'raw' (как взвешивать сухим). */
  weightMode: 'cooked' | 'raw';
  setWeightMode: (v: 'cooked' | 'raw') => void;
  /** ⭐ Избранные рецепты: имена + тумблер + проверка (бейдж в чипах, бонус скоринга). */
  favoriteRecipes: Set<string>;
  toggleFavoriteRecipe: (name: string) => void;
  isFavoriteRecipe: (name: string) => boolean;
  /** Выбрать один из 2–3 вариантов рецепта для приёма (режим «по рецептам») — приём пересобирается с авторскими порциями, день ребалансится до ±3%. */
  pickRecipeOption: (dayIdx: number, mealIdx: number, optionName: string) => void;
  /** «🔄 Другие варианты»: перегенерация пула кандидатов рецепта, исключая показанные. */
  moreRecipeOptions: (dayIdx: number, mealIdx: number) => void;
  /** 🔄 Другие рецепты: перегенерация чипов-подсказок дня, исключая уже показанные. */
  refreshRecipeSuggestions: (dayIdx?: number) => void;
  /** ♻️ Пропуск приёма: удалить приём и пересобрать день (ребаланс ±3%), синк закупок/готовки. */
  removeMealRebalanced: (dayIdx: number, mealIdx: number) => void;
  /** P4b: 🎯-цель приёма применить сразу к текущему дню (рескейл + ребаланс + синк). */
  applyMealTargetNow: (label: string, dayIdx?: number) => void;
  updateMealTime: (mealIdx: number, time: string, dayIdx?: number) => void;
  duplicateMeal: (mealIdx: number, dayIdx?: number) => void;
  toggleAllergen: (id: string) => void;
  toggleHealthIssue: (id: string) => void;
  loadSavedPlan: (plan: SavedPlan) => void;
  /** Загрузить значения из Профиля (UnifiedSettings) в локальные useState. */
  autofillFromProfile: () => void;
  /** Сохранить текущие локальные значения в Профиль (UnifiedSettings). */
  saveToProfile: () => void;
  generateCheatMeal: () => void;
  generateCarbload: () => void;
  generateBUTCH: () => void;
  generateCravingPlan: () => void;
  generateLazyDayPlan: () => void;
  generateRecommendations: () => void;
  autoCorrectPlan: () => void;
  saveCurrentPlan: () => void;
  /** FatSecret-уровень: 1-клик добавление текущего плана (день/выбранный день недели) в дневник питания */
  /** B3: возвращает не только «успех», но и сколько реально добавлено/пропущено
   *  (пропущено = уже было в дневнике на эту дату). Нужно, чтобы UI мог честно
   *  сказать «уже в дневнике», а не «добавлено» при повторном нажатии. */
  addPlanToDiary: (
    dateISO?: string,
    opts?: { onlyCurrentDay?: boolean; targetDateISO?: string },
  ) => { ok: boolean; added: number; skipped: number };
  generateMealPrep: () => void;
  mealPrepPlan: any;
  setMealPrepPlan: (v: any) => void;
  mealPrepDays: number;
  setMealPrepDays: (v: any) => void;
  specialMealMode: boolean;
  setSpecialMealMode: (v: boolean) => void;
  specialMealGoal: string;
  setSpecialMealGoal: (v: string) => void;
  specialMealProteinG: number;
  setSpecialMealProteinG: (v: number) => void;
  specialMealFatG: number;
  setSpecialMealFatG: (v: number) => void;
  specialMealCarbsG: number;
  setSpecialMealCarbsG: (v: number) => void;
  specialMealTiming: string;
  setSpecialMealTiming: (v: string) => void;
  specialMealReplaceMode: boolean;
  setSpecialMealReplaceMode: (v: boolean) => void;
  specialMealReplaceTarget: string;
  setSpecialMealReplaceTarget: (v: string) => void;
  cheatMealPlan: any;
  setCheatMealPlan: (v: any) => void;
  carbloadPlan: any;
  setCarbloadPlan: (v: any) => void;
  butchPlan: any;
  setButchPlan: (v: any) => void;
  cravingPlan: any;
  setCravingPlan: (v: any) => void;
  lazyDayPlan: any;
  setLazyDayPlan: (v: any) => void;
  surplusPct: number;
  setSurplusPct: (v: number) => void;
  recommendations: string[];
  setRecommendations: (v: any) => void;
  activeReports: string[];
  setActiveReports: (v: any) => void;
  allergenReport: any;
  setAllergenReport: (v: any) => void;
  nutrientReport: any;
  setNutrientReport: (v: any) => void;
  qualityReport: any;
  setQualityReport: (v: any) => void;
  riskReport: any;
  setRiskReport: (v: any) => void;
  drugCompatReport: any;
  setDrugCompatReport: (v: any) => void;
  nutritionReport: any;
  setNutritionReport: (v: any) => void;
  generateAllergenReport: () => void;
  generateNutrientReport: () => void;
  generateQualityReport: () => void;
  generateRiskReport: () => void;
  generateDrugCompatReport: () => void;
  generateFullNutritionReport: (planArg?: any, archive?: boolean) => void;
  renderMealList: (dayData: any, editable?: boolean, dayIdx?: number) => React.ReactNode;
  /** п.18: активный блок года для сегодня ({ week, block } | null) — карточка «📍 текущий блок года». */
  annualPhase: { week: number; block: AnnualBlockState } | null;
  /** Combat/Strength интеграция: payload питания от плана единоборств/силы */
  combatNutrition: any;
  cyclePhase: string;
  setCyclePhase: (v: any) => void;
  bbCategory: BBCategory;
  setBBCategory: (v: any) => void;
  // B29 (аудит 2026-10): `peakWeekEnabled` / `peakWeekShowDay` удалены — они были
  // производными от `bbPrepConfig`, но никем не читались, а их сеттеры
  // (`setPeakWeekEnabled(true)` — молчаливый no-op) создавали ложный контракт.
  /** Единая система тапера ББ (bb-contest-prep.engine): конфиг пикинг-недели. */
  bbPrepConfig: BBContestPrepConfig | null;
  setBBPrepConfig: (v: BBContestPrepConfig | null) => void;
  /** Единый контест-преп план (goals.bbContestPrepPlan) — для периодизации питания вперёд. */
  bbPrepPlan: BBContestPrepPlan | null;
  /** Сохранить конфиг в профиль и перегенерировать план питания с оверлеем. */
  applyBBPeakToPlan: (cfg: BBContestPrepConfig | null) => void;
  /** E20: применить коррекцию недельного разбора (±150 ккал) — без слома авто-режима (adaptiveKcalOffset). */
  applyKcalAdjust: (delta: number) => void;
  adaptiveKcalOffset: number;
  setAdaptiveKcalOffset: (v: number) => void;
  /** E22: добавки из калькулятора поддержки (mirror) + привязка к приёму для строки «💊 К приёму». */
  supportStackSupplements: { id: string; name: string; dose: string }[];
  supplementsForMeal: (mealType: string) => { name: string; dose: string }[];
  /** Combat/Strength → питание: применить payload единоборств к ручному КБЖУ и перегенерировать. */
  applyCombatNutrition: () => void;
  lifeStage: LifeStage;
  setLifeStage: (v: any) => void;
  sportMode: 'strength' | 'hybrid' | 'endurance';
  setSportMode: (v: 'strength' | 'hybrid' | 'endurance') => void;
  gutTrainingWeeks: number;
  setGutTrainingWeeks: (v: number) => void;
  sweatRateLPerHr: number;
  setSweatRateLPerHr: (v: number) => void;
  twoADay: boolean;
  setTwoADay: (v: boolean) => void;
  glp1Mode: boolean;
  setGlp1Mode: (v: boolean) => void;
  irregularCycleOrOcp: boolean;
  setIrregularCycleOrOcp: (v: boolean) => void;
  contestPrepPeakOverride: boolean;
  setContestPrepPeakOverride: (v: boolean) => void;
  householdActivity: string;
  setHouseholdActivity: (v: any) => void;
  customNotes: string;
  setCustomNotes: (v: string) => void;
  // v2 scoring profile
  v2Phase: string;
  setV2Phase: (v: string) => void;
  v2Labs: Record<string, string>;
  setV2Labs: (v: any) => void;
  v2Pharma: Record<string, boolean>;
  setV2Pharma: (v: any) => void;
  histamineSensitive: boolean;
  setHistamineSensitive: (v: boolean) => void;
  plannerMode: PlannerMode;
  setPlannerMode: (v: PlannerMode) => void;
  dietPrefs: string[];
  setDietPrefs: (v: string[]) => void;
  errorMsg: string | null;
  setErrorMsg: (v: string | null) => void;
  // P0-2: useProEngine — всегда TRUE (мёртвый toggle удалён); защита от деградации — try/catch fallback на классический путь в generatePlan.
  // Cross-tab navigation: allows sub-tabs to switch to each other
  planTab: string;
  setPlanTab: (v: string) => void;
}

const _DEFAULT_CALC_TARGETS = { kcal: 2500, protein: 160, fats: 70, carbs: 300, bmr: 0, tdee: 0, adjustment: 0 };
const _DEFAULT_CTX: any = {
  calcTargets: _DEFAULT_CALC_TARGETS,
  profileTargets: _DEFAULT_CALC_TARGETS,
  effectiveKcal: 2500,
  effectiveP: 160,
  effectiveF: 70,
  effectiveC: 300,
  adaptiveKcalOffset: 0,
  setAdaptiveKcalOffset: () => {},
  weight: 80,
  height: 180,
  age: 30,
  sex: 'male' as const,
  annualPhase: null,
  undoStack: [],
  canUndo: false,
  redoStack: [],
  redoLast: () => {},
  canRedo: false,
  sportMode: 'strength',
  setSportMode: () => {},
  gutTrainingWeeks: 0,
  setGutTrainingWeeks: () => {},
  sweatRateLPerHr: 0.8,
  setSweatRateLPerHr: () => {},
  twoADay: false,
  setTwoADay: () => {},
  glp1Mode: false,
  setGlp1Mode: () => {},
  irregularCycleOrOcp: false,
  setIrregularCycleOrOcp: () => {},
  contestPrepPeakOverride: false,
  setContestPrepPeakOverride: () => {},
};
const PlanContext = createContext<PlanCtx>(_DEFAULT_CTX as PlanCtx);
export const usePlanCtx = (): PlanCtx => useContext(PlanContext);

/**
 * P4a: явное решение о втором рецепте (чистая функция, тестируется).
 * Вместо тихой мини-порции в закрытый приём: места нет (остаток ≤ 0) → 'abort'
 * (пользователь жмёт ⚖️ или меняет первый); мало места (< 25% цели) → 'mini';
 * иначе 'full'. Возвращает действие и комнату в ккал.
 */
export function secondRecipeRoomDecision(
  targetKcal: number,
  firstKcal: number,
): { action: 'abort' | 'mini' | 'full'; roomKcal: number } {
  const t = Number.isFinite(targetKcal) && targetKcal > 0 ? targetKcal : 0;
  const rawRoom = t - (Number.isFinite(firstKcal) ? firstKcal : 0);
  if (t <= 0 || rawRoom <= 0) return { action: 'abort', roomKcal: 0 };
  if (rawRoom < 0.25 * t) return { action: 'mini', roomKcal: rawRoom };
  return { action: 'full', roomKcal: rawRoom };
}

/**
 * P4a-диалог: ужатие перекусов под второй рецепт (чистая функция, тестируется).
 * Освобождает needKcal, пропорционально ужимая НЕзалоченные пункты перекусов
 * (без _fixedGrams), но не ниже 50% порции и 10 г. Возвращает новый массив
 * приёмов и фактически освобождённые ккал.
 */
export function freeSnackRoomForSecond(
  mealsIn: any[],
  excludeMealIdx: number,
  needKcal: number,
  lockedIds?: Set<string>,
): { meals: any[]; freedKcal: number } {
  let need = Math.max(0, Math.round(needKcal || 0));
  let freed = 0;
  const meals = (mealsIn || []).map((m: any, mi: number) => {
    if (mi === excludeMealIdx || need <= freed) return m;
    const t = String(m?.type || '');
    const lb = String(m?.label || '');
    if (!(t.startsWith('snack') || /перекус|полдник/i.test(lb))) return m;
    const items = ((m.items || []) as any[]).map((it: any) => ({ ...it }));
    const order = items
      .map((_, ii) => ii)
      .filter((ii) => {
        const it = items[ii];
        if ((it as any)._fixedGrams) return false;
        if (lockedIds && lockedIds.has(it.id)) return false;
        return (it.kcal || 0) > 0 && (it.amount || 0) > 0;
      })
      .sort((a, b) => items[b].kcal - items[a].kcal);
    for (const ii of order) {
      if (need <= freed) break;
      const it = items[ii];
      const minAmount = Math.max(10, (it.amount || 0) * 0.5);
      if ((it.amount || 0) <= minAmount) continue;
      const take = Math.min(it.kcal || 0, need - freed);
      if (take <= 0) continue;
      const oldKcal = it.kcal || 0;
      const factor = Math.max(0, (oldKcal - take) / Math.max(1, oldKcal));
      const newAmount = Math.max(minAmount, Math.round((it.amount || 0) * factor));
      const r = newAmount / Math.max(1, it.amount || 1);
      it.na = naAfterResize(it, newAmount);
      it.amount = newAmount;
      it.p = Math.round((it.p || 0) * r * 10) / 10;
      it.f = Math.round((it.f || 0) * r * 10) / 10;
      it.c = Math.round((it.c || 0) * r * 10) / 10;
      it.fiber = Math.round((it.fiber || 0) * r * 10) / 10;
      it.kcal = Math.round(4 * it.p + 9 * it.f + 4 * it.c);
      freed = Math.round(freed + Math.max(0, oldKcal - it.kcal));
    }
    // Пересчёт итога приёма из пунктов.
    let tk = 0,
      tp = 0,
      tf = 0,
      tc = 0,
      tfi = 0,
      tna = 0;
    for (const it of items) {
      tk += it.kcal || 0;
      tp += it.p || 0;
      tf += it.f || 0;
      tc += it.c || 0;
      tfi += it.fiber || 0;
      tna += itemSodiumMg(it);
    }
    // §8.143 п. 10: ужатый перекус — это НОВЫЕ граммы; устаревший `na` из `m.totals`
    // нельзя переносить на них (раньше он молча ехал в спреде и врал после ужатия).
    const nextTotals: any = {
      ...(m.totals || {}),
      kcal: Math.round(tk),
      p: Math.round(tp * 10) / 10,
      f: Math.round(tf * 10) / 10,
      c: Math.round(tc * 10) / 10,
      fiber: Math.round(tfi * 10) / 10,
    };
    if (Math.round(tna) > 0) nextTotals.na = Math.round(tna);
    else delete nextTotals.na;
    return { ...m, items, totals: nextTotals };
  });
  return { meals, freedKcal: Math.max(0, Math.round(freed)) };
}

export const IndividualPlanProvider: React.FC<{
  profile: UserProfile | null;
  course?: any[];
  labs?: LabPoint[];
  labAnalysis?: LabCompositeResult | null;
  children: React.ReactNode;
}> = ({ profile: _profile, course: _course, labs = [], labAnalysis, children }) => {
  // Run schema migration first — drops stale localStorage entries that would crash
  // with "cannot read properties of undefined (reading length)" on first render.
  try {
    migratePlannerStorage();
  } catch {}
  const profile = _profile || getProfileSafe();
  const s = profile?.settings;
  const courseEntries = _course || [];

  const [weight, setWeight] = useState(s?.personal?.weight || 80);
  const [height, setHeight] = useState(s?.personal?.height || 180);
  const [age, setAge] = useState(s?.personal?.age || 30);
  const [sex, setSex] = useState<'male' | 'female'>(s?.personal?.sex || 'male');
  const [dailySteps, setDailySteps] = useState(s?.lifestyle?.dailySteps || 8000);
  // FIX persist-settings: единый объект локальных предпочтений планировщика (he_planner_prefs).
  // Раньше ~24 настройки (бюджет, режим, время приёмов, цикл фазы и т.д.) сбрасывались при
  // перезагрузке — выбора пользователя не было ни в localStorage, ни в профиле.
  const _plannerPrefsRef = useRef<Record<string, any>>({});
  if (Object.keys(_plannerPrefsRef.current).length === 0) _plannerPrefsRef.current = readPlannerPrefs();
  const _pf = _plannerPrefsRef.current;
  const [cookTimeMin, setCookTimeMin] = useState<number>(typeof _pf.cookTimeMin === 'number' ? _pf.cookTimeMin : 60);
  const [cookingSkill, setCookingSkill] = useState<'basic' | 'medium' | 'advanced'>(
    (_pf as any).cookingSkill === 'advanced' ? 'advanced' : (_pf as any).cookingSkill === 'medium' ? 'medium' : 'basic',
  );
  const [cookingFrequency, setCookingFrequency] = useState<'daily' | 'every_3_days' | 'weekly'>(
    (_pf as any).cookingFrequency === 'weekly'
      ? 'weekly'
      : (_pf as any).cookingFrequency === 'every_3_days'
        ? 'every_3_days'
        : 'daily',
  );
  const [batchCooking, setBatchCooking] = useState<boolean>(!!(_pf as any).batchCooking);
  const [calorieBankEventDay, _setCalorieBankEventDay] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem('he_calorie_bank_event_day');
      if (raw !== null && raw !== '') {
        const n = Number(raw);
        if (Number.isInteger(n) && n >= 0 && n <= 6) return n;
      }
    } catch {}
    return null;
  });
  const setCalorieBankEventDay = (v: number | null) => {
    _setCalorieBankEventDay(v);
    try {
      if (v === null) localStorage.removeItem('he_calorie_bank_event_day');
      else localStorage.setItem('he_calorie_bank_event_day', String(v));
    } catch {}
  };
  const [cravingMode, setCravingMode] = useState<boolean>(!!_pf.cravingMode);
  const [cravingDays, setCravingDays] = useState<number>(typeof _pf.cravingDays === 'number' ? _pf.cravingDays : 1);
  const [lazyDayMode, setLazyDayMode] = useState<boolean>(!!_pf.lazyDayMode);
  const [lazyDayDays, setLazyDayDays] = useState<number>(typeof _pf.lazyDayDays === 'number' ? _pf.lazyDayDays : 1);
  // P1-fix (Aug 5 2026): читаем из UnifiedSettings через proxy, а НЕ из мёртвого localStorage
  // (после миграции he_surplus_pct удалён → default). Реальное значение в profile.nutrition.surplusPct.
  const [surplusPct, setSurplusPct] = useState<number>(() => {
    try {
      const v = (s as any)?.nutrition?.surplusPct;
      // FIX button-audit (J): 0 — легальное «без профицита»; `v > 0` отбрасывал его и
      // после перезагрузки возвращалось 10 %.
      if (typeof v === 'number' && v >= 0) return v;
      // Legacy fallback
      const legacy = localStorage.getItem('he_surplus_pct');
      if (legacy) {
        const n = parseInt(legacy);
        if (Number.isFinite(n) && n >= 0) return n;
      }
    } catch {}
    return 10;
  });
  const [trainType, setTrainType] = useState<'strength' | 'cardio' | 'mixed' | 'hiit'>(
    (['strength', 'cardio', 'mixed', 'hiit'] as const).includes(_pf.trainType as any) ? _pf.trainType : 'strength',
  );
  const [trainIntensity, setTrainIntensity] = useState<'low' | 'medium' | 'high'>(
    (['low', 'medium', 'high'] as const).includes(_pf.trainIntensity as any) ? _pf.trainIntensity : 'medium',
  );
  // Этап 3 (Пробел-5): явный переключатель intra-workout (не жёстко 'high').
  // По умолчанию вкл.; доступен и для medium/low (движок сам гейтит по длительности ≥75 мин).
  const [intraWorkoutEnabled, setIntraWorkoutEnabled] = useState<boolean>(
    typeof _pf.intraWorkoutEnabled === 'boolean' ? _pf.intraWorkoutEnabled : true,
  );
  const [householdActivity, setHouseholdActivity] = useState<'sedentary' | 'light' | 'moderate' | 'active'>(
    (['sedentary', 'light', 'moderate', 'active'] as const).includes(_pf.householdActivity as any)
      ? _pf.householdActivity
      : 'light',
  );
  const [bodyFatPct, setBodyFatPct] = useState<number>(() => {
    // P1-fix: читаем из Profile (UnifiedSettings) через proxy
    try {
      const v = s?.personal?.bodyFat;
      if (typeof v === 'number' && v > 0) return v;
    } catch {}
    return 15;
  });
  const [sleepHours, setSleepHours] = useState<number>(() => {
    try {
      const v = s?.lifestyle?.sleepHours;
      if (typeof v === 'number' && v > 0) return v;
    } catch {}
    return 7;
  });
  const [sleepQuality, setSleepQuality] = useState<number>(() => {
    try {
      const v = (s as any)?.lifestyle?.sleepQuality;
      if (v === 'good') return 9;
      if (v === 'fair') return 6;
      if (v === 'poor') return 3;
    } catch {}
    return 7;
  });
  const [stressLevel, setStressLevel] = useState<number>(() => {
    try {
      const v = s?.lifestyle?.stressLevel;
      if (typeof v === 'number' && v > 0) return v;
    } catch {}
    return 5;
  });
  const [cyclePhase, setCyclePhase] = useState<'none' | 'follicular' | 'ovulation' | 'luteal' | 'menstrual'>(
    (['none', 'follicular', 'ovulation', 'luteal', 'menstrual'] as const).includes(_pf.cyclePhase as any)
      ? _pf.cyclePhase
      : 'none',
  );
  // P1-fix: читаем из UnifiedSettings (goals.bbCategory), а не из мёртвого he_bb_category
  const [bbCategory, setBBCategory] = useState<BBCategory>(() => {
    try {
      const v = (s as any)?.goals?.bbCategory as BBCategory;
      if (v) return v;
    } catch {}
    try {
      const legacy = localStorage.getItem('he_bb_category') as BBCategory;
      if (legacy) return legacy;
    } catch {}
    return 'none';
  });
  useEffect(() => {
    try {
      updateSection('goals', { bbCategory });
    } catch {}
  }, [bbCategory]);
  // ── Единая система тапера ББ: гидрация из профиля (bbPeakConfig) с legacy-fallback ──
  const [bbPrepConfig, setBBPrepConfigState] = useState<BBContestPrepConfig | null>(() => {
    try {
      const raw = (s as any)?.goals?.bbPeakConfig;
      if (raw) {
        const cfg = deserializeBBPrepConfig(raw);
        if (cfg) return cfg;
      }
      // Единый версионированный план (bbContestPrepPlan) без зеркала конфига: восстановить
      // конфиг из плана — иначе «Отключить тапер» не рендерится (bbPrepConfig === null),
      // но план остаётся активным и режет углеводы до пик-недельных (~300 г).
      const p = planFromStored((s as any)?.goals?.bbContestPrepPlan, null, (s as any)?.goals, (s as any)?.personal);
      if (p) return configFromPlan(p);
      return legacyConfigFromProfile((s as any)?.goals, (s as any)?.personal);
    } catch {
      return null;
    }
  });
  // 🏁 Единый версионированный план contest prep (goals.bbContestPrepPlan) — приоритет над конфигом:
  // покрывает подготовку/тапер/пик-неделю дневными целями (nutritionTargetsForPrepDate).
  const [bbPrepPlan, setBBPrepPlan] = useState<BBContestPrepPlan | null>(() => {
    try {
      return planFromStored(
        (s as any)?.goals?.bbContestPrepPlan,
        (s as any)?.goals?.bbPeakConfig,
        (s as any)?.goals,
        (s as any)?.personal,
      );
    } catch {
      return null;
    }
  });
  // FIX B7 (аудит 2026-10): ref-зеркала prep-плана/конфига.
  // `generatePlan` — обычная функция рендера, она замкнута на bbPrepPlan/bbPrepConfig.
  // Когда prep-конфиг сохраняется и план генерируется В ТОМ ЖЕ обработчике
  // (`applyBBPeakToPlan`: setBBPrepConfig(cfg) > generatePlan()), замыкание видит
  // СТАРЫЕ значения > первый клик «Применить тапер-план ББ» генерировал план без
  // prep-целей, и только второй клик давал правильный результат.
  // Через ref значение доступно немедленно, в том же тике.
  const bbPrepPlanRef = useRef<BBContestPrepPlan | null>(bbPrepPlan);
  const bbPrepConfigRef = useRef<BBContestPrepConfig | null>(bbPrepConfig);
  // Страховка: держим ref в актуальном состоянии при любых изменениях состояния
  // (миграция, внешние события he-bb-contest-prep-updated и т.д.).
  useEffect(() => {
    bbPrepPlanRef.current = bbPrepPlan;
  }, [bbPrepPlan]);
  useEffect(() => {
    bbPrepConfigRef.current = bbPrepConfig;
  }, [bbPrepConfig]);
  const setBBPrepConfig = (cfg: BBContestPrepConfig | null) => {
    if (!cfg) {
      bbPrepConfigRef.current = null;
      bbPrepPlanRef.current = null;
      setBBPrepConfigState(null);
      setBBPrepPlan(null);
      try {
        clearContestPrepEverywhere();
      } catch {}
      return;
    }
    // Единая запись: версионированный план + зеркало конфига + событие.
    // PRO-3 Э1/Э4: prepWeeks НЕ передаём (carry-over из плана: не откатываем 16 нед к 12);
    // недели тапера — из видимого пользователю cfg.weeksOut.
    try {
      const plan = saveContestPrepEverywhere(cfg, { source: 'planner', taperWeeks: cfg.weeksOut });
      if (plan) {
        bbPrepConfigRef.current = cfg;
        bbPrepPlanRef.current = plan;
        setBBPrepConfigState(cfg);
        setBBPrepPlan(plan);
        return;
      }
    } catch {}
    // fallback — старая логика, если сборка плана не удалась
    bbPrepConfigRef.current = cfg;
    bbPrepPlanRef.current = null;
    setBBPrepConfigState(cfg);
    setBBPrepPlan(null);
    try {
      updateSection('goals', { bbPeakConfig: serializeBBPrepConfig(cfg), peakWeek: true, peakShowDay: cfg.showDate });
    } catch {}
  };
  // B29 (аудит 2026-10): блок `peakWeekEnabled` / `peakWeekShowDay` удалён.
  // Значения были производными от `bbPrepConfig`, но их не читал ни один экран;
  // `setPeakWeekEnabled(true)` при этом молча ничего не делал. Сброс «тапера»
  // теперь делается напрямую через `setBBPrepConfig(null)`.
  // 🏁 Живая синхронизация: событие he-bb-contest-prep-updated из BB Auto / питания
  // (собран/изменён prep-план) → перечитать единый план из профиля.
  useEffect(() => {
    const onPrepUpdated = () => {
      try {
        const s2 = getProfile().settings as any;
        const p = planFromStored(s2?.goals?.bbContestPrepPlan, s2?.goals?.bbPeakConfig, s2?.goals, s2?.personal);
        if (p) {
          setBBPrepPlan(p);
          setBBPrepConfigState(configFromPlan(p));
        }
      } catch {
        /* ignore */
      }
    };
    window.addEventListener(CONTEST_PREP_UPDATED_EVENT as any, onPrepUpdated);
    window.addEventListener('he-bb-contest-prep-updated', onPrepUpdated);
    return () => {
      window.removeEventListener(CONTEST_PREP_UPDATED_EVENT as any, onPrepUpdated);
      window.removeEventListener('he-bb-contest-prep-updated', onPrepUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Однократная миграция: голый bbPeakConfig → версионированный план
  useEffect(() => {
    try {
      const migrated = migrateLegacyContestPrepIfNeeded({ prepWeeks: 12 });
      if (migrated) {
        setBBPrepPlan(migrated);
        setBBPrepConfigState(configFromPlan(migrated));
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 🗓 Годовой план (событие he-annual-training-plan-updated): живьё перечитываем
  // разметку блоков — для подсказки «неделя года = contest prep» при питании.
  const [annualPlan, setAnnualPlan] = useState<AnnualTrainingPlan | null>(null);
  useEffect(() => {
    const onAnnualUpdated = () => {
      try {
        setAnnualPlan(loadAnnualTrainingPlan());
      } catch {
        /* ignore */
      }
    };
    try {
      setAnnualPlan(loadAnnualTrainingPlan());
    } catch {
      /* ignore */
    }
    window.addEventListener('he-annual-training-plan-updated', onAnnualUpdated);
    return () => window.removeEventListener('he-annual-training-plan-updated', onAnnualUpdated);
  }, []);
  // Combat/Strength интеграция — слушаем he-combat-updated / he-strength-updated
  const [combatNutrition, setCombatNutrition] = useState<any>(null);
  useEffect(() => {
    const onCombatNutrition = () => {
      try {
        const raw =
          localStorage.getItem('he_combat_nutrition_payload') || localStorage.getItem('he_strength_nutrition_payload');
        if (raw) setCombatNutrition(JSON.parse(raw));
        else setCombatNutrition(null);
      } catch {
        setCombatNutrition(null);
      }
    };
    onCombatNutrition();
    window.addEventListener('he-combat-updated' as any, onCombatNutrition);
    window.addEventListener('he-strength-updated' as any, onCombatNutrition);
    return () => {
      window.removeEventListener('he-combat-updated' as any, onCombatNutrition);
      window.removeEventListener('he-strength-updated' as any, onCombatNutrition);
    };
  }, []);
  // п.18: активный блок года для сегодня (карточка «📍 текущий блок года» в UI плана).
  const annualPhase = useMemo(() => (annualPlan ? annualPlanPhaseForDate(annualPlan, isoToday()) : null), [annualPlan]);
  const applyBBPeakToPlan = (cfg: BBContestPrepConfig | null) => {
    if (!cfg) {
      try {
        clearContestPrepEverywhere();
      } catch {}
      // FIX button-audit: refs обнуляем ДО generatePlan ниже — иначе «✕ Отключить тапер»
      // перегенерировал день с прежними prep-целями (ref ещё держал старый план).
      bbPrepConfigRef.current = null;
      bbPrepPlanRef.current = null;
      setBBPrepConfigState(null);
      setBBPrepPlan(null);
    } else {
      setBBPrepConfig(cfg);
    }
    try {
      generatePlan(planDays as 1 | 3 | 7, undefined, selectedDayIndex);
      setPlanTab('plan');
    } catch {}
  };
  const applyCombatNutrition = () => {
    if (!combatNutrition) return;
    try {
      const cn: any = combatNutrition;
      // FIX stale-closure (button-audit): раньше setManual* шли в state, а generatePlan
      // вызывался setTimeout'ом — пользователь видел «применено», а день собирался по
      // прежним (авто) целям. Теперь цели передаются в генерацию явно.
      const _mt: { kcal?: number; protein?: number; fat?: number; carbs?: number } = {};
      if (cn.kcal) _mt.kcal = Math.round(cn.kcal);
      if (cn.proteinG) _mt.protein = Math.round(cn.proteinG);
      if (cn.fatG) _mt.fat = Math.round(cn.fatG);
      if (cn.carbsG) _mt.carbs = Math.round(cn.carbsG);
      if (_mt.kcal) setManualKcal(_mt.kcal);
      if (_mt.protein) setManualP(_mt.protein);
      if (_mt.fat) setManualF(_mt.fat);
      if (_mt.carbs) setManualC(_mt.carbs);
      setKbjuMode('manual');
      void generatePlan(planDays as 1 | 3 | 7, undefined, selectedDayIndex, {
        overrides: { manualTargets: _mt },
      });
      setPlanTab('plan');
    } catch {}
  };
  const [lifeStage, setLifeStage] = useState<LifeStage>(() => {
    try {
      const v = (s as any)?.goals?.lifeStage as LifeStage;
      if (v) return v;
    } catch {}
    try {
      const legacy = localStorage.getItem('he_life_stage') as LifeStage;
      if (legacy) return legacy;
    } catch {}
    return 'none';
  });
  useEffect(() => {
    try {
      updateSection('goals', { lifeStage });
    } catch {}
  }, [lifeStage]);
  const [sportMode, setSportMode] = useState<'strength' | 'hybrid' | 'endurance'>(() => {
    try {
      const v = localStorage.getItem('he_sport_mode');
      if (v === 'hybrid' || v === 'endurance' || v === 'strength') return v;
    } catch {}
    return 'strength';
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_sport_mode', sportMode);
    } catch {}
  }, [sportMode]);
  const [gutTrainingWeeks, setGutTrainingWeeks] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('he_gut_training_weeks'));
      if (Number.isFinite(n) && n >= 0 && n <= 12) return n;
    } catch {}
    return 0;
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_gut_training_weeks', String(gutTrainingWeeks));
    } catch {}
  }, [gutTrainingWeeks]);
  const [sweatRateLPerHr, setSweatRateLPerHr] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('he_sweat_rate_lph'));
      if (Number.isFinite(n) && n >= 0.4 && n <= 2.5) return n;
    } catch {}
    return 0.8;
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_sweat_rate_lph', String(sweatRateLPerHr));
    } catch {}
  }, [sweatRateLPerHr]);
  const [twoADay, setTwoADay] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_two_a_day') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_two_a_day', twoADay ? '1' : '0');
    } catch {}
  }, [twoADay]);
  const [glp1Mode, setGlp1Mode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_glp1_mode') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_glp1_mode', glp1Mode ? '1' : '0');
    } catch {}
  }, [glp1Mode]);
  const [irregularCycleOrOcp, setIrregularCycleOrOcp] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_irregular_cycle_ocp') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_irregular_cycle_ocp', irregularCycleOrOcp ? '1' : '0');
    } catch {}
  }, [irregularCycleOrOcp]);
  const [contestPrepPeakOverride, setContestPrepPeakOverride] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_contest_prep_peak_override') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_contest_prep_peak_override', contestPrepPeakOverride ? '1' : '0');
    } catch {}
  }, [contestPrepPeakOverride]);
  const [heavyTrainDay, setHeavyTrainDay] = useState<string>(
    typeof _pf.heavyTrainDay === 'string' && ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].includes(_pf.heavyTrainDay)
      ? _pf.heavyTrainDay
      : '',
  );
  const [weightAdaptMode, setWeightAdaptMode] = useState<boolean>(!!_pf.weightAdaptMode);
  const [weightLogWeek, setWeightLogWeek] = useState<number[]>([80, 80, 80]);
  const [expectedLossKgWeek, setExpectedLossKgWeek] = useState<number>(
    typeof _pf.expectedLossKgWeek === 'number' ? _pf.expectedLossKgWeek : 0.5,
  );
  const [showWeightAdaptModal, setShowWeightAdaptModal] = useState(false);
  const [weightLogEntries, setWeightLogEntries] = useState<{ date: string; weight: number; synthetic?: boolean }[]>(
    () => {
      try {
        const canonical = getWeightLog();
        const savedEntries = JSON.parse(localStorage.getItem('he_weight_log_entries') || 'null');
        const byDate = new Map<string, { weight: number; synthetic?: boolean }>();
        if (Array.isArray(savedEntries)) {
          for (const e of savedEntries) {
            const w = Number(e?.weight);
            if (e?.date && Number.isFinite(w) && w > 0)
              byDate.set(e.date, { weight: w, synthetic: e?.synthetic === true });
          }
        }
        for (const e of canonical) {
          if (e?.date && Number.isFinite(e.weight) && e.weight > 0) byDate.set(e.date, { weight: e.weight });
        }
        const merged = [...byDate.entries()]
          .map(([date, v]) => ({ date, weight: v.weight, ...(v.synthetic ? { synthetic: true } : {}) }))
          .sort((a, b) => a.date.localeCompare(b.date));
        if (merged.length > 0) return merged;
      } catch {}
      const e: { date: string; weight: number; synthetic?: boolean }[] = [];
      // P2-фикс: сид из текущего веса пользователя (раньше всегда 80 кг — 95-кг атлет
      // видел чужой baseline в «Адаптации веса»).
      // P1-фикс: сид помечен synthetic — фальшивые замеры НЕ пишутся в канонический
      // лог «Профиль → Вес» (раньше при простом открытии планировщика в профиль
      // уезжали 3 записи текущего веса, и этот «факт» двигал калорийность).
      const _seedW = Number.isFinite(weight) && weight > 0 ? weight : 80;
      for (let i = 0; i < 3; i++) {
        const d = new Date();
        d.setDate(d.getDate() - (2 - i));
        e.push({ date: localIsoDate(d), weight: _seedW, synthetic: true });
      }
      return e;
    },
  );
  const [weightLogPeriod, setWeightLogPeriod] = useState<string>(
    typeof _pf.weightLogPeriod === 'string' ? _pf.weightLogPeriod : 'every3',
  );
  useEffect(() => {
    try {
      // Канонический лог: обновляем weight у существующих записей, добавляем недостающие
      const log = getWeightLog();
      const byDate = new Map(log.map((e) => [e.date, e]));
      for (const e of weightLogEntries) {
        if (!e?.date || !Number.isFinite(e.weight) || e.weight <= 0) continue;
        if ((e as any).synthetic) continue; // сиды периода/заглушки не трогают канонический лог
        const existing = byDate.get(e.date);
        if (existing) {
          if (existing.weight !== e.weight) existing.weight = e.weight;
        } else {
          byDate.set(e.date, { date: e.date, weight: e.weight });
        }
      }
      saveWeightLog([...byDate.values()]);
      // Legacy-зеркало для обратной совместимости (пометка synthetic сохраняется,
      // иначе при следующем маунте сид стал бы «настоящим» замером)
      localStorage.setItem('he_weight_log_entries', JSON.stringify(weightLogEntries));
    } catch {}
    // FIX B17 (аудит 2026-10): в адаптацию уходят только РЕАЛЬНЫЕ замеры пользователя
    // (синтетический сид веса больше не двигает калорийность).
    setWeightLogWeek(realWeightSeries(weightLogEntries));
  }, [weightLogEntries]);
  const [metabolicAdaptEnabled, setMetabolicAdaptEnabled] = useState<boolean>(!!_pf.metabolicAdaptEnabled);
  const [metabolicAdaptPct, setMetabolicAdaptPct] = useState<number>(
    typeof _pf.metabolicAdaptPct === 'number' ? _pf.metabolicAdaptPct : 10,
  );
  // P1-fix: manualGPerKg инициализируется из Profile (UnifiedSettings.nutrition.manualGPerKgSplit) + legacy
  const [manualGPerKg, setManualGPerKg] = useState<Record<string, number>>(() => {
    const norm = (o: any): Record<string, number> => ({
      protein: typeof o?.protein === 'number' && !isNaN(o.protein) ? o.protein : 0,
      fat: typeof o?.fat === 'number' && !isNaN(o.fat) ? o.fat : 0,
      carbs: typeof o?.carbs === 'number' && !isNaN(o.carbs) ? o.carbs : 0,
    });
    try {
      const v = (s as any)?.nutrition?.manualGPerKgSplit;
      if (v && typeof v === 'object') return norm(v);
    } catch {}
    try {
      // Миграция: старые сохранения ошибочно писали объект в numeric proteinPerKg.
      const pp = (s as any)?.nutrition?.proteinPerKg;
      if (pp && typeof pp === 'object' && !Array.isArray(pp)) return norm(pp);
    } catch {}
    try {
      const v = JSON.parse(localStorage.getItem('he_manual_g_per_kg') || 'null');
      if (v && typeof v === 'object' && !Array.isArray(v)) return norm(v);
    } catch {}
    return { protein: 0, fat: 0, carbs: 0 };
  });
  const [monthPlanMode, setMonthPlanMode] = useState(() => {
    try {
      return localStorage.getItem('he_plan_month_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [monthPlan, setMonthPlan] = useState<any[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_plan_month') || '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });
  // P0-месяц: зеркало monthPlan в ref. После async-генерации месяца нельзя читать
  // monthPlan из замыкания (stale — массив ДО setMonthPlan([])), иначе на экране
  // остаётся старая/чужая неделя 0. Чтение всегда идёт через ref.
  const monthPlanRef = useRef<any[]>(monthPlan);
  useEffect(() => {
    monthPlanRef.current = monthPlan;
  }, [monthPlan]);
  /** Загрузить неделю месяца в weekPlan (для вида «неделя» поверх месяца). */
  const loadMonthWeekIntoPlan = (wi: number) => {
    const w = monthPlanRef.current[wi];
    if (w?.days?.length) {
      setWeekPlan(w);
      return true;
    }
    return false;
  };
  const [selectedWeek, setSelectedWeek] = useState<number>(() => {
    // FIX button-audit: номер недели месяца персистится. Раньше monthPlan/weekPlan/monthPlanMode
    // сохранялись, а selectedWeek — нет: после перезагрузки заголовок и вкладки говорили
    // «Неделя 1», хотя в weekPlan лежала неделя 3 («Неделя vs план» считала чужую неделю).
    const v = (_pf as any).selectedWeek;
    return typeof v === 'number' && v >= 0 && v <= 3 ? v : 0;
  });
  useEffect(() => {
    writePlannerPrefsPatch({ selectedWeek });
  }, [selectedWeek]);
  // E4-sync: эффект объявлен НИЖЕ (после weekPlan/weekEditDay — TDZ-guard).
  const [goal, setGoal] = useState<GoalId>(
    ((s?.goals?.primaryGoal || s?.training?.primaryGoal) as GoalId) || 'maintenance',
  );
  const [phase, setPhase] = useState<PhaseId>(
    _pf.phase && (GOALS.some((g) => g.id === _pf.phase) || PHASES.some((p) => p.id === _pf.phase))
      ? (_pf.phase as PhaseId)
      : 'course',
  );
  // Эпик 2: авто-цель НЕ выводится из фазы (фаза — фарма-контекст, не цель).
  // Рекомендация — из профиля (primaryGoal) либо нейтральная.
  const profilePrimaryGoal = ((s?.goals?.primaryGoal || s?.training?.primaryGoal) as GoalId) || 'maintenance';
  const autoGoal: GoalId = profilePrimaryGoal !== 'maintenance' ? profilePrimaryGoal : 'maintenance';
  const [goalUserSet, setGoalUserSet] = useState(false);
  // FIX 1.2: авто-цель применяется ТОЛЬКО если пользователь явно не выбрал цель
  // И в профиле нет не-нейтральной первичной цели (иначе goal = primaryGoal из профиля).
  useEffect(() => {
    if (goalUserSet) return;
    if (profilePrimaryGoal && profilePrimaryGoal !== 'maintenance') return;
    setGoal(autoGoal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, autoGoal, goalUserSet, profilePrimaryGoal]);

  // P1-фикс: препараты planning-экрана не персистились (grep he_planner_injections → 0).
  // После перезагрузки оставались только препараты курса профиля, а ручной ввод
  // (инсулиновые окна, фарма-надстройка белка, 💉 Совместимость) молча обнулялся.
  // Теперь: persist he_planner_injections + слияние с курсом по стабильному id
  // (`course_<substanceId>` — раньше суффикс Date.now() ломал дедуп).
  const _readSavedInjections = (): DrugInjection[] => {
    try {
      const v = JSON.parse(localStorage.getItem('he_planner_injections') || '[]');
      if (!Array.isArray(v)) return [];
      return v
        .filter((x: any) => x && typeof x.name === 'string' && x.name.length > 0)
        .map((x: any) => ({
          ...x,
          id: typeof x.id === 'string' && x.id ? x.id : `inj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        }));
    } catch {
      return [];
    }
  };
  const [injections, setInjections] = useState<DrugInjection[]>(() => {
    const _saved = _readSavedInjections();
    if (courseEntries.length > 0) {
      const _course = courseEntries.map((ce) => {
        const substance = PHARMA_DB[ce.substanceId];
        const name = substance?.name || ce.substanceId || ce.name || 'Препарат';
        const halfLife = substance?.pk?.halfLifeHours || 24;
        let type = 'другое';
        let esterType: 'rapid' | 'short' | 'long' | 'none' = 'none';
        if (substance?.class === 'insulin') {
          type = 'инсулин';
          if (halfLife < 2) esterType = 'rapid';
          else if (halfLife <= 8) esterType = 'short';
          else esterType = 'long';
        } else if (
          substance?.id?.includes('ghrp') ||
          substance?.id?.includes('cjc') ||
          substance?.id?.includes('sermorelin') ||
          substance?.id?.includes('somatrop') ||
          substance?.id?.includes('hgh') ||
          substance?.id === 'gh' ||
          substance?.class === 'hgh' ||
          substance?.class === 'peptide_ghrh' ||
          substance?.class === 'peptide_ghrp'
        ) {
          type = 'ГР';
          esterType = 'short';
        } else if (substance?.id?.includes('igf1') || substance?.id?.includes('mgf')) {
          type = 'ИФР-1';
          esterType = 'short';
        } else if (substance?.class === 'glp1') {
          type = 'семаглутид';
          esterType = 'long';
        } else if (substance?.id?.includes('bpc') || substance?.id?.includes('tb500')) {
          type = 'пептид';
          esterType = 'none';
        } else if (
          (substance?.class &&
            [
              'testosterone',
              'trenbolone',
              'nandrolone',
              'boldenone',
              'primobolan',
              'drostanolone',
              'oral_aas',
              'sarm',
            ].includes(substance.class)) ||
          /dianabol|dbol|methand|anadrol|oxymeth|turinabol|tbol|winstrol|stan|anavar|oxan|superdrol|sdrol/i.test(
            String(substance?.id || ''),
          )
        ) {
          type = 'ААС';
          const isOral =
            (Array.isArray(substance?.route)
              ? substance.route.includes('oral' as any)
              : String(substance?.route || '') === 'oral') ||
            /dianabol|dbol|methand|anadrol|oxymeth|turinabol|tbol|winstrol|stan|anavar|oxan|superdrol|sdrol/i.test(
              String(substance?.id || ''),
            );
          const esters = substance?.esters || [];
          if (isOral) esterType = 'short';
          else if (esters.length > 0 && (halfLife > 72 || esters.some((e: string) => /enan|cyp|dec|undec/i.test(e))))
            esterType = 'long';
          else esterType = 'short';
          if (esters.some((e: string) => ['propionate', 'acetate', 'phenylpropionate'].includes(e)))
            esterType = 'short';
          else if (esters.some((e: string) => ['enanthate', 'cypionate'].includes(e))) esterType = 'long';
          else esterType = 'long';
        }
        return {
          id: `course_${ce.substanceId}`,
          name,
          time: type === 'инсулин' ? (esterType === 'long' ? '22:00' : '08:00') : '08:00',
          dose: ce.doseValue || 10,
          unit: ce.doseUnit || 'mg',
          type,
          esterType,
          halfLifeHours: halfLife,
          trainLinked: false,
          trainTiming: 'before' as 'before' | 'after' | 'both' | 'none',
        };
      });
      const _ids = new Set(_course.map((x) => x.id));
      return [..._course, ..._saved.filter((x) => !_ids.has(x.id))];
    }
    return _saved;
  });
  useEffect(() => {
    try {
      safeWriteJSON('he_planner_injections', injections);
    } catch {}
  }, [injections]);

  const [injName, setInjName] = useState('');
  const [injTime, setInjTime] = useState('08:00');
  const [injDose, setInjDose] = useState(10);
  const [injUnit, setInjUnit] = useState('mg');
  const [injType, setInjType] = useState('инсулин');
  const [injEster, setInjEster] = useState<'rapid' | 'short' | 'long' | 'none'>('none');
  // FIX train-bind: график тренировок персистится в he_train_bind и читается при старте
  // (раньше linkToTraining/trainStart/trainEnd/trainingDays сбрасывались при перезагрузке).
  const _trainBindRef = useRef<TrainSchedule | null>(null);
  if (_trainBindRef.current === null) {
    _trainBindRef.current = (() => {
      try {
        const v = JSON.parse(localStorage.getItem('he_train_bind') || 'null');
        if (v && typeof v === 'object') return normalizeTrainSchedule(v);
      } catch {}
      try {
        const sch = (getProfile().settings as any)?.training?.schedule;
        if (sch && typeof sch === 'object') return normalizeTrainSchedule(sch);
      } catch {}
      return DEFAULT_TRAIN_SCHEDULE;
    })();
  }
  const _trainBindInit = _trainBindRef.current;
  const [trainStart, setTrainStart] = useState(_trainBindInit.startTime);
  const [trainEnd, setTrainEnd] = useState(_trainBindInit.endTime);
  const [linkToTraining, setLinkToTraining] = useState(_trainBindInit.enabled);
  const [trainScheduleType, setTrainScheduleType] = useState<TrainScheduleType>(_trainBindInit.scheduleType);
  const [trainPattern, setTrainPattern] = useState<{ work: number; off: number }>({ ..._trainBindInit.pattern });
  // FIX train-bind: trainingDays должен быть объявлен ДО calcTargets (TDZ fix — был после, давал TS2448)
  const [trainingDays, setTrainingDays] = useState<boolean[]>([..._trainBindInit.weeklyDays]);
  // FIX train-bind: персист графика тренировок (создаётся ПОСЛЕ объявления trainingDays)
  useEffect(() => {
    try {
      safeWriteJSON(
        'he_train_bind',
        buildTrainSchedule(linkToTraining, trainStart, trainEnd, trainingDays, trainScheduleType, trainPattern),
      );
    } catch {}
  }, [linkToTraining, trainStart, trainEnd, trainingDays, trainScheduleType, trainPattern]);
  // FIX train-bind: единая функция «тренировочный день?» для всех режимов графика.
  const isTrainDay = (offset: number): boolean =>
    linkToTraining &&
    isTrainingDayFor(
      buildTrainSchedule(linkToTraining, trainStart, trainEnd, trainingDays, trainScheduleType, trainPattern),
      offset,
    );
  const DAY_LABELS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const injectDrugTypes = [
    'инсулин',
    'ГР',
    'ИФР-1',
    'MGF',
    'IGF-1 DES',
    'IGF-1 LR3',
    'HMG',
    'HCG',
    'GHRP',
    'CJC',
    'BPC-157',
    'TB-500',
    'меланотан',
    'семаглутид',
    'тирзепатид',
    'другое',
  ];

  // FIX: manual KBJU + kbjuMode теперь инициализируются из localStorage и персистятся.
  // P1-fix: manualKcal/P/F/C из Profile (UnifiedSettings.nutrition.manualTargets) + legacy.
  // P0-фикс (Этап 1): kbjuMode объявлен ДО calcTargets — computePlannerTargets применяет
  // manualGPerKg только в ручном режиме, поэтому режим должен быть виден в useMemo.
  const [kbjuMode, setKbjuMode] = useState<'auto' | 'manual' | 'profile'>(() => {
    // P1-fix: читаем из Profile (UnifiedSettings.nutrition.kbjuMode)
    // FIX: если в профиле есть ручные цели КБЖУ, но режим не помечен 'manual'
    // (миграция/старые сохранения/MetabolicHub), включаем ручной режим автоматически —
    // иначе manualTargets молча игнорируются планировщиком.
    const _hasManualTargets = (mt: any) =>
      !!mt && [mt.kcal, mt.protein, mt.fat, mt.carbs].some((x: any) => typeof x === 'number' && x > 0);
    try {
      const v = (s as any)?.nutrition?.kbjuMode;
      const mt = (s as any)?.nutrition?.manualTargets;
      if (v === 'manual' || v === 'profile') return v;
      // A2-fix (2026-10-18): явный 'auto' приоритетнее просроченных manualTargets —
      // иначе после переключения в auto режим силой возвращался в manual при каждой
      // перезагрузке (saveToProfile оставлял старый manualTargets в профиле).
      if (v === 'auto') return 'auto';
      if (_hasManualTargets(mt)) return 'manual'; // миграция/старые сохранения без режима
    } catch {}
    try {
      const v = localStorage.getItem('he_kbju_mode');
      const hasManualLocal =
        ['he_manual_kcal', 'he_manual_p', 'he_manual_f', 'he_manual_c'].some((k) => {
          try {
            const x = localStorage.getItem(k);
            return x !== null && Number(x) > 0;
          } catch {
            return false;
          }
        }) ||
        (() => {
          try {
            const g = JSON.parse(localStorage.getItem('he_manual_g_per_kg') || 'null');
            return !!(g && (g.protein > 0 || g.fat > 0 || g.carbs > 0));
          } catch {
            return false;
          }
        })();
      if (v === 'manual' || v === 'profile') return v;
      // A2-fix (2026-10-18): явный 'auto' приоритетнее остатков he_manual_* —
      // иначе пользователь не мог навсегда выйти из manual после одной записи
      // (инсулин-подсказка A3 писала he_manual_kcal и в auto-режиме).
      if (v === 'auto') return 'auto';
      if (hasManualLocal) return 'manual';
    } catch {}
    return 'auto';
  });

  const [plannerMode, setPlannerMode] = useState<PlannerMode>(() => {
    try {
      const value = localStorage.getItem('he_planner_mode');
      return value === 'simple' || value === 'minimal' || value === 'pro' ? value : 'pro';
    } catch {
      return 'pro';
    }
  });
  const calcTargets = useMemo(() => {
    try {
      const _localWorkoutsPerWeek = (() => {
        if (linkToTraining)
          return weeklyTrainingCount(
            buildTrainSchedule(linkToTraining, trainStart, trainEnd, trainingDays, trainScheduleType, trainPattern),
          );
        const profileDays = Number((s as any)?.training?.daysPerWeek);
        // P2-фикс: 0 тренировок больше не превращается в 3 (завышал PAL/TDEE). NaN → 3.
        return Number.isFinite(profileDays) && profileDays >= 0 ? Math.round(profileDays) : 3;
      })();
      const _localAvgMinutes = (() => {
        try {
          const v = (s as any)?.training?.minutesPerSession || (s as any)?.avgWorkoutMinutes;
          return typeof v === 'number' && v > 0 ? v : 60;
        } catch {
          return 60;
        }
      })();
      return computePlannerTargets({
        weightKg: weight,
        heightCm: height,
        age,
        sex,
        goal,
        phase: plannerMode === 'pro' ? phase : 'maintenance',
        bodyFatPct,
        workoutsPerWeek: _localWorkoutsPerWeek,
        avgWorkoutMinutes: _localAvgMinutes,
        dailySteps,
        householdActivity,
        trainType,
        trainIntensity,
        surplusPct,
        injections:
          plannerMode === 'pro' ? injections.map((i) => ({ type: i.type, dose: i.dose, esterType: i.esterType })) : [],
        weightAdaptMode,
        weightLogWeek,
        weightLogPeriod,
        expectedLossKgWeek,
        metabolicAdaptEnabled,
        metabolicAdaptPct,
        manualGPerKg: {
          protein: manualGPerKg.protein || 0,
          fat: manualGPerKg.fat || 0,
          carbs: manualGPerKg.carbs || 0,
        },
        kbjuMode,
        lifeStage,
        glp1Mode: plannerMode === 'pro' ? glp1Mode : false,
        contestPrepPeakOverride: plannerMode === 'pro' ? contestPrepPeakOverride : false,
      });
    } catch {
      return { bmr: 0, tdee: 0, kcal: 2500, protein: 160, fats: 70, carbs: 300, adjustment: 0 };
    }
  }, [
    weight,
    height,
    age,
    sex,
    goal,
    trainingDays,
    linkToTraining,
    trainStart,
    trainEnd,
    trainScheduleType,
    trainPattern,
    s?.training?.daysPerWeek,
    s?.training?.minutesPerSession,
    injections,
    phase,
    plannerMode,
    bodyFatPct,
    weightAdaptMode,
    weightLogWeek,
    weightLogPeriod,
    expectedLossKgWeek,
    metabolicAdaptEnabled,
    metabolicAdaptPct,
    manualGPerKg,
    kbjuMode,
    dailySteps,
    householdActivity,
    trainType,
    trainIntensity,
    surplusPct,
    lifeStage,
    glp1Mode,
    contestPrepPeakOverride,
  ]);

  // FIX: manual KBJU + kbjuMode теперь инициализируются из localStorage и персистятся.
  // Раньше при перезагрузке страницы все ручные цели КБЖУ сбрасывались на null, а режим — на 'auto'.
  // P1-fix: manualKcal/P/F/C из Profile (UnifiedSettings.nutrition.manualTargets) + legacy
  const [manualKcal, setManualKcal] = useState<number | null>(() => {
    try {
      const v = (s as any)?.nutrition?.manualTargets?.kcal;
      if (typeof v === 'number' && v > 0) return v;
    } catch {}
    try {
      const v = localStorage.getItem('he_manual_kcal');
      return v !== null ? Number(v) : null;
    } catch {
      return null;
    }
  });
  const [manualP, setManualP] = useState<number | null>(() => {
    try {
      const v = (s as any)?.nutrition?.manualTargets?.protein;
      if (typeof v === 'number' && v > 0) return v;
    } catch {}
    try {
      const v = localStorage.getItem('he_manual_p');
      return v !== null ? Number(v) : null;
    } catch {
      return null;
    }
  });
  const [manualF, setManualF] = useState<number | null>(() => {
    try {
      const v = (s as any)?.nutrition?.manualTargets?.fat;
      if (typeof v === 'number' && v > 0) return v;
    } catch {}
    try {
      const v = localStorage.getItem('he_manual_f');
      return v !== null ? Number(v) : null;
    } catch {
      return null;
    }
  });
  const [manualC, setManualC] = useState<number | null>(() => {
    try {
      const v = (s as any)?.nutrition?.manualTargets?.carbs;
      if (typeof v === 'number' && v > 0) return v;
    } catch {}
    try {
      const v = localStorage.getItem('he_manual_c');
      return v !== null ? Number(v) : null;
    } catch {
      return null;
    }
  });
  const profileTargets = useMemo(() => {
    // P1-fix: replaced legacy calcNutrition (which ignored phase/course/weight-adapt)
    // with computePlannerTargets using neutral settings (maintenance phase, no
    // injections, no adaptations) so "profile" mode gives the raw profile-based
    // TDEE+macros without the planner's phase/course modifiers. This eliminates
    // the duplicate TDEE calculation that diverged from calcTargets.
    try {
      return computePlannerTargets({
        weightKg: s?.personal?.weight || weight,
        heightCm: s?.personal?.height || height,
        age: s?.personal?.age || age,
        sex: s?.personal?.sex || sex,
        goal: 'maintenance',
        phase: 'maintenance',
        bodyFatPct,
        workoutsPerWeek: (() => {
          const d = Number(s?.training?.daysPerWeek);
          return Number.isFinite(d) && d >= 0 ? d : 3;
        })(),
        avgWorkoutMinutes: s?.training?.minutesPerSession || 60,
        dailySteps,
        householdActivity,
        trainType,
        trainIntensity,
        surplusPct: 10,
        injections: [],
        weightAdaptMode: false,
        weightLogWeek: [],
        expectedLossKgWeek: 0,
        metabolicAdaptEnabled: false,
        metabolicAdaptPct: 0,
        manualGPerKg: { protein: 0, fat: 0, carbs: 0 },
        lifeStage,
      });
    } catch {
      return { bmr: 0, tdee: 0, kcal: 2500, protein: 160, fats: 70, carbs: 300, adjustment: 0 };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    s?.personal?.weight,
    s?.personal?.height,
    s?.personal?.age,
    s?.personal?.sex,
    s?.training?.daysPerWeek,
    s?.training?.minutesPerSession,
    bodyFatPct,
    dailySteps,
    householdActivity,
    trainType,
    trainIntensity,
    lifeStage,
  ]);

  // Эпик 3: белок-пресет (г/кг) — единственный «уровень белка»; legacy nutrLevel
  // (ложный множитель «план на N% больше») удалён полностью.
  // Диапазон 1.8–2.4 г/кг; legacy 'max' (2.6 г/кг, снят из UI) нормализуется в 'enhanced' (2.4),
  // чтобы старые сохранения не продолжали молча давать 2.6 г/кг. Выше 2.4 — ручной режим КБЖУ.
  const _PROTEIN_PRESET_IDS = ['base', 'medium', 'enhanced'] as const;
  const _legacyProteinPreset = (['base', 'medium', 'enhanced', 'max'] as const).includes(
    (_pf as any).proteinPreset as any,
  )
    ? (_pf as any).proteinPreset
    : (['base', 'medium', 'enhanced', 'max'] as const).includes(_pf.nutrLevel as any)
      ? _pf.nutrLevel
      : 'base';
  const [proteinPreset, setProteinPreset] = useState<NutritionLevel>(
    (_PROTEIN_PRESET_IDS as readonly string[]).includes(_legacyProteinPreset as string)
      ? (_legacyProteinPreset as NutritionLevel)
      : 'enhanced',
  );
  const _proteinGPerKg = PROTEIN_PRESETS.find((p) => p.id === proteinPreset)?.gPerKg || 2.0;
  // P1-9: «Снять потолок» — явный оверрайд диетологического потолка углей г/кг
  // (движок получает carbCapGPerKg: 0 = «без потолка»; UI-warning скрывается).
  // Объявлен ДО dayTargets: цель дня читает флаг, иначе TDZ на первом рендере.
  const [carbCapOverride, setCarbCapOverrideState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_planner_cap_override') === '1';
    } catch {
      return false;
    }
  });
  const setCarbCapOverride = (v: boolean) => {
    setCarbCapOverrideState(v);
    try {
      localStorage.setItem('he_planner_cap_override', v ? '1' : '0');
    } catch {}
  };
  // B33: синхронизация флага между вкладками/экранами. Без подписки на `storage`
  // состояние оставалось бы снятым до перезагрузки при правке из другой вкладки.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'he_planner_cap_override') return;
      setCarbCapOverrideState(e.newValue === '1');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // T1-B: адаптивная поправка калоража (±500 ккал) для авто-режима без переключения в manual
  const [adaptiveKcalOffset, setAdaptiveKcalOffsetState] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('he_adaptive_kcal_offset');
      const n = Number(raw);
      return Number.isFinite(n) ? Math.max(-500, Math.min(500, Math.round(n))) : 0;
    } catch {
      return 0;
    }
  });
  const adaptiveKcalOffsetRef = useRef(adaptiveKcalOffset);
  useEffect(() => {
    adaptiveKcalOffsetRef.current = adaptiveKcalOffset;
  }, [adaptiveKcalOffset]);
  const setAdaptiveKcalOffset = useCallback((v: number) => {
    const clamped = Math.max(-500, Math.min(500, Math.round(Number(v) || 0)));
    adaptiveKcalOffsetRef.current = clamped;
    setAdaptiveKcalOffsetState(clamped);
    try {
      localStorage.setItem('he_adaptive_kcal_offset', String(clamped));
    } catch {}
  }, []);

  type PeakVisualSyncState = {
    visual: 'flat' | 'spill' | 'full';
    deltaCarbsG: number;
    waterDeltaMl: number;
    sodiumDeltaMg: number;
    date: string;
    planId?: string;
    at?: string;
  };
  const readPeakVisualSync = (): PeakVisualSyncState | null => {
    try {
      const raw = localStorage.getItem('he_peak_visual_sync_v1');
      if (!raw) return null;
      const j = JSON.parse(raw);
      return j && typeof j === 'object' && typeof j.date === 'string' ? (j as PeakVisualSyncState) : null;
    } catch {
      return null;
    }
  };
  const [peakVisualSync, setPeakVisualSync] = useState<PeakVisualSyncState | null>(() => readPeakVisualSync());
  const peakVisualSyncRef = useRef<PeakVisualSyncState | null>(peakVisualSync);
  useEffect(() => {
    peakVisualSyncRef.current = peakVisualSync;
  }, [peakVisualSync]);

  // Эпик A (NUTRITION-PLANNER-QUALITY-PLAN): фактические цели дня — единая чистая функция
  // buildDayTargets (planner-day-targets.ts). Наука (TDEE→surplus→фаза→фарма→weight-adapt→
  // metabolic→female gate) задаёт КАЛОРАЖ, пресет белка — оверрайд, угли — остаток до цели.
  // effectiveP/F/C/Kcal сохраняют прежние имена (100+ потребителей).
  const [budget, setBudget] = useState<BudgetLevel>(
    (['low', 'medium', 'max', 'enhanced'] as const).includes(_pf.budget as any)
      ? _pf.budget === 'enhanced'
        ? 'max'
        : _pf.budget
      : 'medium',
  );
  // Эпик 3: стиль питания (planType) — реальные макро-профили keto/highcarb в целях дня.
  const [planType, setPlanType] = useState<PlanType>(
    (['classic', 'keto', 'highcarb', 'mediterranean', 'vegetarian'] as const).includes(_pf.planType as any)
      ? _pf.planType
      : 'classic',
  );
  const [variety, setVariety] = useState<'minimal' | 'medium' | 'max'>(
    (['minimal', 'medium', 'max'] as const).includes(_pf.variety as any) ? _pf.variety : 'max',
  );
  // P1-фикс: базальный инсулин (Лантус, esterType 'long'/'none') больше НЕ считает
  // гликемический пол 10 г/ЕД — болюсы покрывают прием пищи, базал нет. Раньше пол
  // давался на ВСЮ дозу (напр. 30 ЕД базала → 300 г углей при сушке). Совпадает с
  // фильтром planner-targets.ts:332 (два файла - один кап).
  const _insulinUnits = (injections || [])
    .filter(
      (i: any) =>
        String(i?.type || '')
          .toLowerCase()
          .includes('инсулин') &&
        !!i?.esterType &&
        i.esterType !== 'long' &&
        i.esterType !== 'none',
    )
    .reduce((s: number, i: any) => s + (Number(i?.dose) || 0), 0);
  // P1-фикс: фарма-надбавка белка (ААС +0.3 г/кг, GLP-1 +0.2 г/кг) — раньше считалась в
  // computePlannerTargets, но auto-день её игнорировал. Прокидываем в buildDayTargets явно.
  const _pharmaProteinBoostG =
    plannerMode !== 'pro'
      ? 0
      : weight *
        (((injections || []).some((i: any) =>
          /аас|aas|тестостер|тренбол|нандролон|болденон|примоболан|мастерон|оксандролон|станозолол|турик/i.test(
            String(i?.type || ''),
          ),
        )
          ? 0.3
          : 0) +
          ((injections || []).some((i: any) =>
            /семаглутид|тирзепатид|ретатрутид|glp/i.test(String(i?.type || '')),
          )
            ? 0.2
            : 0));
  const _hasGLPFatCap =
    plannerMode === 'pro' &&
    (injections || []).some((i: any) => /семаглутид|тирзепатид|ретатрутид|glp/i.test(String(i?.type || '')));
  // P1-тренировки: объём недели берём из ФАКТИЧЕСКОГО расписания (weeklyTrainingCount
  // учитывает eod/pattern/дни недели), а не из `trainingDays.filter(Boolean).length`
  // (это массив 7 флагов, игнорирующий тип расписания). При выключенной привязке
  // к тренировкам объём = 0: углеводы не должны расти «за счёт тренировок».
  const _trainVolMin = (() => {
    try {
      if (!linkToTraining) return 0;
      const sched = buildTrainSchedule(
        linkToTraining,
        trainStart,
        trainEnd,
        trainingDays,
        trainScheduleType,
        trainPattern,
      );
      return weeklyTrainingCount(sched) * ((s as any)?.training?.minutesPerSession || 60);
    } catch {
      return 0;
    }
  })();
  const buildTargetsForOffset = (offsetKcal: number) => {
    const _effOffset = kbjuMode === 'auto' ? Math.max(-500, Math.min(500, Math.round(Number(offsetKcal) || 0))) : 0;
    const _adjCalcTargets =
      _effOffset !== 0
        ? { ...calcTargets, kcal: Math.max(1200, Math.round((calcTargets.kcal || 0) + _effOffset)) }
        : calcTargets;
    const res = buildDayTargets({
      weightKg: weight,
      // FIX (аудит PLN-25, ревью): пресет белка — Pro-карточка; вне Pro
      // используем нейтральные 1.8 г/кг, а не скрытый выбор пользователя.
      presetGPerKg: plannerMode === 'pro' ? _proteinGPerKg : 1.8,
      fatFloorGPerKg: 0.8,
      kbjuMode,
      manual: {
        kcal: manualKcal,
        p: manualP,
        f: manualF,
        c: manualC,
        gPerKg: { protein: manualGPerKg.protein || 0, fat: manualGPerKg.fat || 0, carbs: manualGPerKg.carbs || 0 },
      },
      calcTargets: _adjCalcTargets,
      profileTargets,
      goal,
      trainingVolumeMinPerWeek: _trainVolMin,
      budget: plannerMode === 'minimal' ? 'low' : plannerMode === 'simple' ? 'medium' : budget,
      insulinTotalUnits: plannerMode === 'pro' ? _insulinUnits : 0,
      dietStyle: plannerMode === 'pro' ? planType : 'classic',
      // P1-9 «Снять потолок»: кнопка в UI меняла только подпись — цель дня считалась
      // с потолком г/кг. 0 = без потолка (контракт computeDieteticCarbTarget).
      carbCapGPerKg: carbCapOverride ? 0 : undefined,
      pharmaProteinBoostG: _pharmaProteinBoostG,
      lifeStage: sex === 'female' ? lifeStage : 'none',
      glpFatCap: _hasGLPFatCap,
    });
    if (_effOffset !== 0) {
      res.breakdown = [
        ...res.breakdown,
        `Адаптация калоража: ${_effOffset > 0 ? '+' : ''}${_effOffset} ккал/день (авто-режим)`,
      ];
    }
    return res;
  };
  const dayTargets = useMemo(
    () => buildTargetsForOffset(adaptiveKcalOffset),
    [
      weight,
      _proteinGPerKg,
      plannerMode,
      kbjuMode,
      manualKcal,
      manualP,
      manualF,
      manualC,
      manualGPerKg,
      calcTargets,
      profileTargets,
      goal,
      _trainVolMin,
      budget,
      plannerMode,
      _insulinUnits,
      _pharmaProteinBoostG,
      _hasGLPFatCap,
      lifeStage,
      sex,
      planType,
      carbCapOverride,
      adaptiveKcalOffset,
    ],
  );
  const dayTargetsBreakdown: string[] = [...dayTargets.breakdown];
  // Ф4.25: читаем заметку ББ-плана (he_bb_nutrition_note) — калораж + трен-дни для
  // циклирования углеводов. Применяется только если есть данные (no-op иначе).
  // Перечитывается на событии planner-apply (кнопка «🍽 В планировщик питания»), фокусе и
  // возврате на вкладку — чтобы заметка подхватывалась даже при уже смонтированном экране.
  const [bbNutritionNote, setBbNutritionNote] = useState<{
    kcal?: number;
    trainDays?: number[];
    weeklySets?: number;
    text?: string;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('he_bb_nutrition_note');
      if (!raw) return null;
      const j = JSON.parse(raw);
      return j && typeof j === 'object' ? j : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    const read = () => {
      try {
        const raw = localStorage.getItem('he_bb_nutrition_note');
        if (!raw) {
          setBbNutritionNote(null);
          return;
        }
        const j = JSON.parse(raw);
        setBbNutritionNote(j && typeof j === 'object' ? j : null);
      } catch {
        setBbNutritionNote(null);
      }
    };
    const onVis = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') read();
    };
    const onFocus = () => read();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'he_bb_nutrition_note') read();
    };
    window.addEventListener('planner-apply', onFocus);
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('planner-apply', onFocus);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  const bbApplied = applyBBNutritionToTargets({
    protein: dayTargets.protein,
    fats: dayTargets.fats,
    carbs: dayTargets.carbs,
    // Фикс (2026-10-18): в manual-режиме dayTargets.kcal = введённый пользователем ккал;
    // без передачи он терялся — effectiveKcal пересчитывался через Atwater от макросов.
    kcal: dayTargets.kcal,
    bbNote: bbNutritionNote,
    // Manual: пользователь задал точные цели — ББ-план не сдвигает БЖУ/ккал (только заметки).
    locked: kbjuMode === 'manual',
  });
  const effectiveP = bbApplied.protein;
  const effectiveF = bbApplied.fats;
  const effectiveC = bbApplied.carbs;
  // B32 (аудит 2026-10): «до потолка» — из ТОЙ ЖЕ функции, что применила потолок.
  // Раньше бралось из calcTargets/profileTargets, то есть из другого источника
  // (в auto-режиме это остаток научной цепи до правок ББ-плана и стиля питания),
  // и число в кнопке «Снять потолок» не совпадало с реально ограниченным.
  const _rawCForCap = dayTargets.carbsBeforeCap ?? dayTargets.carbs;
  // B33 (аудит 2026-10): оверрайд читается из СОСТОЯНИЯ, а не из localStorage в теле
  // рендера. Раньше кнопка «Снять потолок» меняла `carbCapOverride`, но баннер
  // продолжал смотреть в localStorage напрямую — при рассинхроне (другая вкладка,
  // сброс стореджа, повторный маунт) UI показывал устаревший флаг.
  const carbCapGPerKg = (() => {
    try {
      const schedule = buildTrainSchedule(
        linkToTraining,
        trainStart,
        trainEnd,
        trainingDays,
        trainScheduleType,
        trainPattern,
      );
      const vol = linkToTraining ? weeklyTrainingCount(schedule) * ((s as any)?.training?.minutesPerSession || 60) : 0;
      return contextualCarbCapGPerKg(plannerGoalCategory(goal), vol, budget);
    } catch {
      return 5;
    }
  })();
  // P1-фикс: баннер «потолок ограничил» сравнивал calcTargets.carbs (остаток НАУЧНОЙ
  // цепи) с капом — врал в обе стороны (ложное «да» на сушке, ложное «нет» на bulk).
  // Теперь флаг считает buildDayTargets: сравнивает остаток ДО потолка с углами после.
  const carbCapClipped = (() => {
    try {
      if (carbCapOverride || kbjuMode === 'manual') return false;
      return dayTargets.carbCapClipped === true;
    } catch {
      return false;
    }
  })();
  // Kcal из чистой логики (Atwater-консистентно + целевой калораж ББ-плана в пределах 15%).
  const effectiveKcal = bbApplied.kcal;
  dayTargetsBreakdown.push(...bbApplied.breakdown);

  // FIX manual-г/кг (2026-10-30): при входе в ручной режим синхронизируем карточку
  // «Ввод в г/кг веса» с текущими целями. Раньше там оставались нули/старый профиль,
  // хотя граммы уже заполнены — карточка выглядела пустой и «не работала».
  const _gPerKgFromTargets = (p: number, f: number, c: number) => {
    const w = Number(weight) > 0 ? Number(weight) : 0;
    const r = (v: number) => (w > 0 ? Math.round((v / w) * 100) / 100 : 0);
    return { protein: r(p), fat: r(f), carbs: r(c) };
  };
  const switchKbjuMode = (mode: typeof kbjuMode) => {
    if (mode === 'manual' && kbjuMode !== 'manual') {
      setManualKcal(effectiveKcal);
      setManualP(effectiveP);
      setManualF(effectiveF);
      setManualC(effectiveC);
      setManualGPerKg(_gPerKgFromTargets(effectiveP, effectiveF, effectiveC));
    }
    if (mode !== 'manual') {
      setManualKcal(null);
      setManualP(null);
      setManualF(null);
      setManualC(null);
    }
    setKbjuMode(mode);
  };

  // E20/E23: применить коррекцию недельного разбора (±150 ккал).
  //  - режим НАБОРА (bulk) и НЕ manual → правим профицит %, план остаётся авто (без manual);
  //  - profile → no-op с подсказкой;
  //  - manual (только при явном выборе manual) → ручной пересчёт БЖУ;
  //  - auto (не-bulk) → сохраняем adaptiveKcalOffset (±500 ккал) без переключения в manual.
  const applyKcalAdjust = async (delta: number) => {
    try {
      const d = Math.round(Number(delta) || 0);
      if (d === 0) return;
      const base = Math.max(800, Math.round(effectiveKcal || 0));
      const isBulk = goal === 'mass' || autoGoal === 'mass';
      if (kbjuMode !== 'manual' && isBulk) {
        const tdee = Math.max(1200, Math.round((calcTargets as any)?.tdee || base));
        const nextPct = Math.max(0, Math.min(30, Math.round((surplusPct + (d / tdee) * 100) * 2) / 2));
        // P1-фикс: при surplusPct=0 снижение молча упиралось в пол (nextPct=0) с
        // уверенным тостом «Профицит 0% (−150)», не меняя калории. Честный no-op.
        if (nextPct === surplusPct) {
          try {
            (window as any).showToast?.(
              `Профицит уже ${surplusPct}% — ниже нуля режим набора не уходит. Для дефицита смените цель (Сушка) или примените ручной КБЖУ.`,
              'warning',
            );
          } catch {}
          return;
        }
        setSurplusPct(nextPct);
        try {
          (window as any).showToast?.(
            `Профицит ${nextPct}% (${d > 0 ? '+' : ''}${d} ккал/день) — перегенерируйте план (✨)`,
            'success',
          );
        } catch {}
        return;
      }
      // B2-fix (2026-10-18): в profile-режиме цели дня приходят из профиля — «±ккал»
      // молча перетирал связь с профилем ручным снапшотом (setKbjuMode('manual') +
      // setManualKcal) и показывал «успех». Честный no-op с подсказкой.
      if (kbjuMode === 'profile') {
        try {
          (window as any).showToast?.(
            'В profile-режиме план берёт КБЖУ из профиля — измените цели в профиле (или переключитесь в ручной режим).',
            'warning',
          );
        } catch {}
        return;
      }
      if (kbjuMode !== 'manual') {
        const prevOffset = adaptiveKcalOffsetRef.current;
        const nextOffset = Math.max(-500, Math.min(500, prevOffset + d));
        if (nextOffset === prevOffset) {
          try {
            (window as any).showToast?.(
              `Адаптивная поправка уже на пределе (${prevOffset > 0 ? '+' : ''}${prevOffset} ккал, лимит ±500 ккал).`,
              'warning',
            );
          } catch {}
          return;
        }
        setAdaptiveKcalOffset(nextOffset);
        const nextTargets = buildTargetsForOffset(nextOffset);
        let _ok = true;
        try {
          _ok =
            (await generatePlan(planDays as 1 | 3 | 7, undefined, selectedDayIndex, {
              overrides: { adaptiveKcalOffset: nextOffset },
            })) !== false;
        } catch {}
        try {
          (window as any).showToast?.(
            _ok
              ? `Адаптивная поправка ${nextOffset > 0 ? '+' : ''}${nextOffset} ккал → ${nextTargets.kcal} ккал/день (авто-режим) — план пересобран`
              : `Адаптивная поправка ${nextOffset > 0 ? '+' : ''}${nextOffset} ккал сохранена, но план пересобрать не удалось — нажмите ✨`,
            _ok ? 'success' : 'warning',
          );
        } catch {}
        return;
      }
      const next = Math.max(1200, Math.round((base + d) / 10) * 10);
      const scale = next / base;
      const _mtAdj = {
        kcal: next,
        protein: Math.round(effectiveP || 0),
        fat: Math.max(20, Math.round((effectiveF || 0) * scale)),
        carbs: Math.max(50, Math.round((effectiveC || 0) * scale)),
      };
      setManualKcal(_mtAdj.kcal);
      setManualP(_mtAdj.protein);
      setManualF(_mtAdj.fat);
      setManualC(_mtAdj.carbs);
      // FIX button-audit: тост «план пересобран» ждёт РЕЗУЛЬТАТ пересборки (generatePlan
      // асинхронна для 3/7 дней и может вернуть false) — иначе успех объявлялся до записи.
      let _ok = true;
      try {
        _ok =
          (await generatePlan(planDays as 1 | 3 | 7, undefined, selectedDayIndex, {
            overrides: { manualTargets: _mtAdj },
          })) !== false;
      } catch {}
      try {
        (window as any).showToast?.(
          _ok
            ? `Калории ${d > 0 ? '+' : ''}${d} → ${next} ккал/день (ручной режим; белок сохранён) — план пересобран`
            : `Калории ${d > 0 ? '+' : ''}${d} → ${next} ккал/день сохранены, но план пересобрать не удалось — нажмите ✨`,
          _ok ? 'success' : 'warning',
        );
      } catch {}
    } catch {
      /* best-effort */
    }
  };

  const resultsRef = useRef<HTMLDivElement>(null);
  // P1-fix: wakeTime/bedTime из Profile (UnifiedSettings.lifestyle.wakeTime/bedtime) + legacy
  const [wakeTime, setWakeTime] = useState<string>(() => {
    try {
      const v = (s as any)?.lifestyle?.wakeTime;
      if (v) return v;
    } catch {}
    return '07:00';
  });
  const [bedTime, setBedTime] = useState<string>(() => {
    try {
      const v = (s as any)?.lifestyle?.bedtime;
      if (v) return v;
    } catch {}
    return '23:00';
  });
  const [lunchTime, setLunchTime] = useState<string>(typeof _pf.lunchTime === 'string' ? _pf.lunchTime : '13:00');
  const [dinnerTime, setDinnerTime] = useState<string>(typeof _pf.dinnerTime === 'string' ? _pf.dinnerTime : '19:00');
  const [workFood, setWorkFood] = useState<'any' | 'portable'>(_pf.workFood === 'portable' ? 'portable' : 'any');
  // D-28: «загрузка под утреннюю тренировку» — вечером много углеводов, минимум жиров.
  const [morningTrainLoad, setMorningTrainLoad] = useState<boolean>(!!_pf.morningTrainLoad);
  // Число приёмов — АВТО (выбор пользователя убран): ёмкость нормальной тарелки
  // (белок 0.45 г/кг, на курсе/ААС 0.55; угли ≤130 г; ккал ≤950/приём) + окна
  // инсулина (каждый болюс — отдельный приём-хозяин) + физиологический пол часов.
  const _insulinBolusCount = (injections || []).filter((i: any) =>
    /инсулин/i.test(String(i?.type || i?.name || '')),
  ).length;
  const _onCourse =
    plannerMode === 'pro' &&
    (phase === 'course' ||
      (injections || []).some((i: any) =>
        /инсулин|аас|тест|трен|нандрол|болд|мастер|станаз|метан|оксандр/i.test(String(i?.type || i?.name || '')),
      ));
  const mealsCount = planMealStructure({
    awakeH: awakeHoursFromTimes(wakeTime, bedTime),
    proteinG: effectiveP,
    carbsG: effectiveC,
    kcal: effectiveKcal,
    weightKg: weight,
    onCourse: _onCourse,
    insulinBoluses: _insulinBolusCount,
  }).regularMeals;

  const [allergens, setAllergens] = useState<string[]>(() => {
    // P1-fix: читаем из Profile (UnifiedSettings), а не из мёртвых ключей he_food_allergens/he_contraindications
    try {
      const p = getProfile();
      const s = (p.settings || {}) as any;
      if (s.nutrition?.foodAllergies?.length) return s.nutrition.foodAllergies;
    } catch {}
    try {
      return getContraindications().foodAllergies || [];
    } catch {
      return [];
    }
  });
  const [healthIssues, setHealthIssues] = useState<string[]>(() => {
    try {
      const p = getProfile();
      const s = (p.settings || {}) as any;
      if (s.health?.chronicConditions?.length) return s.health.chronicConditions;
    } catch {}
    try {
      return getContraindications().chronicConditions || [];
    } catch {
      return [];
    }
  });
  // P1-fix: eveningLowCarb из Profile (UnifiedSettings.nutrition.eveningLowCarb) + legacy
  const [eveningLowCarb, setEveningLowCarb] = useState<boolean>(() => {
    try {
      const v = (s as any)?.nutrition?.eveningLowCarb;
      if (typeof v === 'boolean') return v;
    } catch {}
    try {
      return localStorage.getItem('he_evening_low_carb') === 'true';
    } catch {}
    return false;
  });
  React.useEffect(() => {
    const relevantActive = healthIssues.some((h) => h === 'oedema' || h === 'diabetes');
    if (relevantActive && !eveningLowCarb) {
      setEveningLowCarb(true);
      try {
        updateSection('nutrition', { eveningLowCarb: true });
      } catch {}
    }
  }, [healthIssues]);
  // P1-fix: surplusPct/eveningLowCarb дублируем в профиль. Settings пишет только legacy-ключ
  // (he_surplus_pct / he_evening_low_carb), а чтение отдаёт приоритет профилю → после одного
  // «Сохранить в профиль» правка UI молча откатывалась (профиль затенял legacy).
  React.useEffect(() => {
    try {
      updateSection('nutrition', { surplusPct });
    } catch {}
  }, [surplusPct]);
  React.useEffect(() => {
    try {
      updateSection('nutrition', { eveningLowCarb });
    } catch {}
  }, [eveningLowCarb]);
  // v3: угли на ночь 0/20/40 (настройка «Ночь — угли»). 0 = legacy (только казеин).
  const [nightCarbs, setNightCarbs] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('he_night_carbs'));
      if (v === 20 || v === 40) return v;
    } catch {}
    return 0;
  });
  const setNightCarbsPersist = (v: number) => {
    const nv = v === 40 ? 40 : v === 20 ? 20 : 0;
    setNightCarbs(nv);
    try {
      localStorage.setItem('he_night_carbs', String(nv));
    } catch {}
  };

  // E8: осознанный выбор пользователя — молоко к завтраку / кокосовое масло в рацион.
  const [addMilkToBreakfast, setAddMilkToBreakfast] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_add_milk_breakfast') === 'true';
    } catch {}
    return false;
  });
  // G4 (Эпик G): мёртвая настройка coconutOilBoost удалена — она никогда не передавалась
  // в MealPlanInput и не влияла на генерацию (пустой тумблер вводил в заблуждение).
  // N1: профиль вкуса завтрака (основа: каша/хлопья/яйца/творог).
  const [breakfastStyle, setBreakfastStyle] = useState<BreakfastStyle>(() => {
    try {
      const v = localStorage.getItem('he_breakfast_style');
      if (v === 'porridge' || v === 'flakes' || v === 'eggs' || v === 'cottage') return v;
    } catch {}
    return 'auto';
  });
  // N7: завтрак-шаблон (готовый «классический завтрак бодибилдера»).
  const [breakfastTemplate, setBreakfastTemplate] = useState<BreakfastTemplateId>(() => {
    try {
      const v = localStorage.getItem('he_breakfast_template');
      if (v === 'classic_oat' || v === 'protein_flakes' || v === 'eggs_toast' || v === 'cottage_berries') return v;
    } catch {}
    return 'auto';
  });
  // ─── Синхронизация с пери-воркаут (по кнопке) ────────────────────────────
  // Владелец: «синхронизация с пери воркаут» — второй тумблер планировщика.
  // Тумблер ВКЛЮЧАЕТ потребление бюджета из плана тренировок (тоннаж → окна
  // до/после/интра), но сам синк делается КНОПКОЙ (`syncPeriFromPlan`) — никакой
  // авто-магии на каждый рендер. Состояние синка живёт в `he_peri_sync`.
  const [periSync, setPeriSync] = useState<boolean>(() => {
    const v = (_pf as any).periSync;
    return typeof v === 'boolean' ? v : false;
  });
  const [periSyncState, setPeriSyncState] = useState<PeriSyncState | null>(() => readPeriSync());
  // Кнопка синка зовёт generatePlan СРАЗУ — состояние periSync в этот момент ещё старое,
  // поэтому сборка входа движка читает ref (а не state): иначе бюджет не попадёт в день.
  const periSyncRef = useRef<boolean>(periSync);
  useEffect(() => {
    periSyncRef.current = periSync;
  }, [periSync]);
  useEffect(
    () =>
      subscribePeriSync(() => {
        setPeriSyncState(readPeriSync());
        // Кнопка «Взять из плана» в карточке включает тумблер через prefs. Подхватываем
        // это здесь, чтобы настройка «Синхронизация с пери-воркаут» не показывала OFF,
        // когда бюджет уже применяется.
        const on = (readPlannerPrefs() as any)?.periSync;
        if (typeof on === 'boolean') setPeriSync(on);
      }),
    [],
  );
  // Режим белка: «мясо и рыба» — мягкий приоритет flesh в обед/ужин (не запрет порошка).
  const [proteinSourceMode, setProteinSourceMode] = useState<ProteinSourceMode>(() => {
    const v = (_pf as any).proteinSourceMode;
    return v === 'meat_fish' ? 'meat_fish' : 'balanced';
  });
  const [proteinAnchors, setProteinAnchors] = useState<string[]>(() => {
    const v = (_pf as any).proteinAnchors;
    if (Array.isArray(v) && v.length > 0) return v.filter((x) => typeof x === 'string');
    return [...DEFAULT_PROTEIN_ANCHORS];
  });
  useEffect(() => {
    writePlannerPrefsPatch({ periSync, proteinSourceMode, proteinAnchors });
  }, [periSync, proteinSourceMode, proteinAnchors]);

  // пишем на каждое изменение, объём крошечный). Раньше эти настройки не сохранялись вообще.
  // P1-fix: запись — merge-patch (writePlannerPrefsPatch), а не полная перезапись: полный объект
  // стирал ключи чужих писателей (график работы workSchedule*), и он сбрасывался после перезагрузок.
  useEffect(() => {
    writePlannerPrefsPatch({
      cookTimeMin,
      cravingMode,
      cravingDays,
      lazyDayMode,
      lazyDayDays,
      trainType,
      trainIntensity,
      intraWorkoutEnabled,
      householdActivity,
      cyclePhase,
      weightAdaptMode,
      expectedLossKgWeek,
      metabolicAdaptEnabled,
      metabolicAdaptPct,
      weightLogPeriod,
      phase,
      proteinPreset,
      budget,
      variety,
      lunchTime,
      dinnerTime,
      workFood,
      planType,
      morningTrainLoad,
      heavyTrainDay,
      cookingSkill,
      cookingFrequency,
      batchCooking,
      calorieBankEventDay,
      // FIX button-audit (J): персональные/лайфстайл-поля планировщика раньше сохранялись
      // ТОЛЬКО кнопкой «Сохранить в профиль» — правка веса/сна/стресса терялась при
      // перезагрузке. Пишем их merge-patch'ем вместе с остальными настройками (песочница
      // планировщика; в профиль они попадают только по «Сохранить в профиль»).
      weight,
      height,
      age,
      sex,
      bodyFatPct,
      dailySteps,
      sleepHours,
      sleepQuality,
      stressLevel,
      wakeTime,
      bedTime,
      goal,
    });
  }, [
    cookTimeMin,
    cravingMode,
    cravingDays,
    lazyDayMode,
    lazyDayDays,
    trainType,
    trainIntensity,
    intraWorkoutEnabled,
    householdActivity,
    cyclePhase,
    weightAdaptMode,
    expectedLossKgWeek,
    metabolicAdaptEnabled,
    metabolicAdaptPct,
    weightLogPeriod,
    phase,
    proteinPreset,
    budget,
    variety,
    lunchTime,
    dinnerTime,
    workFood,
    planType,
    morningTrainLoad,
    heavyTrainDay,
    cookingSkill,
    cookingFrequency,
    batchCooking,
    weight,
    height,
    age,
    sex,
    bodyFatPct,
    dailySteps,
    sleepHours,
    sleepQuality,
    stressLevel,
    wakeTime,
    bedTime,
    goal,
  ]);

  // FIX button-audit (J): персональные/лайфстайл-поля сохраняем в he_planner_prefs и читаем
  // обратно при монтировании. В ПРОФИЛЬ их НЕ пишем: по контракту планировщика
  // (`autofillFromProfile`/«Сохранить в профиль») поля — песочница, перенос в профиль только
  // по явной кнопке, а «Из профиля» всегда возвращает значения профиля.
  // Пишем в prefs — там же, где живут остальные настройки планировщика.
  // Значение из prefs применяем только если оно отличается от профильного: свежее сохранение
  // профиля (кнопкой) не должно откатываться старым снапшотом планировщика.
  const _prefsRestoredRef = useRef(false);
  useEffect(() => {
    if (_prefsRestoredRef.current) return;
    _prefsRestoredRef.current = true;
    const p: any = _plannerPrefsRef.current || {};
    const prof: any = s || {};
    const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
    const diff = (profVal: unknown, prefVal: unknown) =>
      prefVal !== undefined && prefVal !== null && prefVal !== profVal;
    if (num(p.weight) && diff(prof.personal?.weight, p.weight)) setWeight(p.weight);
    if (num(p.height) && diff(prof.personal?.height, p.height)) setHeight(p.height);
    if (num(p.age) && diff(prof.personal?.age, p.age)) setAge(p.age);
    if ((p.sex === 'male' || p.sex === 'female') && diff(prof.personal?.sex, p.sex)) setSex(p.sex);
    if (num(p.bodyFatPct) && diff(prof.personal?.bodyFat, p.bodyFatPct)) setBodyFatPct(p.bodyFatPct);
    if (num(p.dailySteps) && diff(prof.lifestyle?.dailySteps, p.dailySteps)) setDailySteps(p.dailySteps);
    if (num(p.sleepHours) && diff(prof.lifestyle?.sleepHours, p.sleepHours)) setSleepHours(p.sleepHours);
    if (num(p.sleepQuality) && diff(prof.lifestyle?.sleepQuality, p.sleepQuality)) setSleepQuality(p.sleepQuality);
    if (num(p.stressLevel) && diff(prof.lifestyle?.stressLevel, p.stressLevel)) setStressLevel(p.stressLevel);
    if (typeof p.wakeTime === 'string' && p.wakeTime && diff(prof.lifestyle?.wakeTime, p.wakeTime))
      setWakeTime(p.wakeTime);
    if (typeof p.bedTime === 'string' && p.bedTime && diff(prof.lifestyle?.bedtime, p.bedTime)) setBedTime(p.bedTime);
    if (typeof p.goal === 'string' && p.goal && diff(prof.training?.primaryGoal, p.goal)) setGoal(p.goal as GoalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // P1-fix: preferredFoods из Profile (UnifiedSettings.nutrition.preferredFoods) + legacy
  const [preferredFoods, setPreferredFoods] = useState<string[]>(() => {
    try {
      const v = (s as any)?.nutrition?.preferredFoods;
      if (Array.isArray(v) && v.length) return v.filter((x: any) => typeof x === 'string');
    } catch {}
    try {
      const v = JSON.parse(
        localStorage.getItem('he_preferred_foods') ||
          '["chicken_breast","rice_white","broccoli","egg_whole","avocado"]',
      );
      return Array.isArray(v)
        ? v.filter((x) => typeof x === 'string')
        : ['chicken_breast', 'rice_white', 'broccoli', 'egg_whole', 'avocado'];
    } catch {
      return ['chicken_breast', 'rice_white', 'broccoli', 'egg_whole', 'avocado'];
    }
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { preferredFoods });
    } catch {}
  }, [preferredFoods]);
  // «Рацион только по любимым»: persisted рядом с preferredFoods; по умолчанию off.
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(() => {
    try {
      const v = (s as any)?.nutrition?.favoritesOnly;
      if (typeof v === 'boolean') return v;
    } catch {}
    try {
      return localStorage.getItem('he_favorites_only') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { favoritesOnly } as any);
    } catch {}
    try {
      localStorage.setItem('he_favorites_only', String(favoritesOnly));
    } catch {}
  }, [favoritesOnly]);
  // Строгий all-day flesh; для пескетарианца превращается в fish-only (мясо исключено диетой).
  const [strictFlesh, setStrictFlesh] = useState<boolean>(() => {
    try {
      const v = (s as any)?.nutrition?.strictFlesh;
      if (typeof v === 'boolean') return v;
    } catch {}
    try {
      return localStorage.getItem('he_strict_flesh') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { strictFlesh } as any);
    } catch {}
    try {
      localStorage.setItem('he_strict_flesh', String(strictFlesh));
    } catch {}
  }, [strictFlesh]);
  const [quickAddMealIdx, setQuickAddMealIdx] = useState<number | null>(null);
  const [quickAddSearch, setQuickAddSearch] = useState('');
  const cleanPlannerNotes = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    if (!t) return null;
    if (/^[\s/\\|_\-=~*#·•]+$/.test(t)) return null;
    return t;
  };
  const [customNotes, setCustomNotes] = useState(() => {
    try {
      const v = cleanPlannerNotes((s as any)?.nutrition?.dietNotes);
      if (v !== null) return v;
    } catch {}
    try {
      return cleanPlannerNotes(localStorage.getItem('he_nutrition_notes')) || '';
    } catch {
      return '';
    }
  });
  // FIX save-buttons: заметки читались, но не сохранялись — терялись при перезагрузке.
  // Двустороннее зеркало: правка пишется и в профиль, иначе старый dietNotes («///////») возвращался после перезагрузки.
  useEffect(() => {
    try {
      safeWriteJSON('he_nutrition_notes', customNotes);
      updateSection('nutrition', { dietNotes: customNotes });
    } catch {}
  }, [customNotes]);
  // D-28: meal-bound preferred foods (e.g. rice_cream → breakfast only)
  const [preferredByMeal, setPreferredByMeal] = useState<Record<string, string[]>>(() => {
    try {
      const v = (s as any)?.nutrition?.preferredByMeal;
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch {}
    try {
      const v = JSON.parse(localStorage.getItem('he_preferred_by_meal') || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { preferredByMeal });
    } catch {}
  }, [preferredByMeal]);
  // D-28+: advanced preference states
  const [intolerances, setIntolerances] = useState<Intolerances>(() => {
    let v: any = null;
    try {
      const p = (s as any)?.nutrition?.foodIntolerances;
      if (p && typeof p === 'object' && !Array.isArray(p)) v = p;
    } catch {}
    if (!v) {
      try {
        const p = JSON.parse(localStorage.getItem('he_intolerances') || '{}');
        if (p && typeof p === 'object' && !Array.isArray(p)) v = p;
      } catch {}
    }
    v = v && typeof v === 'object' ? v : {};
    // Эпик 8: инит-синк legacy histamineSensitive → lowHistamine (один гейт генерации).
    let legacyHist = false;
    try {
      legacyHist = (s as any)?.nutrition?.histamineSensitive === true;
    } catch {}
    try {
      if (!legacyHist) legacyHist = localStorage.getItem('he_planner_histamine') === 'true';
    } catch {}
    if (legacyHist && !v.lowHistamine) v.lowHistamine = true;
    return v as Intolerances;
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { foodIntolerances: intolerances as any });
    } catch {}
  }, [intolerances]);
  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(() => {
    try {
      const v = (s as any)?.nutrition?.tasteProfile;
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as TasteProfile;
    } catch {}
    try {
      const p = JSON.parse(
        localStorage.getItem('he_taste_profile') || '{"spicy":0,"sweet":0,"salty":0,"sour":0,"umami":0}',
      );
      return { spicy: 0, sweet: 0, salty: 0, sour: 0, umami: 0, ...p };
    } catch {
      return { spicy: 0, sweet: 0, salty: 0, sour: 0, umami: 0 };
    }
  });
  useEffect(() => {
    try {
      // TasteProfile — объект {spicy, sweet, ...}, не мигрируется в UnifiedSettings.nutrition.tasteProfile (там string[]).
      // Сохраняем в nutrition как userPreference через extras? Или оставляем в localStorage legacy.
      // Используем localStorage для обратной совместимости.
      localStorage.setItem('he_taste_profile', JSON.stringify(tasteProfile));
    } catch {}
  }, [tasteProfile]);
  const [excludedCategories, setExcludedCategories] = useState<string[]>(() => {
    try {
      const v = (s as any)?.nutrition?.excludedCategories;
      if (Array.isArray(v)) return v.filter((x: any) => typeof x === 'string');
    } catch {}
    try {
      const v = JSON.parse(localStorage.getItem('he_excluded_categories') || '[]');
      return Array.isArray(v) ? v.filter((x: any) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { excludedCategories });
    } catch {}
  }, [excludedCategories]);
  // Адаптация по фактическому дневнику (вчера → сегодня компенсация).
  const [diaryAdaptation, setDiaryAdaptation] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_diary_adaptation') !== 'false';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_diary_adaptation', diaryAdaptation ? 'true' : 'false');
    } catch {}
  }, [diaryAdaptation]);
  // Smart 7-day variety: 'soft' = только deprioritize recent, 'strict' = hard-exclude последние 1-2 дня.
  const [varietyStrictness, setVarietyStrictness] = useState<'soft' | 'strict'>(() => {
    try {
      const v = (s as any)?.nutrition?.varietyStrictness;
      if (v === 'low' || v === 'medium' || v === 'high') {
        return v === 'low' ? 'soft' : 'strict';
      }
    } catch {}
    try {
      const v = localStorage.getItem('he_variety_strictness') as 'soft' | 'strict';
      if (v === 'soft' || v === 'strict') return v;
    } catch {}
    return 'strict';
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { varietyStrictness: varietyStrictness === 'soft' ? 'low' : 'high' });
    } catch {}
  }, [varietyStrictness]);
  // P1-6 (HV-стиль): real/practical/mixed — как закрывать 800-1500У (персист отдельным ключом).
  const [hvStyle, setHvStyle] = useState<'real' | 'practical' | 'mixed'>(() => {
    try {
      const v = localStorage.getItem('he_planner_hv_style');
      if (v === 'practical' || v === 'mixed' || v === 'real') return v;
    } catch {}
    return 'real';
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_planner_hv_style', hvStyle);
    } catch {}
  }, [hvStyle]);
  // P1-9 «Снять потолок»: состояние carbCapOverride объявлено ВЫШЕ dayTargets
  // (цель дня читает этот флаг — иначе TDZ на первом рендере).
  // v6: единообразие (variety + varietyStrictness → varietyLevel). Храним в _pf.varietyLevel,
  // мигрируем из старых _pf.variety / _pf.varietyStrictness / he_variety_strictness.
  const [varietyLevel, setVarietyLevelRaw] = useState<VarietyLevel>(() => {
    const v = (_pf as any).varietyLevel as VarietyLevel;
    if (v === 'low' || v === 'medium' || v === 'high') return v;
    const oldV = _pf.variety as string;
    if (oldV === 'minimal') return 'low';
    if (oldV === 'medium') return 'medium';
    if (oldV === 'max') return 'high';
    return 'high';
  });
  const setVarietyLevel = (v: VarietyLevel) => {
    setVarietyLevelRaw(v);
    // FIX (аудит PLN-29): «Мягкая/Строгая» — отдельный регулятор; уровень задаёт
    // только объём пула/окно повторов. Мёртвый `strict` из карты убран, чтобы
    // код не обещал несуществующую связь.
    const map: Record<VarietyLevel, 'minimal' | 'medium' | 'max'> = {
      low: 'minimal',
      medium: 'medium',
      high: 'max',
    };
    const next = map[v];
    if (next) setVariety(next);
  };
  // P1-fix: excludedFoods из Profile (UnifiedSettings.nutrition.excludedFoods) + legacy
  const [excludedFoods, setExcludedFoods] = useState<string[]>(() => {
    try {
      const v = (s as any)?.nutrition?.excludedFoods;
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string');
    } catch {}
    try {
      const v = JSON.parse(localStorage.getItem('he_excluded_foods') || '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { excludedFoods });
    } catch {}
  }, [excludedFoods]);
  // P1-fix: dietPrefs из Profile (UnifiedSettings.nutrition.tasteProfile) + legacy
  // dietPrefs — это список типов (vegetarian, vegan, pescatarian и т.д.) из UI.
  // В UnifiedSettings он хранится в nutrition.tasteProfile как массив (через миграцию diet_preferences).
  const [dietPrefs, setDietPrefs] = useState<string[]>(() => {
    try {
      const v = (s as any)?.nutrition?.tasteProfile;
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string');
    } catch {}
    try {
      const v = JSON.parse(localStorage.getItem('he_diet_preferences') || '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      updateSection('nutrition', { tasteProfile: dietPrefs });
    } catch {}
  }, [dietPrefs]);
  const [allergenExcludedCount, setAllergenExcludedCount] = useState(0);
  const [planTargets, setPlanTargets] = useState<{
    kcal: number;
    protein: number;
    fats: number;
    carbs: number;
    p: number;
    f: number;
    c: number;
    /** FIX (аудит PLN-30): реальный TDEE, а не догадка `kcal × 1.12` у потребителей. */
    tdee: number;
  }>({ kcal: 2500, protein: 160, fats: 70, carbs: 300, p: 160, f: 70, c: 300, tdee: 2232 });
  // Bug-1 fix: planTargets must mirror effective* so the full nutrition report
  // (generateFullNutritionReport uses `targets: planTargets`, `userTDEE: planTargets.kcal`)
  // compares against the REAL planner targets, not the hardcoded default 2500/160/70/300.
  // ⚠ Ключи идут ПАРАМИ: настройки читают protein/fats/carbs, разбор дня — p/f/c.
  // Без p/f/c карточка «почему день не сошёлся» сравнивала только ккал (0.6%) и
  // объявляла сошедшимся день с белком 141/112 г — см. planner-day-explain.ts.
  useEffect(() => {
    setPlanTargets({
      kcal: effectiveKcal,
      protein: effectiveP,
      fats: effectiveF,
      carbs: effectiveC,
      p: effectiveP,
      f: effectiveF,
      c: effectiveC,
      // FIX (аудит PLN-30): tdee из расчёта; fallback — 1.12 только если TDEE
      // ещё не посчитан (первый рендер/пустой профиль).
      tdee: Number(calcTargets?.tdee) > 0 ? Math.round(Number(calcTargets.tdee)) : Math.round(effectiveKcal / 1.12),
    });
  }, [effectiveKcal, effectiveP, effectiveF, effectiveC, calcTargets?.tdee]);
  // Эпик 1: единая периодизация углеводов. Миграция legacy (cyclingMode/dietPauseMode/
  // periodizationEnabled → carbPeriodization) — при инициализации; legacy-поля больше
  // НЕ существуют как state и НЕ читаются генерацией.
  const [carbPeriodization, setCarbPeriodization] = useState<CarbPeriodization>(() => {
    const v = (_pf as any).carbPeriodization as CarbPeriodization;
    if (v && ['none', 'refeed', 'carb_cycle', 'butch', 'flex_80_20', 'two_one', 'five_two', 'wave'].includes(v))
      return v;
    if ((_pf as any).periodizationEnabled) return 'wave';
    const cm = (_pf as any).cyclingMode as string;
    if (cm === 'macro') return 'carb_cycle';
    if (cm === 'butch') return 'butch';
    if (cm === 'cheatmeal') return 'refeed';
    if (cm === 'carbload') return 'carb_cycle';
    const dm = (_pf as any).dietPauseMode as string;
    if (dm === 'refeed') return 'refeed';
    if (dm === 'flex_80_20') return 'flex_80_20';
    if (dm === 'periodization_2_1') return 'two_one';
    if (dm === 'diet_5_2') return 'five_two';
    return 'none';
  });
  useEffect(() => {
    writePlannerPrefsPatch({ varietyLevel, carbPeriodization });
  }, [varietyLevel, carbPeriodization]);
  const [workScheduleEnabledRaw, setWorkScheduleEnabledRaw] = useState<boolean>(
    typeof _pf.workScheduleEnabled === 'boolean' ? _pf.workScheduleEnabled : false,
  );
  const [workStartTimeRaw, setWorkStartTimeRaw] = useState<string>(
    typeof _pf.workStartTime === 'string' && /^\d{2}:\d{2}$/.test(_pf.workStartTime) ? _pf.workStartTime : '09:00',
  );
  const [workEndTimeRaw, setWorkEndTimeRaw] = useState<string>(
    typeof _pf.workEndTime === 'string' && /^\d{2}:\d{2}$/.test(_pf.workEndTime) ? _pf.workEndTime : '18:00',
  );
  const [workDaysRaw, setWorkDaysRaw] = useState<boolean[]>(
    Array.isArray(_pf.workDays) && _pf.workDays.length === 7
      ? (_pf.workDays as any[]).map(Boolean)
      : [true, true, true, true, true, false, false],
  );
  const [workScheduleTypeRaw, setWorkScheduleTypeRaw] = useState<string>(
    typeof _pf.workScheduleType === 'string' ? _pf.workScheduleType : 'standard',
  );
  // Wrapped setters with persistence to he_planner_prefs (avoid effect deps array breakage)
  const workScheduleEnabled = workScheduleEnabledRaw;
  const workStartTime = workStartTimeRaw;
  const workEndTime = workEndTimeRaw;
  const workDays = workDaysRaw;
  const workScheduleType = workScheduleTypeRaw;
  const persistWorkPrefs = useCallback((patch: Record<string, any>) => {
    writePlannerPrefsPatch(patch);
  }, []);
  const setWorkScheduleEnabled = useCallback(
    (v: boolean | ((prev: boolean) => boolean)) => {
      setWorkScheduleEnabledRaw((prev) => {
        const next = typeof v === 'function' ? (v as any)(prev) : v;
        persistWorkPrefs({ workScheduleEnabled: next });
        return next;
      });
    },
    [persistWorkPrefs],
  );
  const setWorkStartTime = useCallback(
    (v: string | ((prev: string) => string)) => {
      setWorkStartTimeRaw((prev) => {
        const next = typeof v === 'function' ? (v as any)(prev) : v;
        persistWorkPrefs({ workStartTime: next });
        return next;
      });
    },
    [persistWorkPrefs],
  );
  const setWorkEndTime = useCallback(
    (v: string | ((prev: string) => string)) => {
      setWorkEndTimeRaw((prev) => {
        const next = typeof v === 'function' ? (v as any)(prev) : v;
        persistWorkPrefs({ workEndTime: next });
        return next;
      });
    },
    [persistWorkPrefs],
  );
  const setWorkDays = useCallback(
    (v: boolean[] | ((prev: boolean[]) => boolean[])) => {
      setWorkDaysRaw((prev) => {
        const next = typeof v === 'function' ? (v as any)(prev) : v;
        persistWorkPrefs({ workDays: next });
        return next;
      });
    },
    [persistWorkPrefs],
  );
  const setWorkScheduleType = useCallback(
    (v: string | ((prev: string) => string)) => {
      setWorkScheduleTypeRaw((prev) => {
        const next = typeof v === 'function' ? (v as any)(prev) : v;
        persistWorkPrefs({ workScheduleType: next });
        return next;
      });
    },
    [persistWorkPrefs],
  );
  // FIX button-audit: план восстанавливается из he_day_plan, но флаг «план есть» сбрасывался
  // в false — после перезагрузки на вкладке «План» показывалось «План ещё не создан», хотя
  // день лежал в хранилище (и кнопка генерировала ДРУГОЙ план с новой солью).
  const [generated, setGenerated] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('he_day_plan');
      if (!raw) return false;
      const v = JSON.parse(raw);
      return !!(v && Array.isArray(v.meals) && v.meals.length > 0);
    } catch {
      return false;
    }
  });
  // ⏳ Признак неблокирующей генерации (3/7 дней с yield) — кнопки показывают «⏳».
  const [planBusy, setPlanBusy] = useState(false);
  const [planDays, setPlanDays] = useState<1 | 3 | 7>(() => {
    try {
      const v = parseInt(localStorage.getItem('he_plan_days') || '1');
      return v === 3 || v === 7 ? v : 1;
    } catch {
      return 1;
    }
  });
  const [selectedDayIndex, setSelectedDayIndex] = useState(() => {
    try {
      return parseInt(localStorage.getItem('he_plan_day_idx') || '0') || 0;
    } catch {
      return 0;
    }
  });
  const [planView, setPlanView] = useState<'list' | 'calendar'>(() => {
    try {
      return localStorage.getItem('he_plan_view') === 'calendar' ? 'calendar' : 'list';
    } catch {
      return 'list';
    }
  });
  const [dayPlan, setDayPlan] = useState<any>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_day_plan') || 'null');
      if (v && Array.isArray(v.meals) && v.meals.length) return v;
    } catch {}
    return null;
  });
  const [threeDayPlan, setThreeDayPlan] = useState<any>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_three_day_plan') || 'null');
      if (v && Array.isArray(v.days) && v.days.length) return v;
    } catch {}
    return null;
  });
  const [weekPlan, setWeekPlan] = useState<any>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_week_plan') || 'null');
      if (v && Array.isArray(v.days) && v.days.length) return v;
    } catch {}
    return null;
  });
  const [shoppingList, setShoppingList] = useState<any>(null); // Bug-3: не персистим — без плана это осиротевшие данные
  const [waterCalc, setWaterCalc] = useState<any>(null); // Bug-3: не персистим — без плана это осиротевшие данные
  const [savedPlans, setSavedPlans] = useState<SavedPlan[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_saved_nutrition_plans') || '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });
  const [lockedFoodIds, setLockedFoodIds] = useState<Set<string>>(() => {
    try {
      const v = (s as any)?.nutrition?.lockedFoods;
      if (Array.isArray(v)) return new Set(v.filter((x: any) => typeof x === 'string'));
    } catch {}
    try {
      const v = JSON.parse(localStorage.getItem('he_locked_foods') || '[]');
      return new Set(Array.isArray(v) ? v.filter((x: any) => typeof x === 'string') : []);
    } catch {
      return new Set<string>();
    }
  });
  const toggleLockFood = (foodId: string) => {
    setLockedFoodIds((prev) => {
      const next = new Set(prev);
      if (next.has(foodId)) next.delete(foodId);
      else next.add(foodId);
      localStorage.setItem('he_locked_foods', JSON.stringify([...next]));
      return next;
    });
  };
  const [expandedSavedId, setExpandedSavedId] = useState<number | null>(null);
  const [editItem, setEditItem] = useState<{ dayIdx: number; mealIdx: number; itemIdx: number } | null>(null);
  const [editAmount, setEditAmount] = useState<number>(0);
  // B30 (аудит 2026-10): состояние `replacingItem` удалено — оно выставлялось,
  // но НИГДЕ не рендерилось (мёртвый UI-индикатор замены продукта).
  const [recipePickerMeal, setRecipePickerMeal] = useState<{ dayIdx: number; mealIdx: number; label: string } | null>(
    null,
  );
  // P4a-диалог: второй рецепт не влез в закрытый приём — явный выбор пользователя
  // (shrink ×0.65 / комната из перекусов / мини / отмена) вместо тихого отказа.
  const [secondRecipeConflict, setSecondRecipeConflict] = useState<{
    dayIdx: number;
    mealIdx: number;
    recipe: Recipe;
    targetKcal: number;
    firstKcal: number;
    roomKcal: number;
    miniKcal: number;
  } | null>(null);
  const [dayPlanNotes, setDayPlanNotes] = useState(() => {
    try {
      return localStorage.getItem('he_day_notes') || '';
    } catch {
      return '';
    }
  });
  const [draggedItem, setDraggedItem] = useState<any>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<any[]>([]);
  const [redoStack, setRedoStack] = useState<any[]>([]);
  const [userRecipes, setUserRecipes] = useState<any[]>(() => {
    // Обе базы (Кухня + планировщик): рецепт, созданный в Кухне, сразу
    // участвует в подборе плана, а не только после создания в планировщике.
    // Старые рецепты планировщика хранят `prepTime`, движок читает `prepTimeMin`.
    return readUserRecipes().map((recipe) => ({
      ...recipe,
      prepTime: recipe.prepTimeMin ?? 10,
      prepTimeMin: recipe.prepTimeMin ?? 10,
      userCreated: true,
    }));
  });
  const [showRecipeCreator, setShowRecipeCreator] = useState(false);
  const [showAddDrug, setShowAddDrug] = useState(false);
  const [showDrugTypePicker, setShowDrugTypePicker] = useState(false);
  const [takenSupplements, setTakenSupplements] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_nutrition_supps') || '[]');
      return Array.isArray(v) ? v.filter((x: any) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [showSuppPicker, setShowSuppPicker] = useState(false);
  const [suppSearch, setSuppSearch] = useState('');
  const [newRecipe, setNewRecipe] = useState({
    name: '',
    meal: 'lunch' as string,
    prepTime: 10,
    kcal: 400,
    protein: 30,
    fat: 10,
    carbs: 40,
    ingredients: '',
    ingredientRows: [] as any[],
    instructions: '',
    tags: '',
  });
  // FIX persist-audit (B6): фаза v2-скоринга не сохранялась — сбрасывалась на «Набор»
  const [v2Phase, setV2Phase] = useState(() => {
    try {
      const v = localStorage.getItem('he_planner_v2_phase');
      if (typeof v === 'string' && v.length > 0) return v;
    } catch {}
    return 'LEAN_MASS';
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_planner_v2_phase', v2Phase);
    } catch {}
  }, [v2Phase]);
  const [v2Labs, setV2Labs] = useState<Record<string, string>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_planner_labs') || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  });
  const [v2Pharma, setV2Pharma] = useState<Record<string, boolean>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_planner_pharma') || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  });
  const [histamineSensitive, setHistamineSensitive] = useState(() => {
    try {
      const v = (s as any)?.nutrition?.histamineSensitive;
      if (typeof v === 'boolean') return v;
    } catch {}
    try {
      return localStorage.getItem('he_planner_histamine') === 'true';
    } catch {
      return false;
    }
  });
  // Эпик 8: histamineSensitive — СИНХРОНИЗИРОВАННЫЙ алиас intolerances.lowHistamine
  // (один источник для генерации — гейт движка по lowHistamine; тумблеры в двух
  // карточках всегда согласованы).
  const setHistamineSynced = useCallback((v: boolean) => {
    setHistamineSensitive(v);
    setIntolerances((prev: any) => ({ ...prev, lowHistamine: v }));
  }, []);
  // FIX (аудит PLN-25): режим объявлен ВЫШЕ calcTargets/дней, чтобы скрытые
  // Pro-настройки не влияли на цели и состав дня в simple/minimal.
  const plannerModeRef = useRef<PlannerMode>(plannerMode);
  useEffect(() => {
    plannerModeRef.current = plannerMode;
  }, [plannerMode]);
  useEffect(() => {
    try {
      localStorage.setItem('he_planner_labs', JSON.stringify(v2Labs));
    } catch {}
  }, [v2Labs]);
  useEffect(() => {
    try {
      localStorage.setItem('he_planner_pharma', JSON.stringify(v2Pharma));
    } catch {}
  }, [v2Pharma]);
  useEffect(() => {
    try {
      localStorage.setItem('he_planner_histamine', histamineSensitive ? 'true' : 'false');
    } catch {}
  }, [histamineSensitive]);
  useEffect(() => {
    try {
      localStorage.setItem('he_planner_mode', plannerMode);
    } catch {}
  }, [plannerMode]);
  // 🍳 Режим генерации: «по продуктам» (классика) / «по рецептам» (основные приёмы из рецептов)
  const [generationMode, setGenerationMode] = useState<'products' | 'recipes'>(() => {
    try {
      return localStorage.getItem('he_planner_gen_mode') === 'recipes' ? 'recipes' : 'products';
    } catch {
      return 'products';
    }
  });
  const generationModeRef = useRef<'products' | 'recipes'>(generationMode);
  useEffect(() => {
    generationModeRef.current = generationMode;
  }, [generationMode]);
  useEffect(() => {
    try {
      localStorage.setItem('he_planner_gen_mode', generationMode);
    } catch {}
  }, [generationMode]);
  // G1 (сырое/готовое): режим отображения веса — 'cooked' (как на тарелке, дефолт) / 'raw' (как взвешивать сухим)
  const [weightMode, setWeightMode] = useState<'cooked' | 'raw'>(() => readWeightMode());
  useEffect(() => {
    writeWeightMode(weightMode);
  }, [weightMode]);
  // ⭐ Избранные рецепты (B5): имена рецептов, бейдж в чипах/вариантах + бонус к скорингу
  const [favoriteRecipes, setFavoriteRecipes] = useState<Set<string>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_recipe_fav') || '[]');
      return new Set<string>(Array.isArray(v) ? v.filter((x: any) => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  });
  const toggleFavoriteRecipe = (name: string) => {
    setFavoriteRecipes((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      try {
        localStorage.setItem('he_recipe_fav', JSON.stringify([...next]));
      } catch {}
      return next;
    });
  };
  const isFavoriteRecipe = (name: string) => favoriteRecipes.has(name);
  // A4: карточка «👨‍🍳 План готовки» сейчас показывает рецептурный вариант? — тогда при
  // смене варианта рецепта она тихо пересобирается из обновлённых планов.
  const recipeCookingActiveRef = useRef(false);
  // Быстрый режим: только 3 цели (масса/сушка/поддержание) — нормализуем цель при входе,
  // чтобы выбранная ранее цель (сила/реабилитация и т.п.) не давала расчёт вне интерфейса.
  useEffect(() => {
    if (plannerMode === 'minimal' && goal !== 'mass' && goal !== 'cutting' && goal !== 'maintenance') {
      setGoal('maintenance');
      setGoalUserSet(true);
    }
  }, [plannerMode, goal]);
  useEffect(() => {
    try {
      localStorage.setItem('he_nutrition_supps', JSON.stringify(takenSupplements));
    } catch {}
  }, [takenSupplements]);
  // FIX save-buttons: пользовательские рецепты читались из he_user_recipes, но НИКОГДА
  // не сохранялись — созданный рецепт пропадал при перезагрузке.
  // Единое хранилище: Кухня/дневник пишут в оба ключа, а состояние здесь может
  // быть старше localStorage (рецепт создан на другом экране). Поэтому при
  // сохранении мержим по названию, а не затираем список целиком.
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('he_user_recipes') || '[]');
      const merged = new Map<string, any>();
      for (const recipe of Array.isArray(raw) ? raw : []) {
        const key = recipeKey(String(recipe?.name || ''));
        if (key) merged.set(key, recipe);
      }
      for (const recipe of userRecipes) {
        const key = recipeKey(String(recipe?.name || ''));
        if (key) merged.set(key, recipe);
      }
      safeWriteJSON('he_user_recipes', [...merged.values()]);
    } catch {}
  }, [userRecipes]);

  // FIX: персистентность ручных целей КБЖУ и режима
  useEffect(() => {
    try {
      if (manualGPerKg.protein > 0 || manualGPerKg.fat > 0 || manualGPerKg.carbs > 0)
        localStorage.setItem('he_manual_g_per_kg', JSON.stringify(manualGPerKg));
      else localStorage.removeItem('he_manual_g_per_kg');
    } catch {}
  }, [manualGPerKg]);
  useEffect(() => {
    try {
      if (manualKcal !== null) localStorage.setItem('he_manual_kcal', String(manualKcal));
      else localStorage.removeItem('he_manual_kcal');
    } catch {}
  }, [manualKcal]);
  useEffect(() => {
    try {
      if (manualP !== null) localStorage.setItem('he_manual_p', String(manualP));
      else localStorage.removeItem('he_manual_p');
    } catch {}
  }, [manualP]);
  useEffect(() => {
    try {
      if (manualF !== null) localStorage.setItem('he_manual_f', String(manualF));
      else localStorage.removeItem('he_manual_f');
    } catch {}
  }, [manualF]);
  useEffect(() => {
    try {
      if (manualC !== null) localStorage.setItem('he_manual_c', String(manualC));
      else localStorage.removeItem('he_manual_c');
    } catch {}
  }, [manualC]);
  useEffect(() => {
    try {
      localStorage.setItem('he_kbju_mode', kbjuMode);
    } catch {}
  }, [kbjuMode]);

  // FIX (hero/дневник ≠ цели плана): публикуем ФАКТИЧЕСКИЕ цели дня (effective*)
  // единым мостом — hero Питания и дневник читают их как источник правды вместо
  // отдельного профильного расчёта (calcNutrition), из-за которого цифры расходились
  // с целями, заданными в Плане (ручное КБЖУ / цель / фаза / профицит / ББ-заметка).
  useEffect(() => {
    publishPlanTargets({
      kcal: Math.round(effectiveKcal),
      protein: Math.round(effectiveP),
      fats: Math.round(effectiveF),
      carbs: Math.round(effectiveC),
    });
  }, [effectiveKcal, effectiveP, effectiveF, effectiveC]);

  // B1: Persist generated plan data so it survives tab switching / remounts
  useEffect(() => {
    try {
      localStorage.setItem('he_plan_days', String(planDays));
    } catch {}
  }, [planDays]);
  useEffect(() => {
    try {
      localStorage.setItem('he_plan_day_idx', String(selectedDayIndex));
    } catch {}
  }, [selectedDayIndex]);
  useEffect(() => {
    try {
      localStorage.setItem('he_plan_view', planView);
    } catch {}
  }, [planView]);
  useEffect(() => {
    try {
      localStorage.setItem('he_plan_month_mode', monthPlanMode ? 'true' : 'false');
    } catch {}
  }, [monthPlanMode]);
  useEffect(() => {
    if (monthPlan.length > 0) {
      if (!safeWriteJSON('he_plan_month', monthPlan)) {
        try {
          console.warn('[Planner] he_plan_month not saved (quota?)');
        } catch {}
      }
    } else {
      try {
        localStorage.removeItem('he_plan_month');
      } catch {}
    }
  }, [monthPlan]);
  useEffect(() => {
    try {
      if (dayPlan) localStorage.setItem('he_day_plan', JSON.stringify(dayPlan));
      else localStorage.removeItem('he_day_plan');
    } catch {}
    // Карточка «Пери-воркаут» держит блок «В рационе сейчас» — перечитывает he_day_plan
    // по этому событию (иначе факт в приёмах оставался бы от прошлой генерации).
    notifyRationUpdated();
  }, [dayPlan]);
  useEffect(() => {
    try {
      if (threeDayPlan) localStorage.setItem('he_three_day_plan', JSON.stringify(threeDayPlan));
      else localStorage.removeItem('he_three_day_plan');
    } catch {}
  }, [threeDayPlan]);
  useEffect(() => {
    try {
      if (weekPlan) localStorage.setItem('he_week_plan', JSON.stringify(weekPlan));
      else localStorage.removeItem('he_week_plan');
    } catch {}
  }, [weekPlan]);

  const UNDO_REDO_MAX = 15;
  const _cloneSnapVal = <T,>(v: T): T => {
    if (v === undefined || v === null) return v;
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(v);
      } catch {}
    }
    return JSON.parse(JSON.stringify(v));
  };
  const _capturePlanSnapshot = (): any | null => {
    const snap: any = {};
    if (dayPlan) snap.dayPlan = _cloneSnapVal(dayPlan);
    if (threeDayPlan) snap.threeDayPlan = _cloneSnapVal(threeDayPlan);
    if (weekPlan) snap.weekPlan = _cloneSnapVal(weekPlan);
    // FIX button-audit: пустой снапшот (первая генерация, плана ещё нет) не кладём —
    // иначе «↩ Отменить (1)» появлялась и ничего не делала.
    if (Object.keys(snap).length === 0 && !shoppingList && !waterCalc && !mealPrepPlan && !recommendations) return null;
    // P1-fix: включаем shoppingList/waterCalc/recommendations в снапшот,
    // чтобы undo не рассинхронизировал план со списком покупок и водным балансом.
    if (shoppingList) snap.shoppingList = _cloneSnapVal(shoppingList);
    if (waterCalc) snap.waterCalc = _cloneSnapVal(waterCalc);
    // P5 (HIGH-VOLUME): туда же mealPrepPlan — иначе отмена правит план, а готовка врёт.
    if (mealPrepPlan) snap.mealPrepPlan = _cloneSnapVal(mealPrepPlan);
    if (recommendations) snap.recommendations = _cloneSnapVal(recommendations);
    snap.planDays = planDays;
    // FIX (аудит PLN-31): отмена возвращает и флаг «план построен», иначе
    // после undo карточки результата/отчёты оставались скрытыми.
    snap.generated = generated;
    // FIX (аудит PLN-22): месяц — часть состояния плана; без него undo после
    // «Перегенерировать месяц» не возвращал ручные правки. Пустой месяц тоже
    // снимаем флагом hasMonthPlan, иначе первая генерация не отменялась.
    snap.monthPlan = Array.isArray(monthPlan) ? _cloneSnapVal(monthPlan) : [];
    snap.hasMonthPlan = true;
    snap.monthPlanMode = monthPlanMode;
    snap.selectedWeek = selectedWeek;
    return snap;
  };
  const _applyPlanSnapshot = (snap: any) => {
    if (!snap) return;
    // FIX button-audit: восстанавливаем ВСЕ ключи явно, включая отсутствующие в снапшоте —
    // иначе после «1 день → 3 дня» отмена оставляла новый недельный план рядом со старым днём.
    setDayPlan(snap.dayPlan ?? null);
    setThreeDayPlan(snap.threeDayPlan ?? null);
    setWeekPlan(snap.weekPlan ?? null);
    setShoppingList(snap.shoppingList ?? null);
    setWaterCalc(snap.waterCalc ?? null);
    setRecommendations(snap.recommendations ?? []);
    setMealPrepPlan(snap.mealPrepPlan ?? null);
    if (typeof snap.planDays === 'number') setPlanDays(snap.planDays);
    if (typeof snap.generated === 'boolean') setGenerated(snap.generated);
    if (snap.hasMonthPlan) setMonthPlan(Array.isArray(snap.monthPlan) ? snap.monthPlan : []);
    if (typeof snap.monthPlanMode === 'boolean') setMonthPlanMode(snap.monthPlanMode);
    if (typeof snap.selectedWeek === 'number') setSelectedWeek(snap.selectedWeek);
  };

  const saveUndo = () => {
    const snap = _capturePlanSnapshot();
    if (!snap) return;
    setUndoStack((prev) => [snap, ...prev].slice(0, UNDO_REDO_MAX));
    setRedoStack([]);
  };

  // FIX button-audit: единая реализация undo — восстанавливает ВСЕ части снапшота
  // (раньше recommendations не восстанавливались, а setState вызывался внутри updater).
  const _undoRef = useRef(undoStack);
  _undoRef.current = undoStack;
  const _redoRef = useRef(redoStack);
  _redoRef.current = redoStack;
  const undoLast = () => {
    const stack = _undoRef.current;
    if (!Array.isArray(stack) || stack.length === 0) return;
    const snap = stack[0];
    const currentSnap = _capturePlanSnapshot();
    _applyPlanSnapshot(snap);
    setUndoStack((prev) => prev.slice(1));
    if (currentSnap) {
      setRedoStack((prev) => [currentSnap, ...prev].slice(0, UNDO_REDO_MAX));
    }
  };
  const redoLast = () => {
    const stack = _redoRef.current;
    if (!Array.isArray(stack) || stack.length === 0) return;
    const snap = stack[0];
    const currentSnap = _capturePlanSnapshot();
    _applyPlanSnapshot(snap);
    setRedoStack((prev) => prev.slice(1));
    if (currentSnap) {
      setUndoStack((prev) => [currentSnap, ...prev].slice(0, UNDO_REDO_MAX));
    }
  };
  const canUndo = undoStack.length > 0;
  const canRedo = redoStack.length > 0;

  const withoutSecondRecipe = (meal: any) => {
    const { recipeApplied2: _recipeApplied2, recipeAppliedData2: _recipeAppliedData2, ...rest } = meal || {};
    return rest;
  };
  // §8.143 п. 10: эти пересборки — самые частые UI-пути (правка граммов, drag&drop,
  // «Автокоррекция», ужатие перекусов). Без натрия они стирали `totals.na` приёма/дня.
  // Правило (§10.6): `na` пересчитывается из текущих позиций и пишется при сумме > 0,
  // независимо от того, было ли поле раньше; «не знаем» — поля нет.
  const calcItemTotals = (items: any[]) => {
    const sums = {
      kcal: items.reduce((s: number, i: any) => s + (i.kcal || 0), 0),
      p: items.reduce((s: number, i: any) => s + (i.p || 0), 0),
      f: items.reduce((s: number, i: any) => s + (i.f || 0), 0),
      c: items.reduce((s: number, i: any) => s + (i.c || 0), 0),
      fiber: items.reduce((s: number, i: any) => s + (i.fiber || 0), 0),
      leucine_mg: items.reduce((s: number, i: any) => s + (i.leucine_mg || 0), 0),
    };
    const naSum = Math.round(items.reduce((s: number, i: any) => s + itemSodiumMg(i), 0));
    return naSum > 0 ? { ...sums, na: naSum } : sums;
  };
  const sumNaOf = (list: any[], pick: (x: any) => any) => sumKnownNa(list, pick);
  const calcMealTotals = (meals: any[]) => {
    const sums = {
      kcal: meals.reduce((s: number, m: any) => s + (m.totals?.kcal || 0), 0),
      p: meals.reduce((s: number, m: any) => s + (m.totals?.p || 0), 0),
      f: meals.reduce((s: number, m: any) => s + (m.totals?.f || 0), 0),
      c: meals.reduce((s: number, m: any) => s + (m.totals?.c || 0), 0),
      fiber: meals.reduce((s: number, m: any) => s + (m.totals?.fiber || 0), 0),
      leucine_mg: meals.reduce((s: number, m: any) => s + (m.totals?.leucine_mg || 0), 0),
    };
    const naSum = sumNaOf(meals, (m: any) => m?.totals);
    return naSum > 0 ? { ...sums, na: naSum } : sums;
  };
  const calcDaysTotals = (days: any[]) => {
    const sums = {
      kcal: days.reduce((s: number, d: any) => s + (d.totals?.kcal || 0), 0),
      p: days.reduce((s: number, d: any) => s + (d.totals?.p || 0), 0),
      f: days.reduce((s: number, d: any) => s + (d.totals?.f || 0), 0),
      c: days.reduce((s: number, d: any) => s + (d.totals?.c || 0), 0),
      fiber: days.reduce((s: number, d: any) => s + (d.totals?.fiber || 0), 0),
      leucine_mg: days.reduce((s: number, d: any) => s + (d.totals?.leucine_mg || 0), 0),
    };
    const naSum = sumNaOf(days, (d: any) => d?.totals);
    return naSum > 0 ? { ...sums, na: naSum } : sums;
  };
  const updateMealsInPlan = (prev: any, mealIdx: number, itemsUpdater: (items: any[]) => any[]) => {
    if (!prev) return prev;
    const meals = [...prev.meals];
    const items = itemsUpdater([...meals[mealIdx].items]);
    meals[mealIdx] = { ...meals[mealIdx], items, totals: calcItemTotals(items) };
    return { ...prev, meals, totals: calcMealTotals(meals) };
  };
  const updateMultiDayPlan = (
    plan: any,
    dayIdx: number,
    mealIdx: number,
    itemsUpdater: (items: any[]) => any[],
    compositionChange?: boolean,
  ) => {
    if (!plan?.days?.[dayIdx]) return;
    const days = [...plan.days];
    let updated = updateMealsInPlan(days[dayIdx], mealIdx, itemsUpdater);
    if (!updated) return;
    // P1-правки: смена состава сбрасывает recipeApplied приёма (см. _applyDayPlanMealUpdate).
    if (compositionChange && updated.meals) {
      updated = {
        ...updated,
        meals: updated.meals.map((m: any, i: number) => {
          if (i !== mealIdx || (!m.recipeApplied && !m.recipeAppliedData && !m.recipeApplied2 && !m.recipeAppliedData2))
            return m;
          const { recipeApplied, recipeAppliedData, recipeApplied2, recipeAppliedData2, ...rest } = m;
          return rest;
        }),
      };
    }
    days[dayIdx] = updated;
    const allTotals = calcDaysTotals(days);
    // P1-fix: используем функциональные updaters вместо сравнения ссылок (===).
    // Раньше `plan === threeDayPlan` сравнивал closure-captured ссылку с текущим state,
    // что могло дать false и тихо потерять правки. Теперь определяем тип плана по
    // длине days (3 = threeDayPlan, 7 = weekPlan) и используем соответствующий setter.
    const dayCount = days.length;
    const newPlan = { ...plan, days, totals: allTotals };
    if (dayCount === 3) setThreeDayPlan(newPlan as any);
    else if (dayCount === 7) setWeekPlan(newPlan as any);
    else {
      // Fallback на старую логику для нестандартных длин
      if (plan === threeDayPlan) setThreeDayPlan(newPlan as any);
      else if (plan === weekPlan) setWeekPlan(newPlan as any);
    }
  };

  // P0-fix: drag&drop в 3/7-дневном виде раньше всегда правил dayPlan (день 0) вместо видимого дня.
  // Теперь moveFoodItem принимает dayIdx (0=dayPlan, 1..3=threeDayPlan, 7..=weekPlan) и мутирует правильный план.
  const moveFoodItem = (fromMealIdx: number, toMealIdx: number, itemIdx: number, dayIdx: number = 0) => {
    const resolved = _resolvePlanDay(dayIdx);
    if (!resolved || resolved.plan === 'day') {
      // P2-фикс: в ветке 'day' не было saveUndo — перетаскивание продукта между
      // приёмами главного дня не отменялось (счётчик «Отменить» не рос).
      saveUndo();
      setDayPlan((prev: any) => {
        if (!prev) return prev;
        const meals = prev.meals.map((m: any) => ({ ...m, items: [...m.items], totals: { ...m.totals } }));
        const item = meals[fromMealIdx]?.items.splice(itemIdx, 1)[0];
        if (!item) return prev;
        if (!meals[toMealIdx]) return prev;
        meals[toMealIdx].items.push(item);
        meals.forEach((m: any, i: number) => {
          meals[i] = { ...m, totals: calcItemTotals(m.items) };
        });
        const totals = calcMealTotals(meals);
        return { ...prev, meals, totals };
      });
      if (weekEditDay !== null && weekPlan?.days?.[weekEditDay] && dayIdx === 0) {
        // синхронизируем обратно в недельный план при редактировании его дня
        const prev = weekPlan.days[weekEditDay];
        if (prev?.meals?.[fromMealIdx]?.items?.[itemIdx]) {
          const itm = prev.meals[fromMealIdx].items[itemIdx];
          if (itm) {
            updateMultiDayPlan(weekPlan, weekEditDay, toMealIdx, (items) => [...items, itm]);
            updateMultiDayPlan(weekPlan, weekEditDay, fromMealIdx, (items) =>
              items.filter((_: any, i: number) => i !== itemIdx),
            );
          }
        }
      }
    } else if (resolved.plan === 'three') {
      const day = threeDayPlan?.days?.[resolved.day];
      if (!day) {
        setDraggedItem(null);
        setDropTarget(null);
        return;
      }
      saveUndo();
      const fromItems = [...(day.meals[fromMealIdx]?.items || [])];
      const itm = fromItems.splice(itemIdx, 1)[0];
      if (!itm) {
        setDraggedItem(null);
        setDropTarget(null);
        return;
      }
      // собираем обновлённые meals для этого дня
      const mealsCopy = day.meals.map((m: any, idx: number) => {
        if (idx === fromMealIdx) return { ...m, items: fromItems, totals: calcItemTotals(fromItems) };
        if (idx === toMealIdx) {
          const toItems = [...m.items, itm];
          return { ...m, items: toItems, totals: calcItemTotals(toItems) };
        }
        return m;
      });
      // если from и to одинаковые — уже обработали splice, просто обновляем один meal (выше) — но to==from уже пуш+сплайс в одном — поправим:
      // при совпадении from==to нам уже не нужно второй пуш; mealsCopy выше сделала дубль — исправим
      let finalMeals: any[];
      if (fromMealIdx === toMealIdx) {
        const items = [...(day.meals[fromMealIdx].items || [])];
        const moved = items.splice(itemIdx, 1)[0];
        if (moved) items.splice(toMealIdx, 0, moved); // для внутри одного приёма — просто перестановка внутри, но UI пока просто возвращает без перемещения внутри приёма
        finalMeals = day.meals.map((m: any, idx: number) =>
          idx === fromMealIdx ? { ...m, items, totals: calcItemTotals(items) } : m,
        );
      } else {
        finalMeals = mealsCopy;
      }
      const totals = calcMealTotals(finalMeals);
      // E7-фикс: placeholder-вызов updateMultiDayPlan удалён — он дублировал запись,
      // которую делает setThreeDayPlan ниже (двойная запись — риск рассинхрона).
      // напрямую ставим threeDayPlan
      setThreeDayPlan((prev: any) => {
        if (!prev?.days?.[resolved.day]) return prev;
        const days = [...prev.days];
        days[resolved.day] = { ...days[resolved.day], meals: finalMeals, totals };
        const allTotals = calcDaysTotals(days);
        return { ...prev, days, totals: allTotals };
      });
    } else if (resolved.plan === 'week') {
      const day = weekPlan?.days?.[resolved.day];
      if (!day) {
        setDraggedItem(null);
        setDropTarget(null);
        return;
      }
      saveUndo();
      const fromItemsOrig = [...(day.meals[fromMealIdx]?.items || [])];
      const itm = fromItemsOrig.splice(itemIdx, 1)[0];
      if (!itm) {
        setDraggedItem(null);
        setDropTarget(null);
        return;
      }
      const finalMeals = day.meals.map((m: any, idx: number) => {
        if (fromMealIdx === toMealIdx && idx === fromMealIdx) {
          const items = [...(day.meals[idx].items || [])];
          const moved2 = items.splice(itemIdx, 1)[0];
          if (moved2) items.push(moved2);
          return { ...m, items, totals: calcItemTotals(items) };
        }
        if (idx === fromMealIdx) return { ...m, items: fromItemsOrig, totals: calcItemTotals(fromItemsOrig) };
        if (idx === toMealIdx) {
          const toItems = [...m.items, itm];
          return { ...m, items: toItems, totals: calcItemTotals(toItems) };
        }
        return m;
      });
      const totals = calcMealTotals(finalMeals);
      setWeekPlan((prev: any) => {
        if (!prev?.days?.[resolved.day]) return prev;
        const days = [...prev.days];
        days[resolved.day] = { ...days[resolved.day], meals: finalMeals, totals };
        const allTotals = calcDaysTotals(days);
        return { ...prev, days, totals: allTotals };
      });
    }
    setDraggedItem(null);
    setDropTarget(null);
  };

  const CATEGORY_CLUSTERS: Record<string, string[]> = {
    protein: ['protein', 'dairy'],
    dairy: ['dairy', 'protein', 'fat'],
    grain: ['grain', 'carb', 'veg_fruit'],
    carb: ['carb', 'grain', 'veg_fruit'],
    veg_fruit: ['veg_fruit', 'carb', 'fat'],
    fat: ['fat', 'dairy', 'protein', 'veg_fruit'],
    supplement: ['supplement', 'protein', 'other'],
    fast_food: ['fast_food', 'other', 'grain', 'protein'],
    other: ['other', 'grain', 'fat'],
  };

  const findSimilarFoods = (item: any, count = 5) => {
    const nameMatch = (name: string, query: string) =>
      name?.toLowerCase().includes(query?.toLowerCase()) || query?.toLowerCase().includes(name?.toLowerCase());
    let food: any = findFoodById(item.id);
    if (!food) food = findFoodByName(item.name);
    if (!food) food = FOOD_DB.find((f) => f.name && item.name && nameMatch(f.name, item.name));
    if (!food) food = FOOD_DB.find((f) => item.name && f.name && nameMatch(item.name, f.name));
    if (!food) {
      const fallback = FOOD_DB.filter((f) => f.id !== item.id).slice(0, count);
      return fallback.map((f) => ({ ...f, score: 0 }));
    }
    const clusters = CATEGORY_CLUSTERS[food.category] || [food.category];
    let sameCat = FOOD_DB.filter(
      (f) => clusters.includes(f.category) && f.id !== food.id && f.category !== 'supplement',
    );
    if (sameCat.length < 3)
      sameCat = FOOD_DB.filter((f) => f.id !== food.id && f.category !== 'supplement').slice(0, 30);
    const scored = sameCat
      .map((f) => {
        const pDiff = Math.abs(f.protein - food.protein);
        const fDiff = Math.abs(f.fat - food.fat) * 0.5;
        const cDiff = Math.abs(f.carbs - food.carbs) * 0.3;
        const catBonus = f.category === food.category ? 0 : 5;
        const kDiff = Math.abs(f.kcal - food.kcal) * 0.1;
        const score = Math.round(pDiff + fDiff + cDiff + kDiff + catBonus);
        return { ...f, score };
      })
      .sort((a, b) => a.score - b.score)
      .slice(0, count);
    return scored;
  };

  // FIX button-audit: единая конвенция dayIdx — 0 = dayPlan, 1..3 = threeDayPlan.days[dayIdx-1],
  // 7..13 = weekPlan.days[dayIdx-7]. Раньше недельные дни 1..3 попадали в ветку threeDayPlan
  // (замена/удаление в недельном виде молча правили 3-дневную копию).
  const _resolvePlanDay = (dayIdx: number): { plan: any; day: number } | null => {
    if (dayIdx === 0) return { plan: 'day', day: 0 };
    if (dayIdx >= 7 && weekPlan) return { plan: 'week', day: dayIdx - 7 };
    if (dayIdx >= 1 && dayIdx <= 3 && threeDayPlan) return { plan: 'three', day: dayIdx - 1 };
    if (dayIdx >= 1 && dayIdx <= 3 && weekPlan) return { plan: 'week', day: dayIdx - 1 }; // fallback: нет threeDayPlan, но есть week
    return null;
  };

  // FIX button-audit: при открытии дня недели для редактирования dayPlan становится копией
  // этого дня; правки синхронизируются обратно в weekPlan (раньше терялись при возврате к неделе).
  const [weekEditDay, setWeekEditDay] = useState<number | null>(null);
  // B8: то же для 3-дневного плана (раньше такого указателя не было вовсе).
  const [threeEditDay, setThreeEditDay] = useState<number | null>(null);
  // E4-fix: правки недели (weekEditDay) в режиме месяца возвращаются в monthPlan[selectedWeek] —
  // раньше возврат к «Списку недель» затирал правки, т.к. monthPlan хранит собственные копии недель.
  // Генерация месяца не затрагивается: weekEditDay = null при генерации (сброс в generatePlan).
  useEffect(() => {
    if (!monthPlanMode || weekEditDay === null) return;
    if (!weekPlan?.days?.length || !monthPlan?.length) return;
    const wi = selectedWeek ?? 0;
    if (!monthPlan[wi] || monthPlan[wi] === weekPlan) return;
    setMonthPlan((prev) => {
      const next = [...prev];
      next[wi] = weekPlan;
      return next;
    });
    // monthPlan в deps: после setMonthPlan гард `monthPlan[wi] === weekPlan` останавливает повтор —
    // без депа синк мог не увидеть внешнее изменение monthPlan (stale-замыкание).
  }, [weekPlan, monthPlan, monthPlanMode, weekEditDay, selectedWeek]);
  const openWeekDayForEdit = (di: number) => {
    if (!weekPlan?.days?.[di]) return;
    try {
      setDayPlan(JSON.parse(JSON.stringify(weekPlan.days[di])));
    } catch {
      setDayPlan(weekPlan.days[di]);
    }
    setWeekEditDay(di);
    setThreeEditDay(null);
    setPlanDays(1);
    setSelectedDayIndex(di);
  };
  // FIX B8 (аудит 2026-10): симметрично неделе — открытие дня 3-дневного плана.
  // Раньше компоновщик копировал день в dayPlan и переключал planDays на 1, но НЕ
  // помечал, откуда день взят. Дальше правки (🕐 время, 📋 дубль, замена продукта)
  // писались только в dayPlan и терялись при возврате к 3 дням/неделе.
  const openThreeDayForEdit = (di: number) => {
    if (!threeDayPlan?.days?.[di]) return;
    try {
      setDayPlan(JSON.parse(JSON.stringify(threeDayPlan.days[di])));
    } catch {
      setDayPlan(threeDayPlan.days[di]);
    }
    setThreeEditDay(di);
    setWeekEditDay(null);
    setPlanDays(1);
    setSelectedDayIndex(di);
  };
  /**
   * Записать обновлённый список приёмов в конкретный день конкретного плана.
   * B8: единая точка записи для 🕐/📋 и прочих «приёмо-уровневых» операций,
   * чтобы они могли адресовать день по dayIdx (0 = dayPlan, 1..3 = three, 7..13 = week).
   */
  const _writeMealsToPlanDay = (planKey: 'week' | 'three', day: number, applyToMeals: (meals: any[]) => any[]) => {
    // B8: запись в конкретный день конкретного плана вынесена в чистый хелпер
    // (planner-plan-write.ts) — там же пересчитываются итоги дня и плана.
    if (planKey === 'week') {
      const next = writeMealsToPlanDay(weekPlan, day, applyToMeals);
      if (next) setWeekPlan(next);
      return;
    }
    const next = writeMealsToPlanDay(threeDayPlan, day, applyToMeals);
    if (next) setThreeDayPlan(next as any);
  };
  /** Нужно ли зеркалить правку в dayPlan (он — копия видимого дня). */
  const _shouldMirrorToDayPlan = (planKey: 'week' | 'three', day: number): boolean =>
    shouldMirrorToDayPlan(planKey, day, weekEditDay, threeEditDay);
  const switchPlanDays = (d: 1 | 3 | 7) => {
    if (d !== 1) {
      setWeekEditDay(null);
      setThreeEditDay(null);
    }
    setPlanDays(d);
  };
  /** FIX button-audit: после ручной правки пересчитываем покрытие микро — иначе печать и
   *  RDA-карточка показывали состав ДО правки (а дневная карточка — уже после). */
  const _withFreshMicro = (day: any) => {
    try {
      if (!day?.meals) return day;
      const items = day.meals.flatMap((m: any) => m.items || []);
      if (items.length === 0) return day;
      const totals = sumMicros(items as any, FOOD_DB as any);
      const cov = analyzeMicroCoverage(
        totals,
        (sex as any) || 'male',
        Number(weight) || 80,
        (phase as any) || 'course',
        !!day?.isTrainingDay,
      );
      const _staleHealthNote = '🔁 Состав дня изменён вручную — оценка health-score пересчитается при перегенерации (✨).';
      return {
        ...day,
        microSummary: { ...(day.microSummary || {}), coverage: cov.coverage, knownRatio: cov.knownRatio },
        // FIX button-audit: health-score движка считался на сгенерированном составе; после
        // ручной правки он не пересчитывается — помечаем честно, чтобы UI не выдавал его
        // за оценку текущей тарелки.
        healthScoreStale: true,
        notes: [...(day.notes || []), _staleHealthNote],
        proNotes: [...(day.proNotes || []), _staleHealthNote],
      };
    } catch {
      return day;
    }
  };
  const _applyDayPlanMealUpdate = (
    mealIdx: number,
    updater: (items: any[]) => any[],
    opts?: { compositionChange?: boolean },
  ) => {
    // P1-правки: если СОСТАВ приёма изменён вручную (добавлен/заменён/удалён продукт),
    // recipeApplied на приёме больше не описывает реальность — карточка готовки показывала
    // ингредиенты рецепта, которых в приёме уже нет. Сбрасываем provenance.
    // Правка ТОЛЬКО граммовки состав не меняет — рецепт остаётся источником (не сбрасываем).
    // Путь применения рецепта (_applyDayPlanMealUpdate не использует) — не затронут.
    const _applyMeta = (day: any) => {
      if (!opts?.compositionChange || !day?.meals) return day;
      return {
        ...day,
        meals: day.meals.map((m: any, i: number) => {
          if (i !== mealIdx || (!m.recipeApplied && !m.recipeAppliedData && !m.recipeApplied2 && !m.recipeAppliedData2))
            return m;
          const { recipeApplied, recipeAppliedData, recipeApplied2, recipeAppliedData2, ...rest } = m;
          return rest;
        }),
      };
    };
    setDayPlan((prev: any) => _withFreshMicro(_applyMeta(updateMealsInPlan(prev, mealIdx, updater))));
    if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
      updateMultiDayPlan(weekPlan, weekEditDay, mealIdx, updater, opts?.compositionChange);
    }
    // B8: правки, сделанные из карточки «3 дня»/компоновщика, обязаны доехать
    // и до threeDayPlan — раньше они жили только в dayPlan и терялись.
    // updateMultiDayPlan сам выбирает нужный сеттер по длине days (3 > threeDayPlan).
    if (threeEditDay !== null && threeDayPlan?.days?.[threeEditDay]) {
      updateMultiDayPlan(threeDayPlan as any, threeEditDay, mealIdx, updater, opts?.compositionChange);
    }
  };

  // FIX per100 + dedup: честный per100 расчёт + защита от дубля (две каши)
  // P1-01/P1-02/P1-06/P1-08: единый гейт ограничений для РУЧНЫХ операций.
  // Автогенерация ограничения соблюдает, а ручные «добавить/заменить/быстрое комбо»
  // шли мимо них — продукт с аллергеном молока/исключённый/не-веганский попадал в план.
  // Канон — planner-restrictions (тот же резолвер, что у движка генерации).
  const _manualFoodBlockReason = (foodId: string): string | null => {
    if (!foodId) return null;
    try {
      if ((excludedFoods || []).includes(foodId)) return 'продукт в списке исключённых';
      if (resolveAllExcludedFoodIds(FOOD_DB, allergens || [], dietPrefs || []).has(foodId))
        return 'продукт не проходит аллергены/рацион';
      const food = findFoodById(foodId);
      if (food && !matchesCategoryPref(food, { preferred: [], excluded: excludedCategories || [] }))
        return 'категория продукта исключена';
      if ((dietPrefs || []).includes('vegetarian') && FOOD_ALLERGEN_DIET[foodId]?.isVegetarian === false)
        return 'продукт не подходит для вегетарианского рациона';
      return null;
    } catch {
      return null;
    }
  };
  const _blockManualFood = (name: string, reason: string): boolean => {
    try {
      setErrorMsg(`«${name}» нельзя добавить: ${reason}. Выберите другой продукт.`);
      setTimeout(() => setErrorMsg(null), 3000);
    } catch {}
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast('⛔ Продукт заблокирован ограничениями', 'warning');
    return true;
  };

  const addFoodToMeal = (dayIdx: number, mealIdx: number, food: any) => {
    if (!food || !food.name) return;
    const _block = _manualFoodBlockReason(food.id);
    if (_block) {
      _blockManualFood(food.name, _block);
      return;
    }
    const resolved = _resolvePlanDay(dayIdx);
    if (!resolved) return;
    const dayData =
      resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan?.days?.[resolved.day]
          : weekPlan?.days?.[resolved.day];
    if (!dayData?.meals?.[mealIdx]) return;
    // dedup: тот же id уже в приёме — не плодим дубли, предлагаем изменить граммовку
    if (dayData.meals[mealIdx].items.some((it: any) => it.id === food.id)) {
      try {
        setErrorMsg('Этот продукт уже в приёме — измените граммовку');
        setTimeout(() => setErrorMsg(null), 2500);
      } catch {}
      return;
    }
    saveUndo();
    // per100 invariant: граммы из servingSize (30г для порошка) или 100г, spice ≤10г
    let grams = parseServingSizeGrams(food.servingSize);
    if (!grams || !Number.isFinite(grams) || grams <= 0) grams = 100;
    // spice/other limit 10г (корица 247ккал/100г → 37г абсурд)
    if (food.category === 'other' && grams > 10) grams = 10;
    if (food.id && String(food.id).startsWith('spice_') && grams > 10) grams = 10;
    const ratio = grams / 100;
    const leuPer100 =
      (food as any).amino_acid_profile_100g?.leucine_mg ??
      (food.micros?.Leucine != null ? (food.micros.Leucine as number) : Math.round((food.protein || 0) * 75));
    const _p = Math.round((food.protein || 0) * ratio * 10) / 10;
    const _f = Math.round((food.fat || 0) * ratio * 10) / 10;
    const _c = Math.round((food.carbs || 0) * ratio * 10) / 10;
    // KBЖУ-консистентность ≤3%: kcal из формулы
    const item = {
      name: food.name,
      id: food.id,
      amount: grams,
      kcal: Math.round(4 * _p + 9 * _f + 4 * _c),
      p: _p,
      f: _f,
      c: _c,
      fiber: Math.round((food.fiber || 0) * ratio * 10) / 10,
      leucine_mg: Math.round(leuPer100 * ratio),
    };
    if (resolved.plan === 'day') {
      _applyDayPlanMealUpdate(mealIdx, (items) => [...items, item], { compositionChange: true });
    } else if (resolved.plan === 'three') {
      updateMultiDayPlan(threeDayPlan, resolved.day, mealIdx, (items) => [...items, item], true);
    } else if (resolved.plan === 'week') {
      updateMultiDayPlan(weekPlan, resolved.day, mealIdx, (items) => [...items, item], true);
    }
  };

  // E7: быстрый «порошок + хлопья» в перекус — протеин-изолят + овсяные хлопья с фиксированной дозировкой.
  const addSnackComboToMeal = (dayIdx: number, mealIdx: number) => {
    const resolved = _resolvePlanDay(dayIdx);
    if (!resolved) return;
    const dayData =
      resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan?.days?.[resolved.day]
          : weekPlan?.days?.[resolved.day];
    if (!dayData?.meals?.[mealIdx]) return;
    const mk = (f: any, grams: number) => {
      const p = Math.round(((f.protein || 0) * grams) / 100),
        f2 = Math.round(((f.fat || 0) * grams) / 100),
        c = Math.round(((f.carbs || 0) * grams) / 100);
      return {
        name: f.name,
        id: f.id,
        amount: grams,
        kcal: Math.round(4 * p + 9 * f2 + 4 * c),
        p,
        f: f2,
        c,
        fiber: Math.round(((f.fiber || 0) * grams) / 100),
      };
    };
    const whey = findFoodById('whey_isolate') || findFoodById('whey_protein');
    // E3b: единый учёт графика (в т.ч. смены) вместо локальной копии без shift_*.
    const isWorkDayForAdd = isWorkDayForIndex(dayIdx, {
      enabled: workScheduleEnabled,
      scheduleType: workScheduleType,
      workDays,
      dowBase: 0,
    });
    const usePortable = workFood === 'portable' && isWorkDayForAdd;
    const oats = findFoodById(usePortable ? 'oats_dry' : 'oats') || findFoodById('oats_dry') || findFoodById('oats');
    const additions = [] as any[];
    if (whey) {
      const _r = _manualFoodBlockReason(whey.id);
      if (_r) _blockManualFood(whey.name, _r);
      else additions.push(mk(whey, 30));
    }
    if (oats) {
      const _r = _manualFoodBlockReason(oats.id);
      if (_r) _blockManualFood(oats.name, _r);
      else additions.push(mk(oats, usePortable ? 70 : 50));
    }
    // полноценная еда на работе — добавляем орехи/фрукт для баланса
    if (usePortable) {
      const alm = findFoodById('almonds');
      if (alm && !_manualFoodBlockReason(alm.id)) additions.push(mk(alm, 15));
    }
    if (additions.length === 0) return;
    // P1b: комбо — единый коктейль (порошок + хлопья[/орехи]), а не россыпь строк.
    const _grp = 'protein:snack-combo';
    for (const a of additions) (a as any)._cocktail = { kind: 'protein', name: '🥤 Протеиновый коктейль', group: _grp };
    saveUndo();
    const apply = (items: any[]) => [...items, ...additions];
    if (resolved.plan === 'day') {
      _applyDayPlanMealUpdate(mealIdx, apply, { compositionChange: true });
    } else if (resolved.plan === 'three') {
      updateMultiDayPlan(threeDayPlan, resolved.day, mealIdx, apply, true);
    } else if (resolved.plan === 'week') {
      updateMultiDayPlan(weekPlan, resolved.day, mealIdx, apply, true);
    }
  };

  const replaceFoodItem = (dayIdx: number, mealIdx: number, itemIdx: number, newFood: any) => {
    if (!newFood || typeof newFood !== 'object' || !newFood.name) return; // FIX button-audit: guard
    const _block = _manualFoodBlockReason(newFood.id);
    if (_block) {
      _blockManualFood(newFood.name, _block);
      return;
    }
    const resolved = _resolvePlanDay(dayIdx);
    if (!resolved) return;
    const dayData =
      resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan?.days?.[resolved.day]
          : weekPlan?.days?.[resolved.day];
    if (!dayData?.meals?.[mealIdx]?.items?.[itemIdx]) return;
    saveUndo();
    const old = dayData.meals[mealIdx].items[itemIdx];
    // P1-фикс: оживляем адаптивную историю замен. recordReplacement раньше не вызывался
    // ниоткуда → getDeprioritizedIds() всегда пуст → механизм «часто заменяемые продукты
    // деприоритизируются» был мёртв. Считаем замену, только если продукт реально сменился.
    try {
      if (old?.id && newFood.id && old.id !== newFood.id) recordReplacement(old.id);
    } catch {}
    // Smart Swap + авто-доводка дня: масштабируем новый продукт по ведущему макросу (Б/У/Ж/ккал)
    // в разумных порционных рамках и балансируем день через polishDayBilateral.
    const _dayT = (dayData as any)?.dayTargets;
    const _swapTargets = {
      kcal: Number(_dayT?.kcal) || Number(effectiveKcal) || 0,
      p: Number(_dayT?.p) || Number(effectiveP) || 0,
      f: Number(_dayT?.f) || Number(effectiveF) || 0,
      c: Number(_dayT?.c) || Number(effectiveC) || 0,
    };
    const _swapRes = applySmartSwapAndRebalance(dayData.meals, mealIdx, itemIdx, newFood, _swapTargets, {
      weightKg: weight,
      budget,
      fiberCapG: typeof _dayT?.fiberCapG === 'number' ? _dayT.fiberCapG : undefined,
    });
    const _stripReplacedRecipe = (day: any) => {
      if (!day?.meals) return day;
      return {
        ...day,
        meals: _swapRes.meals,
        totals: calcMealTotals(_swapRes.meals),
      };
    };
    if (resolved.plan === 'day') {
      setDayPlan((prev: any) => (prev ? _withFreshMicro(_stripReplacedRecipe(prev)) : prev));
      if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
        _writeMealsToPlanDay('week', weekEditDay, () => _swapRes.meals);
      }
      if (threeEditDay !== null && threeDayPlan?.days?.[threeEditDay]) {
        _writeMealsToPlanDay('three', threeEditDay, () => _swapRes.meals);
      }
    } else if (resolved.plan === 'three') {
      _writeMealsToPlanDay('three', resolved.day, () => _swapRes.meals);
      if (_shouldMirrorToDayPlan('three', resolved.day)) {
        setDayPlan((prev: any) => (prev ? _withFreshMicro(_stripReplacedRecipe(prev)) : prev));
      }
    } else if (resolved.plan === 'week') {
      _writeMealsToPlanDay('week', resolved.day, () => _swapRes.meals);
      if (_shouldMirrorToDayPlan('week', resolved.day)) {
        setDayPlan((prev: any) => (prev ? _withFreshMicro(_stripReplacedRecipe(prev)) : prev));
      }
    }
  };

  const updateItemAmount = (dayIdx: number, mealIdx: number, itemIdx: number, newAmount: number) => {
    const resolved = _resolvePlanDay(dayIdx);
    if (!resolved) return;
    const dayData =
      resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan?.days?.[resolved.day]
          : weekPlan?.days?.[resolved.day];
    if (!dayData?.meals?.[mealIdx]?.items?.[itemIdx]) {
      setEditItem(null);
      return;
    }
    const it = dayData.meals[mealIdx].items[itemIdx];
    // P1-undo: правка граммовки раньше шла БЕЗ saveUndo — изменение нельзя было отменить
    // (все соседние операции — добавление/замена/удаление — снимок делали).
    saveUndo();
    // spice hard cap 10г
    let amt = Math.max(1, newAmount);
    if (String(it.id || '').startsWith('spice_') && amt > 10) amt = 10;
    const ratio = amt / Math.max(1, it.amount || 1);
    const scaled = {
      ...it,
      amount: amt,
      kcal: Math.round((it.kcal || 0) * ratio),
      p: Math.round((it.p || 0) * ratio),
      f: Math.round((it.f || 0) * ratio),
      c: Math.round((it.c || 0) * ratio),
      fiber: Math.round((it.fiber || 0) * ratio),
      leucine_mg: Math.round((it.leucine_mg || 0) * ratio),
      // Соль следует за порцией (иначе «уменьшил вдвое — соли столько же»).
      na: naAfterResize(it, amt),
    };
    if (resolved.plan === 'day') {
      _applyDayPlanMealUpdate(mealIdx, (items) => {
        items[itemIdx] = scaled;
        return items;
      });
    } else if (resolved.plan === 'three') {
      updateMultiDayPlan(threeDayPlan, resolved.day, mealIdx, (items) => {
        items[itemIdx] = scaled;
        return items;
      });
    } else if (resolved.plan === 'week') {
      updateMultiDayPlan(weekPlan, resolved.day, mealIdx, (items) => {
        items[itemIdx] = scaled;
        return items;
      });
    }
    setEditItem(null);
  };

  const removeFoodItem = (dayIdx: number, mealIdx: number, itemIdx: number) => {
    const resolved = _resolvePlanDay(dayIdx);
    if (!resolved) return;
    const dayData =
      resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan?.days?.[resolved.day]
          : weekPlan?.days?.[resolved.day];
    if (!dayData?.meals?.[mealIdx]?.items?.[itemIdx]) return;
    saveUndo();
    if (resolved.plan === 'day') {
      _applyDayPlanMealUpdate(mealIdx, (items) => items.filter((_: any, i: number) => i !== itemIdx), {
        compositionChange: true,
      });
    } else if (resolved.plan === 'three') {
      updateMultiDayPlan(
        threeDayPlan,
        resolved.day,
        mealIdx,
        (items) => items.filter((_: any, i: number) => i !== itemIdx),
        true,
      );
    } else if (resolved.plan === 'week') {
      updateMultiDayPlan(
        weekPlan,
        resolved.day,
        mealIdx,
        (items) => items.filter((_: any, i: number) => i !== itemIdx),
        true,
      );
    }
  };

  // ─── Режим «по рецептам»: синк закупок + выбор варианта / другие варианты ───
  // F: закупки всегда отражают фактическое содержимое планов (в т.ч. ингредиенты рецептов)
  const syncShoppingListFromPlans = () => {
    try {
      let plans: any[] = [];
      if (planDays >= 7 && weekPlan?.days?.length) plans = weekPlan.days;
      else if (planDays >= 3 && threeDayPlan?.days?.length) plans = threeDayPlan.days;
      else if (dayPlan) plans = [dayPlan];
      if (plans.length > 0) setShoppingList(buildShoppingFromPlans(plans));
    } catch {}
  };

  /** Пересборка приёма из выбранного варианта рецепта + ребаланс дня до ±3%. */
  const rebuildMealsWithRecipeOption = (
    mealsSrc: any[],
    mealIdx: number,
    optionName: string,
  ): { ok: boolean; meals?: any[]; notes?: string[] } => {
    if (!Array.isArray(mealsSrc) || mealIdx < 0 || mealIdx >= mealsSrc.length) return { ok: false };
    const m = mealsSrc[mealIdx];
    const flat: FlatRecipeOption | undefined = (m?.recipeOptions || []).find(
      (o: FlatRecipeOption) => o?.name === optionName,
    );
    if (!flat) return { ok: false };
    const _tgt = m?.target || { p: m?.totals?.p ?? 30, c: m?.totals?.c ?? 40, f: m?.totals?.f ?? 15 };
    const _tKcal = m?.totals?.kcal || Math.round((_tgt.p || 0) * 4 + (_tgt.c || 0) * 4 + (_tgt.f || 0) * 9) || 300;
    const scaled = scaleRecipeToTarget(
      rebuildRecipeFromFlat(flat),
      { kcal: _tKcal, p: _tgt.p || 30, f: _tgt.f || 15, c: _tgt.c || 40 },
      weight,
    );
    const items = scaled ? scaled.items : buildRecipeMealItems(rebuildRecipeFromFlat(flat));
    if (!items || items.length === 0) return { ok: false };
    const flatScaled: FlatRecipeOption = scaled ? { ...flat, appliedScale: scaled.scale } : flat;
    const next = mealsSrc.map((x: any, i: number) =>
      i === mealIdx
        ? {
            ...x,
            items,
            totals: totalsAfterGramChange({ ...x, items }),
            recipeApplied: flat.name,
            recipeAppliedData: flatScaled,
          }
        : x,
    );
    const pre = sumDayTotals(next as any);
    const rb = rebalanceDayAfterRecipes(
      next as any,
      {
        kcal: effectiveKcal > 0 ? effectiveKcal : pre.kcal,
        p: effectiveP > 0 ? effectiveP : pre.p,
        f: effectiveF > 0 ? effectiveF : pre.f,
        c: effectiveC > 0 ? effectiveC : pre.c,
      },
      { excludedIds: _excludedIdsRef.current },
    );
    return { ok: true, meals: rb.meals as any[], notes: rb.notes };
  };

  const sumMultiTotals = (days: any[]) => {
    const t: any = {
      kcal: days.reduce((s: number, d: any) => s + (d.totals?.kcal || 0), 0),
      p: days.reduce((s: number, d: any) => s + (d.totals?.p || 0), 0),
      f: days.reduce((s: number, d: any) => s + (d.totals?.f || 0), 0),
      c: days.reduce((s: number, d: any) => s + (d.totals?.c || 0), 0),
    };
    // §8.143 п. 10.6 (ревью): без натрия дубль/удаление приёма, смена времени и смена
    // варианта рецепта гасили `na` недели/трёхдневки, хотя видимый день его сохранял —
    // один и тот же день жил в двух состояниях. Правило одно на проект — `sumKnownNa`.
    const naSum = sumKnownNa(days, (d: any) => d?.totals);
    if (naSum > 0) t.na = naSum;
    return t;
  };

  /** ♻️ Пропуск приёма: удаляем и пересобираем день — недобор закрывается топ-апами
   *  в гибкие слоты (ребаланс ±3%), рецепт-дни защищены. Работает во всех режимах. */
  const removeMealRebalanced = (dayIdx: number, mealIdx: number) => {
    saveUndo();
    const rebuildWithoutMeal = (
      mealsSrc: any[] | undefined,
    ): { ok: boolean; meals?: any[]; removedLabel?: string; removedKcal?: number; notes?: string[] } => {
      if (!Array.isArray(mealsSrc) || mealIdx < 0 || mealIdx >= mealsSrc.length) return { ok: false };
      const removed = mealsSrc[mealIdx];
      const remaining = mealsSrc.filter((_, i) => i !== mealIdx);
      if (remaining.length === 0) return { ok: false };
      const pre = sumDayTotals(remaining as any);
      const rb = rebalanceDayAfterRecipes(
        remaining as any,
        {
          kcal: effectiveKcal > 0 ? effectiveKcal : pre.kcal,
          p: effectiveP > 0 ? effectiveP : pre.p,
          f: effectiveF > 0 ? effectiveF : pre.f,
          c: effectiveC > 0 ? effectiveC : pre.c,
        },
        { excludedIds: _excludedIdsRef.current },
      );
      const notes = [
        `♻️ Приём «${removed.label || 'Приём'}» (${Math.round(removed.totals?.kcal || 0)} ккал) пропущен — день пересобран`,
        ...rb.notes,
      ];
      return {
        ok: true,
        meals: rb.meals as any[],
        removedLabel: removed.label,
        removedKcal: removed.totals?.kcal || 0,
        notes,
      };
    };
    const attachNotes = (day: any, notes: string[]) => ({ ...day, proNotes: [...(day.proNotes || []), ...notes] });

    if (dayIdx === 0) {
      const res = rebuildWithoutMeal(dayPlan?.meals);
      if (!res.ok || !res.meals) return;
      let weekDaysUpdated: any[] | null = null;
      if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
        const wres = rebuildWithoutMeal(weekPlan.days[weekEditDay].meals);
        const days = [...weekPlan.days];
        days[weekEditDay] =
          wres.ok && wres.meals
            ? attachNotes(
                { ...days[weekEditDay], meals: wres.meals, totals: sumDayTotals(wres.meals as any) },
                res.notes ?? [],
              )
            : attachNotes({ ...dayPlan, meals: res.meals, totals: sumDayTotals(res.meals as any) }, res.notes ?? []);
        setWeekPlan({ ...weekPlan, days, totals: sumMultiTotals(days) });
        weekDaysUpdated = days;
      }
      // FIX button-audit: «пропустить приём» в открытом 3-дневном дне раньше жило только в
      // dayPlan (ветки threeEditDay не было) — после возврата к «3 дня» приём возвращался.
      if (threeEditDay !== null && threeDayPlan?.days?.[threeEditDay]) {
        const tres = rebuildWithoutMeal(threeDayPlan.days[threeEditDay].meals);
        if (tres.ok && tres.meals) {
          const days3 = [...threeDayPlan.days];
          days3[threeEditDay] = attachNotes(
            { ...threeDayPlan.days[threeEditDay], meals: tres.meals, totals: sumDayTotals(tres.meals as any) },
            tres.notes ?? [],
          );
          setThreeDayPlan({ ...threeDayPlan, days: days3, totals: sumMultiTotals(days3) });
        }
      }
      setDayPlan(
        attachNotes({ ...dayPlan, meals: res.meals, totals: sumDayTotals(res.meals as any) }, res.notes ?? []),
      );
      const visiblePlans: any[] =
        planDays >= 7 && weekPlan?.days?.length
          ? (weekDaysUpdated ?? weekPlan.days)
          : planDays >= 3 && threeDayPlan?.days?.length
            ? threeDayPlan.days.map((d: any, i: number) =>
                i === selectedDayIndex
                  ? attachNotes(
                      { ...dayPlan, meals: res.meals, totals: sumDayTotals(res.meals as any) },
                      res.notes ?? [],
                    )
                  : d,
              )
            : [attachNotes({ ...dayPlan, meals: res.meals, totals: sumDayTotals(res.meals as any) }, res.notes ?? [])];
      setShoppingList(buildShoppingFromPlans(visiblePlans));
      refreshRecipeCookingCardIfActive(
        attachNotes({ ...dayPlan, meals: res.meals, totals: sumDayTotals(res.meals as any) }, res.notes ?? []),
        threeDayPlan,
        weekDaysUpdated ? { days: weekDaysUpdated } : weekPlan,
      );
    } else {
      const resolved = _resolvePlanDay(dayIdx);
      if (!resolved || resolved.plan === 'day') return;
      const srcPlan: any = resolved.plan === 'three' ? threeDayPlan : weekPlan;
      if (!srcPlan?.days?.[resolved.day]) return;
      const days = [...srcPlan.days];
      const res = rebuildWithoutMeal(days[resolved.day].meals);
      if (!res.ok || !res.meals) return;
      days[resolved.day] = attachNotes(
        { ...days[resolved.day], meals: res.meals, totals: sumDayTotals(res.meals as any) },
        res.notes ?? [],
      );
      const updated = { ...srcPlan, days, totals: sumMultiTotals(days) };
      if (resolved.plan === 'three') setThreeDayPlan(updated);
      else setWeekPlan(updated);
      if (resolved.plan === 'week') setDayPlan(days[resolved.day]);
      else if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day]);
      setShoppingList(buildShoppingFromPlans(days));
      refreshRecipeCookingCardIfActive(
        resolved.plan === 'week' ? days[resolved.day] : dayPlan,
        resolved.plan === 'three' ? updated : threeDayPlan,
        resolved.plan === 'week' ? updated : weekPlan,
      );
    }
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast('♻️ День пересобран без пропущенного приёма', 'success');
  };

  /** P4b: 🎯-цель приёма применяется СРАЗУ к текущему дню (раньше — только localStorage
   * до следующей генерации, текущий приём не менялся). Рескейл приёма к цели через
   * applyMealTargetOverrides (кламп 0.7–1.4 + инвариант дня ±5%) + синк недели/закупок. */
  const applyMealTargetNow = (label: string, dayIdx?: number) => {
    let ov: { label: string; p?: number; f?: number; c?: number } | undefined;
    try {
      const cur: any[] = JSON.parse(localStorage.getItem('he_meal_target_overrides') || '[]');
      ov = cur.find((o: any) => o && o.label === label);
    } catch {
      ov = undefined;
    }
    if (!ov || (ov.p == null && ov.f == null && ov.c == null)) return;
    const di = dayIdx ?? 0;
    const dayTargets = {
      kcal: effectiveKcal > 0 ? effectiveKcal : 0,
      p: effectiveP > 0 ? effectiveP : 0,
      f: effectiveF > 0 ? effectiveF : 0,
      c: effectiveC > 0 ? effectiveC : 0,
    };
    saveUndo();
    if (di === 0) {
      if (!dayPlan?.meals?.length) return;
      const applied = applyMealTargetOverrides(dayPlan.meals as any, [ov] as any, dayTargets as any);
      const nextDay = { ...dayPlan, meals: applied.meals, totals: sumDayTotals(applied.meals as any) };
      setDayPlan(nextDay as any);
      if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
        const days = [...weekPlan.days];
        days[weekEditDay] = { ...days[weekEditDay], meals: applied.meals, totals: sumDayTotals(applied.meals as any) };
        setWeekPlan({ ...weekPlan, days, totals: sumMultiTotals(days) });
        setShoppingList(buildShoppingFromPlans(days));
      } else {
        setShoppingList(buildShoppingFromPlans([nextDay]));
      }
    } else {
      const resolved = _resolvePlanDay(di);
      if (!resolved || (resolved as any).plan === 'day') return;
      const srcPlan: any = (resolved as any).plan === 'three' ? threeDayPlan : weekPlan;
      const rday: number = (resolved as any).day;
      if (!srcPlan?.days?.[rday]) return;
      const applied = applyMealTargetOverrides(srcPlan.days[rday].meals as any, [ov] as any, dayTargets as any);
      const days = [...srcPlan.days];
      days[rday] = { ...days[rday], meals: applied.meals, totals: sumDayTotals(applied.meals as any) };
      const updated = { ...srcPlan, days, totals: sumMultiTotals(days) };
      if ((resolved as any).plan === 'three') setThreeDayPlan(updated);
      else setWeekPlan(updated);
      setDayPlan(days[rday] as any);
      setShoppingList(buildShoppingFromPlans(days));
    }
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast(`🎯 Цель «${label}» применена к текущему дню`, 'success');
  };

  // Эпик E: единые операции правки дня, синхронные в weekPlan при weekEditDay
  // (раньше 🕒-время/дубль из MealListRender и QuickControls писали только dayPlan —
  // правки недели терялись при возврате).
  //
  // FIX B8 (аудит 2026-10): добавлен необязательный `dayIdx` и синк в threeDayPlan.
  // До этого функция не знала, о каком дне речь, и умела писать только в dayPlan /
  // weekPlan[weekEditDay]. В 3-дневном плане и в компоновщике (после открытия дня
  // недели без weekEditDay) правки времени и дубль приёма терялись.
  const updateMealTime = (mealIdx: number, time: string, dayIdx?: number) => {
    saveUndo();
    const applyTime = (meals: any[]) => meals.map((m: any, i: number) => (i === mealIdx ? { ...m, time } : m));
    const _resolved = typeof dayIdx === 'number' && dayIdx > 0 ? _resolvePlanDay(dayIdx) : null;
    if (_resolved && _resolved.plan !== 'day') {
      const key: 'week' | 'three' = _resolved.plan === 'week' ? 'week' : 'three';
      _writeMealsToPlanDay(key, _resolved.day, applyTime);
      if (_shouldMirrorToDayPlan(key, _resolved.day)) {
        setDayPlan((prev: any) => {
          if (!prev?.meals?.[mealIdx]) return prev;
          const meals = applyTime(prev.meals);
          return { ...prev, meals, totals: sumDayTotals(meals as any) };
        });
      }
      return;
    }
    setDayPlan((prev: any) => {
      if (!prev?.meals?.[mealIdx]) return prev;
      const meals = applyTime(prev.meals);
      return { ...prev, meals, totals: sumDayTotals(meals as any) };
    });
    if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
      const days = [...weekPlan.days];
      const d = JSON.parse(JSON.stringify(days[weekEditDay]));
      if (d?.meals?.[mealIdx]) {
        d.meals = applyTime(d.meals);
        d.totals = sumDayTotals(d.meals);
        days[weekEditDay] = d;
        setWeekPlan({ ...weekPlan, days, totals: sumMultiTotals(days) });
      }
    }
    if (threeEditDay !== null && threeDayPlan?.days?.[threeEditDay]) {
      const days = [...threeDayPlan.days];
      const d = JSON.parse(JSON.stringify(days[threeEditDay]));
      if (d?.meals?.[mealIdx]) {
        d.meals = applyTime(d.meals);
        d.totals = sumDayTotals(d.meals);
        days[threeEditDay] = d;
        setThreeDayPlan({ ...threeDayPlan, days, totals: sumMultiTotals(days) } as any);
      }
    }
  };

  const duplicateMeal = (mealIdx: number, dayIdx?: number) => {
    // B8: источник берём из адресованного дня (если он задан), иначе из dayPlan
    const _resolved = typeof dayIdx === 'number' && dayIdx > 0 ? _resolvePlanDay(dayIdx) : null;
    const _srcDay =
      _resolved && _resolved.plan !== 'day'
        ? _resolved.plan === 'week'
          ? weekPlan?.days?.[_resolved.day]
          : threeDayPlan?.days?.[_resolved.day]
        : dayPlan;
    const src = _srcDay?.meals?.[mealIdx];
    if (!src) return;
    saveUndo();
    const insertAfter = (meals: any[]): any[] => {
      const copy = JSON.parse(JSON.stringify(src));
      copy.label = (copy.label || 'Приём') + ' (копия)';
      const [h, m2] = (copy.time || '12:00').split(':').map(Number);
      const t = h * 60 + m2 + 30;
      copy.time = `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      const out = meals.slice();
      out.splice(Math.min(mealIdx + 1, out.length), 0, copy);
      return out;
    };
    if (_resolved && _resolved.plan !== 'day') {
      const key: 'week' | 'three' = _resolved.plan === 'week' ? 'week' : 'three';
      _writeMealsToPlanDay(key, _resolved.day, insertAfter);
      if (_shouldMirrorToDayPlan(key, _resolved.day)) {
        setDayPlan((prev: any) => {
          if (!prev?.meals) return prev;
          const meals = insertAfter(prev.meals);
          return { ...prev, meals, totals: sumDayTotals(meals as any) };
        });
      }
    } else {
      setDayPlan((prev: any) => {
        if (!prev?.meals) return prev;
        const meals = insertAfter(prev.meals);
        return { ...prev, meals, totals: sumDayTotals(meals as any) };
      });
      if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
        const days = [...weekPlan.days];
        const d = JSON.parse(JSON.stringify(days[weekEditDay]));
        if (d?.meals) {
          d.meals = insertAfter(d.meals);
          d.totals = sumDayTotals(d.meals);
          days[weekEditDay] = d;
          setWeekPlan({ ...weekPlan, days, totals: sumMultiTotals(days) });
        }
      }
      if (threeEditDay !== null && threeDayPlan?.days?.[threeEditDay]) {
        const days = [...threeDayPlan.days];
        const d = JSON.parse(JSON.stringify(days[threeEditDay]));
        if (d?.meals) {
          d.meals = insertAfter(d.meals);
          d.totals = sumDayTotals(d.meals);
          days[threeEditDay] = d;
          setThreeDayPlan({ ...threeDayPlan, days, totals: sumMultiTotals(days) } as any);
        }
      }
    }
    if (typeof (window as any).showToast === 'function') (window as any).showToast('📋 Приём продублирован', 'success');
  };

  const pickRecipeOption = (dayIdx: number, mealIdx: number, optionName: string) => {
    saveUndo();
    if (dayIdx === 0) {
      const res = rebuildMealsWithRecipeOption(dayPlan?.meals || [], mealIdx, optionName);
      if (!res.ok || !res.meals) return;
      const newDay = { ...dayPlan, meals: res.meals, totals: sumDayTotals(res.meals as any) };
      // FIX button-audit: синхронизация правки обратно в недельный план
      let weekDaysUpdated: any[] | null = null;
      if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
        const days = [...weekPlan.days];
        const wres = rebuildMealsWithRecipeOption(days[weekEditDay].meals || [], mealIdx, optionName);
        days[weekEditDay] = wres.ok && wres.meals ? { ...days[weekEditDay], meals: wres.meals } : newDay;
        setWeekPlan({ ...weekPlan, days, totals: sumMultiTotals(days) });
        weekDaysUpdated = days;
      }
      setDayPlan(newDay);
      // F: закупки пересчитываются из ВСЕХ видимых дней плана (отредактированный день
      // подставлен), а не только из одного дня — иначе список «сжимался» до дня правки.
      const visiblePlans: any[] =
        planDays >= 7 && weekPlan?.days?.length
          ? (weekDaysUpdated ?? weekPlan.days)
          : planDays >= 3 && threeDayPlan?.days?.length
            ? threeDayPlan.days.map((d: any, i: number) => (i === selectedDayIndex ? newDay : d))
            : [newDay];
      setShoppingList(buildShoppingFromPlans(visiblePlans));
      // A4: открытая карточка готовки следует за выбранным рецептом
      refreshRecipeCookingCardIfActive(newDay, threeDayPlan, weekDaysUpdated ? { days: weekDaysUpdated } : weekPlan);
    } else {
      const resolved = _resolvePlanDay(dayIdx);
      if (!resolved || resolved.plan === 'day') return;
      const srcPlan: any = resolved.plan === 'three' ? threeDayPlan : weekPlan;
      if (!srcPlan?.days?.[resolved.day]) return;
      const days = [...srcPlan.days];
      const res = rebuildMealsWithRecipeOption(days[resolved.day].meals || [], mealIdx, optionName);
      if (!res.ok || !res.meals) return;
      days[resolved.day] = { ...days[resolved.day], meals: res.meals, totals: sumDayTotals(res.meals as any) };
      const updated = { ...srcPlan, days, totals: sumMultiTotals(days) };
      if (resolved.plan === 'three') setThreeDayPlan(updated);
      else setWeekPlan(updated);
      if (resolved.plan === 'week') setDayPlan(days[resolved.day]);
      else if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day]);
      setShoppingList(buildShoppingFromPlans(days));
      // A4: открытая карточка готовки следует за выбранным рецептом
      refreshRecipeCookingCardIfActive(
        resolved.plan === 'week' ? days[resolved.day] : dayPlan,
        resolved.plan === 'three' ? updated : threeDayPlan,
        resolved.plan === 'week' ? updated : weekPlan,
      );
    }
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast('🍳 Рацион перестроен под рецепт', 'success');
    setRecipePickerMeal(null);
  };

  const moreRecipeOptions = (dayIdx: number, mealIdx: number) => {
    let cur: any = null;
    if (dayIdx === 0) cur = dayPlan;
    else {
      const resolved = _resolvePlanDay(dayIdx);
      cur =
        resolved?.plan === 'three'
          ? threeDayPlan?.days?.[resolved.day]
          : resolved?.plan === 'week'
            ? weekPlan?.days?.[resolved.day]
            : null;
    }
    const m = cur?.meals?.[mealIdx];
    if (!m) return;
    const pool = [...getRecipes(), ...(userRecipes || [])];
    const prof = cookProfileFromSettings({ cookingSkill, cookingFrequency, cookTimeMin, batchCooking });
    // §7.2-Р (а): «🔄 Другие варианты» тоже не показывает карб-лоад вне экстрим-полосы дня.
    const filtered = filterRecipePoolForBand(filterByCookSkill(pool, prof.skill), effectiveC, effectiveP, weight);
    const budget = prepTimeBudgetPerMeal(prof, mealsCount);
    const tgt = m.target || { p: m.totals.p, c: m.totals.c, f: m.totals.f };
    const excludeNames = new Set<string>(m.recipeOptionNames || []);
    const cands = pickRecipeOptions(
      filtered,
      {
        mealType: mealTypeFromLabel(m.label),
        targetKcal: m.totals.kcal || Math.round((tgt.p || 0) * 4 + (tgt.c || 0) * 4 + (tgt.f || 0) * 9) || 300,
        targetProteinG: tgt.p || 30,
        targetCarbsG: tgt.c || 40,
        targetFatG: tgt.f || 15,
        excludedIds: new Set<string>(excludedFoods || []),
        cookProfile: prof,
        isVegetarian:
          dietPrefs.includes('vegetarian') || dietPrefs.includes('vegan') || dietPrefs.includes('pescatarian'),
        allowFish: dietPrefs.includes('pescatarian'),
        maxPrepTimeMin: budget,
        preferredRecipeNames: favoriteRecipes.size > 0 ? favoriteRecipes : undefined,
        proteinSourceMode,
        proteinAnchors,
      },
      3,
      excludeNames,
    );
    if (cands.length === 0) {
      if (typeof (window as any).showToast === 'function')
        (window as any).showToast('Других подходящих рецептов для этого приёма нет', 'warning');
      return;
    }
    const flats: FlatRecipeOption[] = cands.map(flattenRecipeOption);
    const allNames = Array.from(new Set([...(m.recipeOptionNames || []), ...flats.map((f) => f.name)]));
    const patchMeal = (mm: any) => ({ ...mm, recipeOptions: flats, recipeOptionNames: allNames });
    if (dayIdx === 0) {
      setDayPlan((prev: any) => {
        if (!prev || !Array.isArray(prev.meals) || !prev.meals[mealIdx]) return prev;
        const meals = [...prev.meals];
        meals[mealIdx] = patchMeal(meals[mealIdx]);
        return { ...prev, meals };
      });
    } else {
      const resolved = _resolvePlanDay(dayIdx);
      if (!resolved || resolved.plan === 'day') return;
      const srcPlan: any = resolved.plan === 'three' ? threeDayPlan : weekPlan;
      if (!srcPlan?.days?.[resolved.day]) return;
      const days = [...srcPlan.days];
      const dayMeals = [...(days[resolved.day].meals || [])];
      if (!dayMeals[mealIdx]) return;
      dayMeals[mealIdx] = patchMeal(dayMeals[mealIdx]);
      days[resolved.day] = { ...days[resolved.day], meals: dayMeals };
      const updated = { ...srcPlan, days };
      if (resolved.plan === 'three') setThreeDayPlan(updated);
      else setWeekPlan(updated);
    }
  };

  const refreshRecipeSuggestions = (dayIdx = 0) => {
    let source: any = null;
    let applyTo: (meals: any[]) => void = () => {};
    if (dayIdx === 0) {
      source = dayPlan;
      applyTo = (meals) => setDayPlan((prev: any) => (prev ? { ...prev, meals } : prev));
    } else {
      const resolved = _resolvePlanDay(dayIdx);
      if (!resolved || resolved.plan === 'day') return;
      const srcPlan: any = resolved.plan === 'three' ? threeDayPlan : weekPlan;
      source = srcPlan?.days?.[resolved.day];
      applyTo = (meals) => {
        if (!srcPlan?.days?.[resolved.day]) return;
        const days = [...srcPlan.days];
        days[resolved.day] = { ...days[resolved.day], meals };
        const updated = { ...srcPlan, days };
        if (resolved.plan === 'three') setThreeDayPlan(updated);
        else setWeekPlan(updated);
      };
    }
    if (!source?.meals) return;
    const _excludedRecipeNames = new Set<string>(
      (excludedFoods || [])
        .filter((id) => id.startsWith('__recipe__') || id.startsWith('__user_recipe__'))
        .map((id) => id.replace(/^__(?:user_)?recipe__/, '')),
    );
    const _excludedIds = new Set<string>([
      ...resolveAllExcludedFoodIds(FOOD_DB, allergens || [], dietPrefs || []),
      ...(excludedFoods || []).filter((id) => !id.startsWith('__recipe__') && !id.startsWith('__user_recipe__')),
    ]);
    const _categoryPref = { preferred: [] as string[], excluded: excludedCategories || [] };
    // §7.2-Р (а): 'carb-load' блюда — только для экстрим-полосы дня; вне неё не показываем
    // (иначе «Загрузка: спагетти…» всплывает в обычных днях и ломает portable-фильтры).
    const poolAll = filterRecipePoolForBand(
      filterByCookSkill(
        [...getRecipes(), ...(userRecipes || [])].filter((r) => !_excludedRecipeNames.has(r.name)),
        cookProfileFromSettings({ cookingSkill, cookingFrequency, cookTimeMin, batchCooking }).skill,
      ),
      effectiveC,
      effectiveP,
      weight,
    );
    const labelMap: Record<
      string,
      'breakfast' | 'lunch' | 'snack' | 'dinner' | 'preworkout' | 'postworkout' | 'presleep'
    > = {
      Завтрак: 'breakfast',
      Обед: 'lunch',
      Ужин: 'dinner',
      Перекус: 'snack',
      'Второй завтрак': 'snack',
      Полдник: 'snack',
      Предтрен: 'preworkout',
      'Пост-трен': 'postworkout',
      'Перед сном': 'presleep',
    };
    const budget = prepTimeBudgetPerMeal(
      cookProfileFromSettings({ cookingSkill, cookingFrequency, cookTimeMin, batchCooking }),
      mealsCount,
    );
    const nextMeals = source.meals.map((m: any) => {
      const seen = new Set<string>([
        ...(m.recipeSuggestions || []).map((r: any) => r?.name).filter(Boolean),
        ...((m as any).suggestionSeenNames || []),
      ]);
      const tgt = m.target || { p: m.totals.p, c: m.totals.c, f: m.totals.f };
      const sugg = pickRecipeOptions(
        poolAll,
        {
          mealType: labelMap[m.label] || 'lunch',
          targetKcal: m.totals.kcal || Math.round((tgt.p || 0) * 4 + (tgt.c || 0) * 4 + (tgt.f || 0) * 9) || 300,
          targetProteinG: tgt.p || 30,
          targetCarbsG: tgt.c || 40,
          targetFatG: tgt.f || 15,
          excludedIds: _excludedIds,
          allergenTags: selectedAllergenTags(allergens || [], dietPrefs || []),
          excludedRecipeNames: _excludedRecipeNames.size > 0 ? _excludedRecipeNames : undefined,
          categoryPref: _categoryPref,
          isVegetarian:
            dietPrefs.includes('vegetarian') || dietPrefs.includes('vegan') || dietPrefs.includes('pescatarian'),
          allowFish: dietPrefs.includes('pescatarian'),
          maxPrepTimeMin: budget,
          preferredRecipeNames: favoriteRecipes.size > 0 ? favoriteRecipes : undefined,
          proteinSourceMode,
          proteinAnchors,
        },
        3,
        seen,
      );
      return {
        ...m,
        recipeSuggestions: sugg.map((r) => ({
          name: r.name,
          kcal: r.kcal,
          protein: r.protein,
          fat: r.fat,
          carbs: r.carbs,
          prepTimeMin: r.prepTimeMin,
          usefulness: r.usefulness,
          description: r.description,
          ingredients: r.ingredients,
          instructions: r.instructions,
          tags: r.tags,
        })),
        suggestionSeenNames: Array.from(new Set([...seen, ...sugg.map((r) => r.name)])),
      };
    });
    applyTo(nextMeals);
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast('🔄 Подобраны другие рецепты', 'success');
  };

  // v3 portable: опции ребаланса для ручных правок (в рабочее окно — только портативные добивки).
  // Конвенция дня — как у быстрых добавок ниже (workDays[dayIdx%7] при включённом расписании).
  const _portableRebOpts = (dayIdx: number) => {
    try {
      const pws = String(workStartTime || '09:00')
        .split(':')
        .map(Number);
      const pwe = String(workEndTime || '18:00')
        .split(':')
        .map(Number);
      // E3b: смены учитываются и в ребалансе ручных правок (раньше только дни недели).
      const isWork = !workScheduleEnabled
        ? true
        : isWorkDayForIndex(dayIdx || 0, { enabled: true, scheduleType: workScheduleType, workDays, dowBase: 0 });
      const isW = workFood === 'portable' && isWork;
      return {
        // FIX button-audit: портируемый ребаланс тоже обязан уважать ограничения пользователя.
        excludedIds: _excludedIdsRef.current,
        portableMode: workFood === 'portable',
        isWorkDay: isW,
        workStartMin: pws[0] * 60 + (pws[1] || 0),
        workEndMin: pwe[0] * 60 + (pwe[1] || 0),
      };
    } catch {
      return { portableMode: false, isWorkDay: false, workStartMin: 9 * 60, workEndMin: 18 * 60 };
    }
  };

  const replaceMealWithRecipe = (recipe: Recipe, mealIdx: number, dayIdx = 0) => {
    // P1-01/P1-02: ручная замена рецептом шла мимо ограничений — пользователь мог
    // поставить рецепт с аллергеном/исключённым продуктом, и он молча попадал в план.
    // Проверяем ФАКТИЧЕСКУЮ декомпозицию рецепта (после подмены консервов) по канону.
    try {
      const _decomp = decomposeRecipe(recipe);
      const _blocked = new Set<string>([
        ...resolveAllExcludedFoodIds(FOOD_DB, allergens || [], dietPrefs || []),
        ...(excludedFoods || []),
      ]);
      const _tags = selectedAllergenTags(allergens || [], dietPrefs || []);
      const _isVeg = (dietPrefs || []).includes('vegetarian');
      const _hits = _decomp.filter((it) => {
        const food = findFoodById(it.id);
        return (
          _blocked.has(it.id) ||
          getFoodAllergenTags(it.id, FOOD_DB).some((t) => _tags.has(t)) ||
          (!!food && !matchesCategoryPref(food, { preferred: [], excluded: excludedCategories || [] })) ||
          (_isVeg && FOOD_ALLERGEN_DIET[it.id]?.isVegetarian === false)
        );
      });
      if (_hits.length > 0) {
        setErrorMsg(
          `Рецепт «${recipe.name}» не проходит ваши ограничения: ${_hits
            .slice(0, 3)
            .map((x) => x.name)
            .join(', ')}${_hits.length > 3 ? '…' : ''}. Выберите другой.`,
        );
        if (typeof (window as any).showToast === 'function')
          (window as any).showToast('⛔ Рецепт заблокирован ограничениями', 'warning');
        return;
      }
    } catch {
      /* декомпозиция не удалась — не блокируем явное действие пользователя */
    }
    saveUndo();
    // P0-fix: пропорциональное распределение КБЖУ по ингредиентам рецепта вместо хардкода 100г.
    // Каждый ингредиент получает долю kcal = recipe.kcal / N, а граммовка выводится из
    // энергетической плотности продукта (kcal/100g). Белок/жиры/угл берутся из FOOD_DB
    // и масштабируются к фактической граммовке, а не к 100г.
    // МАСШТАБ (Роунд «второй рецепт»): порция рецепта масштабируется к ЦЕЛИ приёма по КБЖУ —
    // атлет 100 кг и 80 кг получают разные граммовки одного рецепта (scaleRecipeToTarget).
    const buildRecipeItems = (targetKcal: number, targetP: number, targetF: number, targetC: number) => {
      const scaled = scaleRecipeToTarget(recipe, { kcal: targetKcal, p: targetP, f: targetF, c: targetC }, weight);
      if (scaled && scaled.items.length > 0) {
        return {
          items: scaled.items.map((it) => ({
            name: it.name,
            id: it.id,
            amount: it.amount,
            kcal: it.kcal,
            p: it.p,
            f: it.f,
            c: it.c,
            fiber: it.fiber,
          })),
          scale: scaled.scale,
        };
      }
      // fallback: старый равный сплит (рецепт без ingredientIds / пустой разбор)
      const n = Math.max(1, recipe.ingredients.length);
      const perItemKcal = recipe.kcal / n;
      const items = recipe.ingredients.map((ing) => {
        const lower = ing.toLowerCase();
        const food = FOOD_DB.find((f) => lower.includes(f.name.toLowerCase()) || lower.includes(f.id));
        if (food) {
          let grams = food.kcal > 0 ? Math.round((perItemKcal / food.kcal) * 100) : 100;
          if (food.category === 'grain' && grams < 50) grams = 50;
          if (food.id === 'oats' && grams < 60) grams = 60;
          const ratio = grams / 100;
          const _p = Math.round((food.protein || 0) * ratio * 10) / 10;
          const _f = Math.round((food.fat || 0) * ratio * 10) / 10;
          const _c = Math.round((food.carbs || 0) * ratio * 10) / 10;
          return {
            name: food.name,
            id: food.id,
            amount: grams,
            kcal: Math.round(4 * _p + 9 * _f + 4 * _c),
            p: _p,
            f: _f,
            c: _c,
            fiber: Math.round((food.fiber || 0) * ratio * 10) / 10,
          };
        }
        const fbP = Math.round((recipe.protein / n) * 10) / 10;
        const fbF = Math.round((recipe.fat / n) * 10) / 10;
        const fbC = Math.round((recipe.carbs / n) * 10) / 10;
        return {
          name: ing,
          id: ing,
          amount: 100,
          kcal: Math.round(4 * fbP + 9 * fbF + 4 * fbC),
          p: fbP,
          f: fbF,
          c: fbC,
        };
      });
      return { items, scale: 1 };
    };
    let _outerResMeals: any[] | null = null;
    let _outerVisibleMealsForOptions: any[] | null = null;
    if (dayIdx === 0) {
      // Полное применение: приём = рецепт (авторские порции), затем ребаланс дня до ±3%
      // (рецепт помечается recipeApplied → защищён от резки), синк закупок и готовки.
      const flatOpt = flattenRecipeOption(recipe);
      const applyRebalanced = (mealsSrc: any[] | undefined): any[] | null => {
        if (!Array.isArray(mealsSrc) || mealIdx < 0 || mealIdx >= mealsSrc.length) return null;
        const _mt = mealsSrc[mealIdx];
        const _tgt = _mt?.target || { p: _mt?.totals?.p ?? 30, c: _mt?.totals?.c ?? 40, f: _mt?.totals?.f ?? 15 };
        const _tKcal =
          _mt?.totals?.kcal || Math.round((_tgt.p || 0) * 4 + (_tgt.c || 0) * 4 + (_tgt.f || 0) * 9) || 300;
        const built = buildRecipeItems(_tKcal, _tgt.p || 30, _tgt.f || 15, _tgt.c || 40);
        const items = built.items;
        const appliedScale = built.scale;
        const flatOptScaled = flatOpt ? { ...flatOpt, appliedScale } : flatOpt;
        const patched = mealsSrc.map((x, i) =>
          i === mealIdx
            ? {
                ...withoutSecondRecipe(x),
                items,
                totals: calcItemTotals(items),
                recipeApplied: recipe.name,
                recipeAppliedData: flatOptScaled,
              }
            : x,
        );
        const pre = sumDayTotals(patched as any);
        const rb = rebalanceDayAfterRecipes(patched as any, {
          kcal: effectiveKcal > 0 ? effectiveKcal : pre.kcal,
          p: effectiveP > 0 ? effectiveP : pre.p,
          f: effectiveF > 0 ? effectiveF : pre.f,
          c: effectiveC > 0 ? effectiveC : pre.c,
          ..._portableRebOpts(dayIdx),
        });
        return rb.meals as any[];
      };
      const resMeals = applyRebalanced(dayPlan?.meals);
      if (!resMeals) return;
      _outerResMeals = resMeals;
      _outerVisibleMealsForOptions = resMeals;
      const _newDiversity = (() => {
        const ids = new Set<string>();
        resMeals.forEach((mm: any) =>
          (mm.items || []).forEach((it: any) => {
            if (it?.id) ids.add(it.id);
          }),
        );
        const uf = ids.size;
        return {
          uniqueFoods: uf,
          totalPortions: 0,
          categories: {},
          score: Math.min(10, uf),
          note: `${uf} уникальных продуктов`,
        };
      })();
      const newDay = {
        ...dayPlan,
        meals: resMeals,
        totals: sumDayTotals(resMeals as any),
        dietDiversity: _newDiversity,
      };
      // FIX button-audit: синхронизация правки обратно в недельный план
      let weekDaysUpdated: any[] | null = null;
      if (weekEditDay !== null && weekPlan?.days?.[weekEditDay]) {
        const wres = applyRebalanced(weekPlan.days[weekEditDay].meals);
        const days = [...weekPlan.days];
        days[weekEditDay] = wres ? { ...days[weekEditDay], meals: wres } : newDay;
        setWeekPlan({ ...weekPlan, days, totals: sumMultiTotals(days) });
        weekDaysUpdated = days;
      }
      setDayPlan(newDay);
      // F: закупки из ВСЕХ видимых дней плана (отредактированный день подставлен)
      const visiblePlans: any[] =
        planDays >= 7 && weekPlan?.days?.length
          ? (weekDaysUpdated ?? weekPlan.days)
          : planDays >= 3 && threeDayPlan?.days?.length
            ? threeDayPlan.days.map((d: any, i: number) => (i === selectedDayIndex ? newDay : d))
            : [newDay];
      setShoppingList(buildShoppingFromPlans(visiblePlans));
      refreshRecipeCookingCardIfActive(newDay, threeDayPlan, weekDaysUpdated ? { days: weekDaysUpdated } : weekPlan);
    } else {
      // FIX button-audit: недельные дни (dayIdx >= 7) идут в weekPlan, 1..3 — в threeDayPlan
      const resolved = _resolvePlanDay(dayIdx);
      if (!resolved || resolved.plan === 'day') {
        setRecipePickerMeal(null);
        return;
      }
      const srcPlan: any = resolved.plan === 'three' ? threeDayPlan : weekPlan;
      if (!srcPlan?.days?.[resolved.day]) return;
      const flatOpt = flattenRecipeOption(recipe);
      const applyRebalanced2 = (mealsSrc: any[]): any[] | null => {
        if (!Array.isArray(mealsSrc) || mealIdx < 0 || mealIdx >= mealsSrc.length) return null;
        const _mt = mealsSrc[mealIdx];
        const _tgt = _mt?.target || { p: _mt?.totals?.p ?? 30, c: _mt?.totals?.c ?? 40, f: _mt?.totals?.f ?? 15 };
        const _tKcal =
          _mt?.totals?.kcal || Math.round((_tgt.p || 0) * 4 + (_tgt.c || 0) * 4 + (_tgt.f || 0) * 9) || 300;
        const built = buildRecipeItems(_tKcal, _tgt.p || 30, _tgt.f || 15, _tgt.c || 40);
        const items = built.items;
        const flatOptScaled = flatOpt ? { ...flatOpt, appliedScale: built.scale } : flatOpt;
        const patched = mealsSrc.map((x, i) =>
          i === mealIdx
            ? {
                ...withoutSecondRecipe(x),
                items,
                totals: calcItemTotals(items),
                recipeApplied: recipe.name,
                recipeAppliedData: flatOptScaled,
              }
            : x,
        );
        const pre = sumDayTotals(patched as any);
        const rb = rebalanceDayAfterRecipes(patched as any, {
          kcal: effectiveKcal > 0 ? effectiveKcal : pre.kcal,
          p: effectiveP > 0 ? effectiveP : pre.p,
          f: effectiveF > 0 ? effectiveF : pre.f,
          c: effectiveC > 0 ? effectiveC : pre.c,
          ..._portableRebOpts(dayIdx),
        });
        return rb.meals as any[];
      };
      const resMeals = applyRebalanced2(srcPlan.days[resolved.day].meals);
      if (!resMeals) return;
      _outerResMeals = resMeals;
      _outerVisibleMealsForOptions = resMeals;
      const days = [...srcPlan.days];
      days[resolved.day] = {
        ...srcPlan.days[resolved.day],
        meals: resMeals,
        totals: sumDayTotals(resMeals as any),
        dietDiversity: (() => {
          const ids = new Set<string>();
          resMeals.forEach((mm: any) =>
            (mm.items || []).forEach((it: any) => {
              if (it?.id) ids.add(it.id);
            }),
          );
          const uf = ids.size;
          return {
            uniqueFoods: uf,
            totalPortions: 0,
            categories: {},
            score: Math.min(10, uf),
            note: `${uf} уникальных продуктов`,
          };
        })(),
      };
      const updated = { ...srcPlan, days, totals: sumMultiTotals(days) };
      if (resolved.plan === 'three') setThreeDayPlan(updated);
      else setWeekPlan(updated);
      if (resolved.plan === 'week') setDayPlan(days[resolved.day]);
      else if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day]);
      setShoppingList(buildShoppingFromPlans(days));
      refreshRecipeCookingCardIfActive(
        resolved.plan === 'week' ? days[resolved.day] : dayPlan,
        resolved.plan === 'three' ? updated : threeDayPlan,
        resolved.plan === 'week' ? updated : weekPlan,
      );
    }
    // Пересобираем нижние карточки (recipeOptions) для всех приёмов — иначе после замены нижние не перестраиваются и нет второго выбора
    try {
      const allMealsForOptions =
        _outerResMeals ||
        _outerVisibleMealsForOptions ||
        (dayIdx !== 0
          ? ((): any => {
              const r = _resolvePlanDay(dayIdx);
              if (!r) return null;
              const p = r.plan === 'three' ? threeDayPlan : r.plan === 'week' ? weekPlan : null;
              return p?.days?.[r.day]?.meals;
            })()
          : null);
      if (allMealsForOptions && Array.isArray(allMealsForOptions)) {
        const excludedRecipeNames = new Set<string>(
          allMealsForOptions.flatMap((meal: any) =>
            [meal?.recipeApplied, meal?.recipeApplied2].filter(Boolean).map((v: any) => String(v)),
          ),
        );
        const excludedIds = new Set<string>([
          ...resolveAllExcludedFoodIds(FOOD_DB, allergens, dietPrefs),
          ...(excludedFoods || []).filter((id: string) => !/^__(recipe|user_recipe)__/.test(id)),
        ]);
        const poolForOptions = [...getRecipes(), ...(userRecipes || [])].filter(
          (r) => !excludedRecipeNames.has(r.name),
        );
        const allergenTags = selectedAllergenTags(allergens, dietPrefs);
        const categoryPref = { preferred: [], excluded: excludedCategories || [] };
        for (let i = 0; i < allMealsForOptions.length; i++) {
          const m = allMealsForOptions[i];
          if (i === mealIdx) continue;
          if (!m || m.recipeApplied) continue;
          const label = m.label || '';
          const isMainOpt = ['Завтрак', 'Обед', 'Ужин'].includes(label);
          if (!isMainOpt && !/Перекус|Полдник/.test(label)) continue;
          const tgt = m.target || { p: m.totals?.p ?? 30, c: m.totals?.c ?? 40, f: m.totals?.f ?? 15 };
          const tKcal = m.totals?.kcal || Math.round((tgt.p || 0) * 4 + (tgt.c || 0) * 4 + (tgt.f || 0) * 9) || 300;
          const opts = {
            mealType:
              label === 'Завтрак'
                ? 'breakfast'
                : label === 'Обед'
                  ? 'lunch'
                  : label === 'Ужин'
                    ? 'dinner'
                    : ('snack' as any),
            targetKcal: tKcal,
            targetProteinG: tgt.p || 30,
            targetCarbsG: tgt.c || 40,
            targetFatG: tgt.f || 15,
            excludedIds,
            excludedRecipeNames,
            allergenTags,
            categoryPref,
            isVegetarian:
              dietPrefs.includes('vegetarian') || dietPrefs.includes('vegan') || dietPrefs.includes('pescatarian'),
            allowFish: dietPrefs.includes('pescatarian'),
            maxPrepTimeMin: 60,
            proteinSourceMode,
            proteinAnchors,
          };
          const picks = pickRecipesForMeal(poolForOptions as any, opts as any, 3);
          if (picks.length > 0) {
            const flats = picks.map((r) => flattenRecipeOption(r));
            m.recipeOptions = flats;
            m.recipeOptionNames = flats.map((f) => f.name);
          }
        }
      }
    } catch {}
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast('🍳 Рецепт применён — рацион перестроен', 'success');
    setTimeout(() => syncShoppingListFromPlans(), 0);
    setRecipePickerMeal(null);
  };

  /**
   * Добавление ВТОРОГО рецепта в приём, где уже выбран первый. Два блюда делят цель приёма:
   * второй масштабируется к ОСТАТКУ (цель приёма − факт первого рецепта), совместимость
   * проверяется (не дубль, не тот же белковый/углеводный профиль). Продукты обоих рецептов
   * объединяются, приём помечается recipeApplied2/recipeAppliedData2.
   * G3: количественный гейт (нет принудительных +150 при закрытом приёме), вычитание
   * старого второго при замене, запрет в peri/presleep, закупки из пропатченных дней.
   */
  const addSecondRecipeToMeal = (
    recipe: Recipe,
    mealIdx: number,
    dayIdx: number,
    opts?: {
      shrinkFirst?: boolean;
      forceFull?: boolean;
      acceptedMini?: boolean;
      mealsOverride?: any[];
      snackFreedKcal?: number;
    },
  ) => {
    const resolveMeals = (): { meals: any[]; plan: 'day' | 'three' | 'week'; day: number } | null => {
      if (dayIdx === 0) return { meals: dayPlan?.meals || [], plan: 'day', day: 0 };
      const r = _resolvePlanDay(dayIdx);
      if (!r || r.plan === 'day') return null;
      const p: any = r.plan === 'three' ? threeDayPlan : weekPlan;
      if (!p?.days?.[r.day]) return null;
      return { meals: p.days[r.day].meals, plan: r.plan, day: r.day };
    };
    const resolved = resolveMeals();
    if (!resolved || mealIdx < 0 || mealIdx >= resolved.meals.length) {
      setRecipePickerMeal(null);
      return;
    }
    // P4a-диалог: пред-подготовленные приёмы (перекусы уже ужаты) идут вместо свежих из стейта.
    const _srcMeals = opts?.mealsOverride ?? resolved.meals;
    const m = _srcMeals[mealIdx];
    if (!m || !m.recipeApplied) {
      setRecipePickerMeal(null);
      return;
    }
    // G3: одно окно = одно блюдо — второй рецепт запрещён в peri/presleep.
    // Итерация C: инсулин-окна тоже (isPeriLikeMeal покрывает маркер; метка — на всякий случай).
    const _mLabel = String(m.label || '');
    if (isPeriLikeMeal(m as any) || /предтрен|пост-трен|intra|перед сном|pre-sleep|инсулин/i.test(_mLabel)) {
      if (typeof (window as any).showToast === 'function')
        (window as any).showToast('⚠ В peri-окно и на ночь — одно блюдо: второй рецепт сюда нельзя', 'warning');
      setRecipePickerMeal(null);
      return;
    }
    // Совместимость
    const comp = recipeCompatibility(m.recipeAppliedData as any, recipe as any);
    if (!comp.compatible) {
      if (typeof (window as any).showToast === 'function') (window as any).showToast(`⚠ ${comp.reason}`, 'warning');
      setRecipePickerMeal(null);
      return;
    }
    saveUndo();
    // G3: замена второго — сначала вычитаем продукты СТАРОГО второго (по его ingredientIds),
    // иначе повторная «замена» копит третий слой поверх (накопление items).
    const _isReplace = !!(m as any).recipeApplied2;
    let _baseItems: any[] = [...(m.items || [])];
    if (_isReplace) {
      const _oldIds: string[] | undefined = (m as any).recipeAppliedData2?.ingredientIds;
      if (Array.isArray(_oldIds) && _oldIds.length > 0) {
        const _oldSet = new Set(_oldIds);
        const _filtered = _baseItems.filter((it) => !_oldSet.has(it.id));
        // Защита: если фильтр съел бы весь приём (старый разбор без ids-совпадений) — не трогаем.
        if (_filtered.length > 0) _baseItems = _filtered;
      }
    }
    // G3: количественный гейт — второй как ДОЛЯ приёма, а не «плюс 150».
    // Первый уже закрыл приём → честное предупреждение + мини-порция (право пользователя).
    // Опция B (план 8.2): shrinkFirst — ужать первый рецепт ×0.65, освободив место
    // под полноценный второй (вместо мини-порции поверх закрытого приёма).
    const _mt = m?.target || { p: m?.totals?.p ?? 30, c: m?.totals?.c ?? 40, f: m?.totals?.f ?? 15 };
    const _targetKcal = Math.round((_mt.p || 0) * 4 + (_mt.f || 0) * 9 + (_mt.c || 0) * 4) || m?.totals?.kcal || 300;
    const _firstKcal = sumMealTotals(_baseItems as any).kcal || 0;
    const _rawRoom = _targetKcal - _firstKcal;
    let _roomKcal = _rawRoom;
    let _shrinkNote: string | null = null;
    if (opts?.shrinkFirst && !_isReplace && _rawRoom < 0.5 * _targetKcal) {
      const _ids1: string[] | undefined = (m as any).recipeAppliedData?.ingredientIds;
      const _core = _ids1 && _ids1.length > 0 ? new Set(_ids1) : null;
      const _shrunk = shrinkFirstForSecond(_baseItems as any, _core, 0.65);
      if (_shrunk.freedKcal >= 50) {
        _baseItems = _shrunk.items as any[];
        const _prevScale =
          Number((m as any).recipeAppliedData?.portionScale ?? (m as any).recipeAppliedData?.appliedScale ?? 1) || 1;
        const _newScale = Math.max(0.5, Math.round(_prevScale * 0.65 * 2) / 2);
        try {
          (m as any).recipeAppliedData = {
            ...(m as any).recipeAppliedData,
            portionScale: _newScale,
            appliedScale: _newScale,
          };
        } catch {}
        _roomKcal = _targetKcal - sumMealTotals(_baseItems as any).kcal;
        _shrinkNote = `⚖️ Первый рецепт ужа́т до ×${_newScale} — место под второй освобождено`;
        if (typeof (window as any).showToast === 'function')
          (window as any).showToast(`⚖️ Первый ужа́т до ×${_newScale} — второй влезет полноценно`, 'info' as any);
      }
    }
    // P4a: в закрытый приём второй молча мини-порцией НЕ льём (раньше: тихие 150 ккал +
    // «день может перебрать» + ребаланс резал другие приёмы = каша). Решение — явное:
    // диалог [⚖️ ужать первый ×0.65 / 🥜 забрать из перекусов / мини / отмена].
    // Замена второго идёт как раньше (слот уже есть). forceFull (комната из перекусов
    // уже освобождена) и acceptedMini (мини подтверждена в диалоге) гейты пропускают.
    const _dec = secondRecipeRoomDecision(_targetKcal, _targetKcal - _roomKcal);
    if (!_isReplace && !opts?.forceFull) {
      if (_dec.action === 'abort' && !_shrinkNote) {
        // Явная попытка ⚖️, но ужатие ничего не освободило (<50 ккал) — честный отказ
        // без петли «диалог → shrink → диалог».
        if (opts?.shrinkFirst) {
          if (typeof (window as any).showToast === 'function')
            (window as any).showToast(
              '⚠ Ужать первый не вышло — места всё равно нет. Замените первый рецепт',
              'warning',
            );
          setRecipePickerMeal(null);
          return;
        }
        setSecondRecipeConflict({
          dayIdx,
          mealIdx,
          recipe,
          targetKcal: _targetKcal,
          firstKcal: _firstKcal,
          roomKcal: Math.max(0, Math.round(_roomKcal)),
          miniKcal: 0,
        });
        setRecipePickerMeal(null);
        return;
      }
      if (_dec.action === 'mini' && !_shrinkNote && !opts?.acceptedMini) {
        setSecondRecipeConflict({
          dayIdx,
          mealIdx,
          recipe,
          targetKcal: _targetKcal,
          firstKcal: _firstKcal,
          roomKcal: Math.max(0, Math.round(_roomKcal)),
          miniKcal: Math.max(0, Math.round(_dec.roomKcal)),
        });
        setRecipePickerMeal(null);
        return;
      }
    }
    if (_isReplace && _roomKcal <= 0)
      _roomKcal = 150; // замена: слот уже есть (как раньше)
    else if (_dec.action === 'mini' && !_shrinkNote && !_isReplace && !opts?.forceFull) {
      if (typeof (window as any).showToast === 'function')
        (window as any).showToast(
          `ℹ️ Места под второй рецепт мало (~${Math.round(_dec.roomKcal)} ккал) — берём мини-порцию`,
          'info' as any,
        );
      _roomKcal = _dec.roomKcal;
    }
    // forceFull (комната из перекусов): второй — полными порциями, без скейла под комнату.
    const scaled2 = opts?.forceFull
      ? null
      : scaleRecipeToTarget(recipe, { kcal: _roomKcal, p: _mt.p || 30, f: _mt.f || 15, c: _mt.c || 40 }, weight);
    const items2 = scaled2 ? scaled2.items : buildRecipeMealItems(recipe);
    if (!items2 || items2.length === 0) {
      setRecipePickerMeal(null);
      return;
    }
    const mergedItems = [..._baseItems, ...items2];
    const flat2 = flattenRecipeOption(recipe);
    if (scaled2) flat2.appliedScale = scaled2.scale;
    const _notes2: string[] = [];
    if (_shrinkNote) _notes2.push(_shrinkNote);
    if (opts?.snackFreedKcal && opts.snackFreedKcal >= 50)
      _notes2.push(`🥜 Перекусы ужаты на ~${Math.round(opts.snackFreedKcal)} ккал — место под второй рецепт`);
    const patched = _srcMeals.map((x: any, i: number) =>
      i === mealIdx
        ? {
            ...x,
            items: mergedItems,
            totals: totalsAfterGramChange({ ...x, items: mergedItems }),
            recipeApplied2: recipe.name,
            recipeAppliedData2: flat2,
            rationale: _notes2.length > 0 ? [...(x.rationale || []), ..._notes2] : x.rationale,
          }
        : x,
    );
    const pre = sumDayTotals(patched as any);
    const rb = rebalanceDayAfterRecipes(patched as any, {
      kcal: effectiveKcal > 0 ? effectiveKcal : pre.kcal,
      p: effectiveP > 0 ? effectiveP : pre.p,
      f: effectiveF > 0 ? effectiveF : pre.f,
      c: effectiveC > 0 ? effectiveC : pre.c,
      ..._portableRebOpts(dayIdx),
    });
    const resMeals = rb.meals as any[];
    // Пересчёт «карточки разнообразия» — после замены/добавления рецепта уникальные продукты
    // изменились, иначе карточки (таймлайн/разнообразие/качество) показывали бы stale-цифры.
    const _newDiversity = (() => {
      const ids = new Set<string>();
      resMeals.forEach((mm: any) =>
        (mm.items || []).forEach((it: any) => {
          if (it?.id) ids.add(it.id);
        }),
      );
      const uf = ids.size;
      return {
        uniqueFoods: uf,
        totalPortions: 0,
        categories: {},
        score: Math.min(10, uf),
        note: `${uf} уникальных продуктов`,
      };
    })();
    const _resDay = {
      ...(resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan!.days[resolved.day]
          : weekPlan!.days[resolved.day]),
      meals: resMeals,
      totals: sumDayTotals(resMeals as any),
      dietDiversity: _newDiversity,
    };
    let _visiblePlans: any[];
    if (resolved.plan === 'day') {
      setDayPlan(_resDay);
      _visiblePlans = [_resDay];
    } else if (resolved.plan === 'three') {
      const days = [...threeDayPlan!.days];
      days[resolved.day] = _resDay;
      setThreeDayPlan({ ...threeDayPlan!, days, totals: sumMultiTotals(days) });
      if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day] as any);
      _visiblePlans = days;
    } else {
      const days = [...weekPlan!.days];
      days[resolved.day] = _resDay;
      setWeekPlan({ ...weekPlan!, days, totals: sumMultiTotals(days) });
      if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day] as any);
      _visiblePlans = days;
    }
    // G3: закупки из ПРОПАТЧЕННЫХ дней (раньше three/week брались из старых days — список врал).
    setShoppingList(buildShoppingFromPlans(_visiblePlans));
    refreshRecipeCookingCardIfActive(
      resolved.plan === 'day' ? _resDay : dayPlan,
      resolved.plan === 'three' ? { days: _visiblePlans } : threeDayPlan,
      resolved.plan === 'week' ? { days: _visiblePlans } : weekPlan,
    );
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast(
        _isReplace
          ? `🍳 Второй рецепт заменён на «${recipe.name}»`
          : `🍳 Второй рецепт «${recipe.name}» добавлен в приём${_shrinkNote ? ' (первый ужа́т)' : opts?.snackFreedKcal && opts.snackFreedKcal >= 50 ? ' (перекусы ужаты)' : ''}`,
        'success',
      );
    setRecipePickerMeal(null);
    setSecondRecipeConflict(null);
  };

  /**
   * P4a-диалог: добавить второй ПОЛНОСТЬЮ, ужав перекусы (комната из снеков).
   * Читает secondRecipeConflict, ужимает перекусы дня на ккал второго рецепта
   * (полные порции) и делегирует в addSecondRecipeToMeal с forceFull — один сет
   * стейта, stale-чтений нет (подготовленные приёмы идут через mealsOverride).
   */
  const addSecondRecipeWithSnackRoom = () => {
    const c = secondRecipeConflict;
    if (!c) return;
    try {
      const r =
        c.dayIdx === 0
          ? { meals: dayPlan?.meals || [] }
          : (() => {
              const rr = _resolvePlanDay(c.dayIdx);
              if (!rr || rr.plan === 'day') return null;
              const p: any = rr.plan === 'three' ? threeDayPlan : weekPlan;
              if (!p?.days?.[rr.day]) return null;
              return { meals: p.days[rr.day].meals };
            })();
      if (!r || c.mealIdx < 0 || c.mealIdx >= r.meals.length) {
        if (typeof (window as any).showToast === 'function')
          (window as any).showToast('⚠ Приём уже изменился — откройте пикер заново', 'warning');
        setSecondRecipeConflict(null);
        return;
      }
      const fullItems = buildRecipeMealItems(c.recipe);
      const fullKcal = (fullItems || []).reduce((s: number, it: any) => s + (it.kcal || 0), 0);
      if (!fullKcal || fullKcal <= 0) {
        if (typeof (window as any).showToast === 'function')
          (window as any).showToast('⚠ Рецепт не разобрался на продукты', 'warning');
        setSecondRecipeConflict(null);
        return;
      }
      const needKcal = Math.max(0, fullKcal - Math.max(0, c.roomKcal || 0));
      const { meals: freedMeals, freedKcal } = freeSnackRoomForSecond(r.meals, c.mealIdx, needKcal, lockedFoodIds);
      addSecondRecipeToMeal(c.recipe, c.mealIdx, c.dayIdx, {
        forceFull: true,
        mealsOverride: freedMeals,
        snackFreedKcal: freedKcal,
      });
    } catch {
      setSecondRecipeConflict(null);
    }
  };

  /**
   * v2.1: ручной масштаб второго рецепта. Первый рецепт (автомасштаб под цель приёма)
   * не трогается; второй пересобирается в заданном масштабе порций, приём становится
   * якорем, остальные приёмы пересобираются ребалансом дня (рецептурные ядра не режутся).
   */
  const rescaleSecondRecipeInMeal = (mealIdx: number, dayIdx: number, scale: number) => {
    const s = Math.max(0.5, Math.min(3, Math.round(scale * 2) / 2));
    const resolveMeals = (): { meals: any[]; plan: 'day' | 'three' | 'week'; day: number } | null => {
      if (dayIdx === 0) return { meals: dayPlan?.meals || [], plan: 'day', day: 0 };
      const r = _resolvePlanDay(dayIdx);
      if (!r || r.plan === 'day') return null;
      const p: any = r.plan === 'three' ? threeDayPlan : weekPlan;
      if (!p?.days?.[r.day]) return null;
      return { meals: p.days[r.day].meals, plan: r.plan, day: r.day };
    };
    const resolved = resolveMeals();
    if (!resolved || mealIdx < 0 || mealIdx >= resolved.meals.length) return;
    const m = resolved.meals[mealIdx];
    const flat2orig: any = (m as any)?.recipeAppliedData2;
    if (!m || !(m as any).recipeApplied2 || !flat2orig) return;
    const oldIds: string[] | undefined = flat2orig?.ingredientIds;
    if (!Array.isArray(oldIds) || oldIds.length === 0) {
      if (typeof (window as any).showToast === 'function')
        (window as any).showToast('⚠ У второго рецепта нет разбора состава — масштаб недоступен', 'warning');
      return;
    }
    saveUndo();
    const oldSet = new Set(oldIds);
    const baseItems = [...(m.items || [])].filter((it) => !oldSet.has(it.id));
    let rebuilt: any[] | null = null;
    try {
      rebuilt = buildRecipeMealItems(rebuildRecipeFromFlat(flat2orig));
    } catch {
      rebuilt = null;
    }
    if (!rebuilt || rebuilt.length === 0) return;
    const items2 = rebuilt.map((it) => {
      const amount = Math.max(5, Math.round((it.amount || 0) * s));
      const r = amount / Math.max(1, it.amount || 1);
      return {
        ...it,
        amount,
        na: naAfterResize(it, amount),
        kcal: Math.round((it.kcal || 0) * r),
        p: Math.round((it.p || 0) * r * 10) / 10,
        f: Math.round((it.f || 0) * r * 10) / 10,
        c: Math.round((it.c || 0) * r * 10) / 10,
        fiber: Math.round((it.fiber || 0) * r * 10) / 10,
      };
    });
    const mergedItems = [...baseItems, ...items2];
    const flat2 = { ...flat2orig, appliedScale: s, portionScale: s };
    const patched = resolved.meals.map((x: any, i: number) =>
      i === mealIdx
        ? {
            ...x,
            items: mergedItems,
            totals: totalsAfterGramChange({ ...x, items: mergedItems }),
            recipeAppliedData2: flat2,
          }
        : x,
    );
    const pre = sumDayTotals(patched as any);
    const rb = rebalanceDayAfterRecipes(patched as any, {
      kcal: effectiveKcal > 0 ? effectiveKcal : pre.kcal,
      p: effectiveP > 0 ? effectiveP : pre.p,
      f: effectiveF > 0 ? effectiveF : pre.f,
      c: effectiveC > 0 ? effectiveC : pre.c,
      ..._portableRebOpts(dayIdx),
    });
    const resMeals = rb.meals as any[];
    const _newDiversity = (() => {
      const ids = new Set<string>();
      resMeals.forEach((mm: any) =>
        (mm.items || []).forEach((it: any) => {
          if (it?.id) ids.add(it.id);
        }),
      );
      const uf = ids.size;
      return {
        uniqueFoods: uf,
        totalPortions: 0,
        categories: {},
        score: Math.min(10, uf),
        note: `${uf} уникальных продуктов`,
      };
    })();
    const _resDay = {
      ...(resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan!.days[resolved.day]
          : weekPlan!.days[resolved.day]),
      meals: resMeals,
      totals: sumDayTotals(resMeals as any),
      dietDiversity: _newDiversity,
    };
    let _visiblePlans: any[];
    if (resolved.plan === 'day') {
      setDayPlan(_resDay);
      _visiblePlans = [_resDay];
    } else if (resolved.plan === 'three') {
      const days = [...threeDayPlan!.days];
      days[resolved.day] = _resDay;
      setThreeDayPlan({ ...threeDayPlan!, days, totals: sumMultiTotals(days) });
      if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day] as any);
      _visiblePlans = days;
    } else {
      const days = [...weekPlan!.days];
      days[resolved.day] = _resDay;
      setWeekPlan({ ...weekPlan!, days, totals: sumMultiTotals(days) });
      if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day] as any);
      _visiblePlans = days;
    }
    setShoppingList(buildShoppingFromPlans(_visiblePlans));
    refreshRecipeCookingCardIfActive(
      resolved.plan === 'day' ? _resDay : dayPlan,
      resolved.plan === 'three' ? { days: _visiblePlans } : threeDayPlan,
      resolved.plan === 'week' ? { days: _visiblePlans } : weekPlan,
    );
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast(`🍳 Второй рецепт — масштаб ×${s}`, 'success');
  };

  /**
   * v2.1: убрать второй рецепт. Первый остаётся как был, приём — якорь,
   * остальные приёмы пересобираются ребалансом.
   */
  const removeSecondRecipeFromMeal = (mealIdx: number, dayIdx: number) => {
    const resolveMeals = (): { meals: any[]; plan: 'day' | 'three' | 'week'; day: number } | null => {
      if (dayIdx === 0) return { meals: dayPlan?.meals || [], plan: 'day', day: 0 };
      const r = _resolvePlanDay(dayIdx);
      if (!r || r.plan === 'day') return null;
      const p: any = r.plan === 'three' ? threeDayPlan : weekPlan;
      if (!p?.days?.[r.day]) return null;
      return { meals: p.days[r.day].meals, plan: r.plan, day: r.day };
    };
    const resolved = resolveMeals();
    if (!resolved || mealIdx < 0 || mealIdx >= resolved.meals.length) return;
    const m = resolved.meals[mealIdx];
    if (!m || !(m as any).recipeApplied2) return;
    saveUndo();
    const oldIds: string[] | undefined = (m as any).recipeAppliedData2?.ingredientIds;
    let baseItems: any[] = [...(m.items || [])];
    if (Array.isArray(oldIds) && oldIds.length > 0) {
      const oldSet = new Set(oldIds);
      const filtered = baseItems.filter((it) => !oldSet.has(it.id));
      if (filtered.length > 0) baseItems = filtered;
    }
    const patched = resolved.meals.map((x: any, i: number) => {
      if (i !== mealIdx) return x;
      const nx: any = { ...x, items: baseItems, totals: totalsAfterGramChange({ ...x, items: baseItems }) };
      delete nx.recipeApplied2;
      delete nx.recipeAppliedData2;
      return nx;
    });
    const pre = sumDayTotals(patched as any);
    const rb = rebalanceDayAfterRecipes(patched as any, {
      kcal: effectiveKcal > 0 ? effectiveKcal : pre.kcal,
      p: effectiveP > 0 ? effectiveP : pre.p,
      f: effectiveF > 0 ? effectiveF : pre.f,
      c: effectiveC > 0 ? effectiveC : pre.c,
      ..._portableRebOpts(dayIdx),
    });
    const resMeals = rb.meals as any[];
    const _newDiversity = (() => {
      const ids = new Set<string>();
      resMeals.forEach((mm: any) =>
        (mm.items || []).forEach((it: any) => {
          if (it?.id) ids.add(it.id);
        }),
      );
      const uf = ids.size;
      return {
        uniqueFoods: uf,
        totalPortions: 0,
        categories: {},
        score: Math.min(10, uf),
        note: `${uf} уникальных продуктов`,
      };
    })();
    const _resDay = {
      ...(resolved.plan === 'day'
        ? dayPlan
        : resolved.plan === 'three'
          ? threeDayPlan!.days[resolved.day]
          : weekPlan!.days[resolved.day]),
      meals: resMeals,
      totals: sumDayTotals(resMeals as any),
      dietDiversity: _newDiversity,
    };
    let _visiblePlans: any[];
    if (resolved.plan === 'day') {
      setDayPlan(_resDay);
      _visiblePlans = [_resDay];
    } else if (resolved.plan === 'three') {
      const days = [...threeDayPlan!.days];
      days[resolved.day] = _resDay;
      setThreeDayPlan({ ...threeDayPlan!, days, totals: sumMultiTotals(days) });
      if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day] as any);
      _visiblePlans = days;
    } else {
      const days = [...weekPlan!.days];
      days[resolved.day] = _resDay;
      setWeekPlan({ ...weekPlan!, days, totals: sumMultiTotals(days) });
      if (selectedDayIndex === resolved.day) setDayPlan(days[resolved.day] as any);
      _visiblePlans = days;
    }
    setShoppingList(buildShoppingFromPlans(_visiblePlans));
    refreshRecipeCookingCardIfActive(
      resolved.plan === 'day' ? _resDay : dayPlan,
      resolved.plan === 'three' ? { days: _visiblePlans } : threeDayPlan,
      resolved.plan === 'week' ? { days: _visiblePlans } : weekPlan,
    );
    if (typeof (window as any).showToast === 'function')
      (window as any).showToast('🍳 Второй рецепт убран — день пересобран', 'success');
  };

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => {
      const updated = prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id];
      // P1-fix: пишем в Profile (UnifiedSettings.nutrition.foodAllergies) + legacy he_food_allergens для backward-compat
      try {
        updateSection('nutrition', { foodAllergies: updated });
      } catch {}
      try {
        localStorage.setItem('he_food_allergens', JSON.stringify(updated));
      } catch {}
      try {
        saveContraindications({ foodAllergies: updated });
      } catch {}
      return updated;
    });
  };
  const toggleHealthIssue = (id: string) => {
    setHealthIssues((prev) => {
      const updated = prev.includes(id) ? prev.filter((h) => h !== id) : [...prev, id];
      try {
        updateSection('health', { chronicConditions: updated });
      } catch {}
      try {
        localStorage.setItem('he_health_issues', JSON.stringify(updated));
      } catch {}
      try {
        saveContraindications({ chronicConditions: updated });
      } catch {}
      return updated;
    });
  };

  /**
   * Кнопка "📋 Автозаполнение из профиля" — загружает значения из UnifiedSettings
   * в локальные useState планировщика. НЕ пишет обратно. Пользователь может
   * отредактировать поля, и только явное "Сохранить в профиль" переносит их в профиль.
   */
  const autofillFromProfile = () => {
    try {
      const prof = profile;
      if (!prof) return;
      const s = (prof.settings || {}) as any;
      if (s.personal) {
        if (s.personal.weight) setWeight(s.personal.weight);
        if (s.personal.height) setHeight(s.personal.height);
        if (s.personal.age) setAge(s.personal.age);
        if (s.personal.sex) setSex(s.personal.sex);
        if (s.personal.bodyFat !== undefined) setBodyFatPct(s.personal.bodyFat);
      }
      if (s.training) {
        // FIX B22 (аудит 2026-10): раньше тип тренинга ВСЕГДА выводился из дней
        // (`daysPerWeek >= 3 > 'mixed'`), затирая выбор пользователя. Теперь берём
        // сохранённый тип, а эвристика по дням осталась только для старых профилей.
        const _tt = resolveTrainType((s.training as any).trainType, s.training.daysPerWeek);
        if ((s.training as any).trainType || s.training.daysPerWeek) setTrainType(_tt);
        if (s.training.minutesPerSession) {
          // не подменяем minutesPerSession напрямую, маппим в workout duration
        }
        if (s.training.primaryGoal) {
          setGoal(s.training.primaryGoal as GoalId);
          setGoalUserSet(true);
        }
        // FIX train-bind: график тренировок из профиля (по кнопке «Из профиля»)
        if (s.training.schedule && typeof s.training.schedule === 'object') {
          const sch = normalizeTrainSchedule(s.training.schedule);
          setLinkToTraining(sch.enabled);
          setTrainStart(sch.startTime);
          setTrainEnd(sch.endTime);
          setTrainingDays([...sch.weeklyDays]);
          setTrainScheduleType(sch.scheduleType);
          setTrainPattern({ ...sch.pattern });
        }
      }
      if (s.lifestyle) {
        if (s.lifestyle.dailySteps !== undefined) setDailySteps(s.lifestyle.dailySteps);
        if (s.lifestyle.sleepHours !== undefined) setSleepHours(s.lifestyle.sleepHours);
        if (s.lifestyle.stressLevel !== undefined) setStressLevel(s.lifestyle.stressLevel);
        // FIX button-audit (J): качество сна в профиле читалось генерацией, но «Из профиля»
        // его не подтягивал — карточка сна оставалась со старым значением.
        // Профиль хранит строку 'good'|'fair'|'poor' (types.ts), плитка планировщика — число
        // 0-10: без маппинга в state попадала строка («fair /10», слайдер 0, нота сна гасла).
        if (s.lifestyle.sleepQuality !== undefined) {
          const _sq: any = s.lifestyle.sleepQuality;
          if (typeof _sq === 'number' && _sq > 0) setSleepQuality(_sq);
          else if (_sq === 'good') setSleepQuality(9);
          else if (_sq === 'fair') setSleepQuality(6);
          else if (_sq === 'poor') setSleepQuality(3);
        }
        if (s.lifestyle.bedtime) setBedTime(s.lifestyle.bedtime);
        if (s.lifestyle.wakeTime) setWakeTime(s.lifestyle.wakeTime);
      }
      if (s.nutrition) {
        // FIX B21: сначала полный набор (`dietTypes`), иначе — одиночный `dietType`
        // для профилей, сохранённых до фикса.
        const _dt = dietPrefsFromNutrition(s.nutrition);
        if (_dt.length) setDietPrefs(_dt as any);
        // mealsPerDay теперь АВТО (ёмкость тарелки) — из профиля не подтягиваем.
        if (s.nutrition.foodAllergies) setAllergens(s.nutrition.foodAllergies);
        // FIX button-audit (J): foodIntolerances — ОБЪЕКТ {lactose:true,...} в UnifiedSettings,
        // а не массив. Старый Array.isArray превращал объект в пустоту — непереносимости
        // из профиля молча не применялись. Массив (legacy) поддерживаем.
        const _intolFromProf = (s.nutrition as any).foodIntolerances;
        if (_intolFromProf && typeof _intolFromProf === 'object' && !Array.isArray(_intolFromProf)) {
          setIntolerances({ ...intolerances, ..._intolFromProf });
        } else if (Array.isArray(_intolFromProf) && _intolFromProf.length > 0) {
          setIntolerances({
            ...intolerances,
            ...Object.fromEntries(_intolFromProf.map((a: string) => [a, true])),
          });
        }
        if (s.nutrition.excludedFoods) setExcludedFoods(s.nutrition.excludedFoods);
        if (s.nutrition.preferredFoods) setPreferredFoods(s.nutrition.preferredFoods);
        if (typeof (s.nutrition as any).favoritesOnly === 'boolean')
          setFavoritesOnly((s.nutrition as any).favoritesOnly);
        if (s.nutrition.preferredByMeal) setPreferredByMeal(s.nutrition.preferredByMeal);
        // FIX 1.1: читаем split-объект г/кг из профиля (не numeric proteinPerKg).
        const _mg = (s.nutrition as any).manualGPerKgSplit;
        if (_mg && typeof _mg === 'object') {
          setManualGPerKg({
            protein: typeof _mg.protein === 'number' && !isNaN(_mg.protein) ? _mg.protein : 0,
            fat: typeof _mg.fat === 'number' && !isNaN(_mg.fat) ? _mg.fat : 0,
            carbs: typeof _mg.carbs === 'number' && !isNaN(_mg.carbs) ? _mg.carbs : 0,
          });
        } else if (s.nutrition.proteinPerKg && typeof s.nutrition.proteinPerKg === 'number') {
          setManualGPerKg({ protein: s.nutrition.proteinPerKg, fat: 0, carbs: 0 });
        }
        // FIX: подтягиваем ручные цели КБЖУ + режим из профиля (иначе «Из профиля»
        // не применял ручной КБЖУ к планированию).
        const _mt = (s.nutrition as any).manualTargets;
        if (_mt && typeof _mt === 'object') {
          if (typeof _mt.kcal === 'number' && _mt.kcal > 0) setManualKcal(_mt.kcal);
          if (typeof _mt.protein === 'number' && _mt.protein > 0) setManualP(_mt.protein);
          if (typeof _mt.fat === 'number' && _mt.fat > 0) setManualF(_mt.fat);
          if (typeof _mt.carbs === 'number' && _mt.carbs > 0) setManualC(_mt.carbs);
        }
        if (
          s.nutrition.kbjuMode === 'manual' ||
          s.nutrition.kbjuMode === 'profile' ||
          s.nutrition.kbjuMode === 'auto'
        ) {
          // если есть ручные цели, не даём auto затереть ручной режим
          if (
            s.nutrition.kbjuMode === 'auto' &&
            _mt &&
            [(_mt as any).kcal, (_mt as any).protein, (_mt as any).fat, (_mt as any).carbs].some(
              (x: any) => typeof x === 'number' && x > 0,
            )
          ) {
            setKbjuMode('manual');
          } else {
            setKbjuMode(s.nutrition.kbjuMode);
          }
        } else if (
          _mt &&
          [(_mt as any).kcal, (_mt as any).protein, (_mt as any).fat, (_mt as any).carbs].some(
            (x: any) => typeof x === 'number' && x > 0,
          )
        ) {
          setKbjuMode('manual');
        }
        if (s.nutrition.sodiumG) {
          /* stored */
        }
        if (s.nutrition.eveningLowCarb) setEveningLowCarb(s.nutrition.eveningLowCarb);
        if (s.nutrition.surplusPct !== undefined) setSurplusPct(s.nutrition.surplusPct);
        // FIX button-audit (J): histamineSensitive — синхронизированный алиас
        // intolerances.lowHistamine. Раньше писался «сырой» сеттер, и гейт генерации
        // (читает intolerances.lowHistamine) оставался выключенным.
        if (s.nutrition.histamineSensitive !== undefined) setHistamineSynced(s.nutrition.histamineSensitive);
        if (
          (s.nutrition as any).proteinSourceMode === 'meat_fish' ||
          (s.nutrition as any).proteinSourceMode === 'balanced'
        ) {
          setProteinSourceMode((s.nutrition as any).proteinSourceMode);
        }
        if (Array.isArray((s.nutrition as any).proteinAnchors)) {
          setProteinAnchors((s.nutrition as any).proteinAnchors.filter((x: unknown) => typeof x === 'string'));
        }
      }
      if (s.health?.chronicConditions) setHealthIssues(s.health.chronicConditions);
      if (s.pharma?.phase)
        setPhase(
          s.pharma.phase === 'baseline'
            ? 'maintenance'
            : s.pharma.phase === 'post_pct'
              ? 'recovery'
              : s.pharma.phase === 'fertility'
                ? 'recovery'
                : (s.pharma.phase as PhaseId),
        );
      if (s.goals?.bbCategory) setBBCategory(s.goals.bbCategory as BBCategory);
      if (s.goals?.lifeStage) setLifeStage(s.goals.lifeStage as LifeStage);
      // FIX (аудит PLN-24): planner-снимок из профиля. Раньше planType/budget/cook/
      // work/special/labs/periodization жили только в localStorage, и «Сохранить в
      // профиль» не делал round-trip.
      const pl = (s as any).planner;
      if (pl && typeof pl === 'object') {
        if (pl.planType) setPlanType(pl.planType as any);
        if (pl.budget) setBudget(pl.budget as any);
        if (typeof pl.cookTimeMin === 'number') setCookTimeMin(pl.cookTimeMin);
        if (pl.cookingSkill) setCookingSkill(pl.cookingSkill as any);
        if (pl.cookingFrequency) setCookingFrequency(pl.cookingFrequency as any);
        if (typeof pl.batchCooking === 'boolean') setBatchCooking(pl.batchCooking);
        if (pl.workFood) setWorkFood(pl.workFood as any);
        if (typeof pl.workScheduleEnabled === 'boolean') setWorkScheduleEnabled(pl.workScheduleEnabled);
        if (typeof pl.workStartTime === 'string') setWorkStartTime(pl.workStartTime);
        if (typeof pl.workEndTime === 'string') setWorkEndTime(pl.workEndTime);
        if (Array.isArray(pl.workDays)) setWorkDays(pl.workDays.map(Boolean));
        if (typeof pl.workScheduleType === 'string') setWorkScheduleType(pl.workScheduleType);
        if (Array.isArray(pl.specialMeals)) {
          try {
            // FIX (PLN-24, ревью): не затираем календарь целиком — записи,
            // добавленные после сохранения профиля, должны остаться.
            const _merged = new Map(readSpecialMeals().map((m) => [specialMealKey(m), m]));
            for (const m of pl.specialMeals) {
              if (m && typeof m === 'object') _merged.set(specialMealKey(m), m);
            }
            writeSpecialMeals([..._merged.values()]);
          } catch {}
        }
        if (pl.labs && typeof pl.labs === 'object') setV2Labs(pl.labs);
        if (pl.variety) setVariety(pl.variety as any);
        if (pl.varietyLevel) setVarietyLevel(pl.varietyLevel as VarietyLevel);
        if (pl.carbPeriodization) setCarbPeriodization(pl.carbPeriodization as any);
        if (pl.proteinPreset) setProteinPreset(pl.proteinPreset as any);
        if (pl.generationMode) setGenerationMode(pl.generationMode as any);
        if (typeof pl.nightCarbs === 'number') setNightCarbs(pl.nightCarbs);
        if (typeof pl.addMilkToBreakfast === 'boolean') setAddMilkToBreakfast(pl.addMilkToBreakfast);
        if (pl.breakfastStyle) setBreakfastStyle(pl.breakfastStyle as any);
        if (pl.breakfastTemplate) setBreakfastTemplate(pl.breakfastTemplate as any);
        if (typeof pl.lunchTime === 'string') setLunchTime(pl.lunchTime);
        if (typeof pl.dinnerTime === 'string') setDinnerTime(pl.dinnerTime);
        if (typeof pl.sleepQuality === 'number') setSleepQuality(pl.sleepQuality);
        if (typeof pl.diaryAdaptation === 'boolean') setDiaryAdaptation(pl.diaryAdaptation);
        if (Array.isArray(pl.lockedFoodIds)) setLockedFoodIds(new Set(pl.lockedFoodIds));
      }
    } catch (e) {
      console.error('[autofillFromProfile]', e);
    }
  };

  /**
   * Кнопка "💾 Сохранить в профиль" — пишет ТЕКУЩИЕ локальные значения в UnifiedSettings.
   * Вызывается по явному действию пользователя.
   */
  const saveToProfile = () => {
    try {
      const cur = getProfile();
      const next = JSON.parse(JSON.stringify(cur.settings || {})) as any;
      if (!next.personal) next.personal = {};
      if (weight) next.personal.weight = weight;
      if (height) next.personal.height = height;
      if (age) next.personal.age = age;
      if (sex) next.personal.sex = sex;
      if (bodyFatPct !== undefined && bodyFatPct !== null) next.personal.bodyFat = bodyFatPct;
      if (!next.training) next.training = {};
      if (goal) next.training.primaryGoal = goal;
      // FIX B22 (аудит 2026-10): тип тренинга теперь СОХРАНЯЕТСЯ (раньше только
      // выводился из дней при загрузке — выбор пользователя терялся).
      if (isTrainType(trainType)) next.training.trainType = trainType;
      // FIX train-bind: график тренировок в профиль (по кнопке «Сохранить в профиль»)
      next.training.schedule = buildTrainSchedule(
        linkToTraining,
        trainStart,
        trainEnd,
        trainingDays,
        trainScheduleType,
        trainPattern,
      );
      // FIX B2 (аудит 2026-10): раньше здесь безусловно писалось
      //   daysPerWeek = число «тренировочных» дней расписания.
      // При ВЫКЛЮЧЕННОЙ привязке isTrainingDayFor() возвращает false для всех 7 дней
      // > в профиль уходило daysPerWeek = 0. Дальше это читалось как
      // workoutsPerWeek (Context:999) > PAL = 1.2 + 0*0.075 = 1.2 > TDEE падал на ~20%
      // во ВСЕХ экранах, которые берут профиль. Теперь при выключенной привязке поле
      // не трогаем вовсе — там остаётся то, что пользователь задал сам.
      if (linkToTraining) {
        const _weeklyTrainDays = [0, 1, 2, 3, 4, 5, 6].filter((d) =>
          isTrainingDayFor(next.training.schedule, d, 0),
        ).length;
        if (_weeklyTrainDays > 0) next.training.daysPerWeek = _weeklyTrainDays;
      }
      if (!next.lifestyle) next.lifestyle = {};
      if (dailySteps !== undefined) next.lifestyle.dailySteps = dailySteps;
      if (sleepHours !== undefined) next.lifestyle.sleepHours = sleepHours;
      if (stressLevel !== undefined) next.lifestyle.stressLevel = stressLevel;
      if (bedTime) next.lifestyle.bedtime = bedTime;
      if (wakeTime) next.lifestyle.wakeTime = wakeTime;
      if (!next.nutrition) next.nutrition = {};
      // FIX B21 (аудит 2026-10): сохраняем ВЕСЬ набор предпочтений, а не только первое.
      // `dietType` остаётся первым элементом — его читают другие экраны (обратная совместимость).
      Object.assign(next.nutrition, dietPrefsToNutritionPatch(dietPrefs));
      if (mealsCount) next.nutrition.mealsPerDay = mealsCount;
      // FIX button-audit (J): раньше пустые массивы НЕ записывались (`if (allergens.length)`),
      // поэтому «очистить всё» не сохранялось — после перезагрузки старые ограничения
      // возвращались из профиля. Пишем ВСЕГДА: пустой массив = осознанно пустой список.
      next.nutrition.foodAllergies = allergens;
      next.nutrition.excludedFoods = excludedFoods;
      next.nutrition.preferredFoods = preferredFoods;
      (next.nutrition as any).favoritesOnly = favoritesOnly;
      next.nutrition.preferredByMeal = preferredByMeal || {};
      // FIX 1.1: ручной г/кг — объект {protein,fat,carbs} пишется в отдельное поле manualGPerKgSplit,
      // НЕ в numeric proteinPerKg (раньше ломал числовое поле для ББ-авто/organ-load).
      next.nutrition.manualGPerKgSplit =
        manualGPerKg.protein > 0 || manualGPerKg.fat > 0 || manualGPerKg.carbs > 0
          ? { protein: manualGPerKg.protein || 0, fat: manualGPerKg.fat || 0, carbs: manualGPerKg.carbs || 0 }
          : undefined;
      // Миграция: heal уже испорченного numeric proteinPerKg (объект → число 1.8, объект переносим в Split).
      if (
        next.nutrition.proteinPerKg &&
        typeof next.nutrition.proteinPerKg === 'object' &&
        !Array.isArray(next.nutrition.proteinPerKg)
      ) {
        if (!next.nutrition.manualGPerKgSplit) next.nutrition.manualGPerKgSplit = next.nutrition.proteinPerKg;
        next.nutrition.proteinPerKg = 1.8;
      }
      next.nutrition.eveningLowCarb = eveningLowCarb;
      // FIX 1.4/1.5: сохраняем ручные цели КБЖУ + режим обратно в профиль.
      // A2-fix (2026-10-18): не оставляем просроченные manualTargets при mode ≠ manual —
      // иначе инициализатор (миграционная ветка) возвращал режим manual после каждой
      // перезагрузки и пользователь не мог навсегда переключиться в auto.
      // B3-fix (2026-10-18): сохраняем и ЧАСТИЧНЫЙ ввод (хотя бы одно поле задано) —
      // раньше требовались все четыре, из-за чего запись только ккал (или только БЖУ)
      // терялась при сохранении профиля; читатели (:962-983) берут поля по одному.
      if (kbjuMode === 'manual') {
        const _mt: { kcal?: number; protein?: number; fat?: number; carbs?: number } = {};
        if (manualKcal !== null) _mt.kcal = manualKcal;
        if (manualP !== null) _mt.protein = manualP;
        if (manualF !== null) _mt.fat = manualF;
        if (manualC !== null) _mt.carbs = manualC;
        if (Object.keys(_mt).length > 0) next.nutrition.manualTargets = _mt;
      } else {
        delete next.nutrition.manualTargets;
      }
      // P1-фикс: режим 'profile' затирался в 'auto' (инициализатор принимает только
      // manual|profile|auto) — после перезагрузки цифры молча менялись.
      next.nutrition.kbjuMode = kbjuMode === 'manual' || kbjuMode === 'profile' ? kbjuMode : 'auto';
      // FIX button-audit (J): surplusPct = 0 — легальное значение (нет профицита), а `if (surplusPct)`
      // его не записывал: выставленный ноль возвращался старым ненулевым процентом.
      next.nutrition.surplusPct = surplusPct;
      next.nutrition.histamineSensitive = histamineSensitive;
      (next.nutrition as any).proteinSourceMode = proteinSourceMode;
      (next.nutrition as any).proteinAnchors = proteinAnchors;
      if (!next.health) next.health = {};
      // FIX button-audit (J): пустой список болезней тоже осознанное значение (сняли все галочки).
      next.health.chronicConditions = healthIssues;
      if (!next.pharma) next.pharma = {};
      next.pharma.phase = phase;
      if (!next.goals) next.goals = {};
      if (bbCategory) next.goals.bbCategory = bbCategory;
      if (lifeStage) next.goals.lifeStage = lifeStage;
      // FIX (аудит PLN-24): полный planner-снимок, чтобы «Сохранить в профиль»
      // не терял planType/budget/cook/work/special/labs/periodization.
      next.planner = {
        version: 1,
        planType,
        budget,
        cookTimeMin,
        cookingSkill,
        cookingFrequency,
        batchCooking,
        workFood,
        workScheduleEnabled,
        workStartTime,
        workEndTime,
        workDays,
        workScheduleType,
        specialMeals: (() => {
          try {
            return readSpecialMeals();
          } catch {
            return [];
          }
        })(),
        labs: v2Labs,
        variety,
        varietyLevel,
        carbPeriodization,
        proteinPreset,
        generationMode,
        nightCarbs,
        addMilkToBreakfast,
        breakfastStyle,
        breakfastTemplate,
        lunchTime,
        dinnerTime,
        sleepQuality,
        diaryAdaptation,
        lockedFoodIds: Array.from(lockedFoodIds || []),
      };
      updateProfile({ settings: next });
    } catch (e) {
      console.error('[saveToProfile]', e);
    }
  };

  const loadSavedPlan = (plan: SavedPlan) => {
    // FIX button-audit: грузим ВЕСЬ план целиком. Раньше отсутствующие в сохранении поля
    // (неделя/3 дня/закупки/вода) не сбрасывались — к загруженному 1-дневному плану
    // прилипали чужие покупки и чужой водный баланс от предыдущего плана.
    saveUndo();
    setDayPlan(plan.dayPlan ?? null);
    setThreeDayPlan(plan.threeDayPlan ?? null);
    setWeekPlan(plan.weekPlan ?? null);
    setShoppingList(plan.shoppingList ?? null);
    setWaterCalc(plan.waterCalc ?? null);
    // FIX button-audit: длина плана из сохранения, а не всегда «1 день» — недельный план
    // выглядел как один день.
    const _pd: 1 | 3 | 7 = plan.weekPlan ? 7 : plan.threeDayPlan ? 3 : 1;
    setPlanDays(_pd);
    // FIX (аудит PLN-19): загрузка не должна оставлять режим правки старой
    // недели/месяца — иначе следующие правки уходят в прежний план.
    setWeekEditDay(null);
    setThreeEditDay(null);
    setMonthPlanMode(false);
    setSelectedWeek(0);
    if (plan.dayPlan) setGenerated(true);
    // FIX button-audit: шапка Питания/дневник читают опубликованные цели — без этого они
    // оставались от прошлого плана.
    try {
      publishPlanTargetsFor(plan as any);
    } catch {}
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // P0-fix (Aug 5 2026): убрана автоматическая синхронизация useState → updateProfile.
  // Теперь поля в планировщике ЛОКАЛЬНЫЕ. Кнопка "💾 Сохранить в профиль" пишет
  // выборочно в useProfile() по явному действию пользователя. Это предотвращает
  // перезапись данных Профиля при промежуточных изменениях в Планировщике.
  // B4-fix: Sync weight/height/age/sex/bodyFat back to profile — ОТКЛЮЧЕНО.
  // (Пользователь должен явно нажать "Сохранить в профиль" — см. `saveToProfile` ниже)

  // Auto-recalc macros when course changes
  // P1-fix: dependency was `injections.length` which missed dose/type changes on
  // an existing injection (same length, different drug). Now keyed on a serialized
  // signature of types+doses so adding/removing/changing a drug all trigger recalc.
  const effectiveKcalRef = useRef(effectiveKcal);
  effectiveKcalRef.current = effectiveKcal;
  // D (Эпик D): сквозной леджер разнообразия для серии генераций месяца —
  // recent-продукты, окно последних 2 дней и использованные рецепты НЕ сбрасываются
  // при переходе между неделями месяца (weekIndex-defined вызовы).
  // P1-1/P1-4 (план разнообразия): + weekFamilies (ротация «одна крупа ≤2 дней
  // недели»), персист he_planner_variety_ledger_v1 — переживает «Перегенерировать».
  const varietyLedgerRef = useRef<{
    foods: Set<string>;
    recipes: Set<string>;
    recent: string[][];
    weekFamilies: string[][];
  }>({ foods: new Set(), recipes: new Set(), recent: [], weekFamilies: [] });
  // Эпик-хвост (детерминизм): seeded-счётчик соли генерации (персист, инкремент на вызов).
  const genSaltRef = useRef<number>(0);
  useEffect(() => {
    try {
      const v = parseInt(localStorage.getItem('he_planner_gen_salt') || '0');
      if (Number.isFinite(v) && v >= 0) genSaltRef.current = v;
    } catch {}
    // P1-1/P1-4: восстановление ledger разнообразия с прошлого запуска/перегенерации.
    try {
      const l = loadVarietyLedger();
      l.foods.forEach((id) => varietyLedgerRef.current.foods.add(id));
      l.recipes.forEach((r) => varietyLedgerRef.current.recipes.add(r));
      varietyLedgerRef.current.recent = l.recent;
      varietyLedgerRef.current.weekFamilies = l.weekFamilies;
    } catch {}
  }, []);
  // Эпик 4: микро/DIAAS-контур между днями (дефициты вчера → prefer-источники сегодня).
  const microLedgerRef = useRef<{ preferIds: Set<string>; notes: string[] }>({ preferIds: new Set(), notes: [] });
  const manualGPerKgRef = useRef(manualGPerKg);
  manualGPerKgRef.current = manualGPerKg;
  // A3-fix: ref для kbjuMode — инсулин-эффект зависит от [injectionsSignature, goal],
  // поэтому режим читается через ref (не через замыкание deps).
  const kbjuModeRef = useRef(kbjuMode);
  kbjuModeRef.current = kbjuMode;
  const injectionsSignature = (Array.isArray(injections) ? injections : [])
    .map((i) => `${i?.type || ''}:${i?.dose || 0}`)
    .join('|');
  useEffect(() => {
    const safeInjections = Array.isArray(injections) ? injections : [];
    const aasCount = safeInjections.filter((i) => i.type === 'ААС').length;
    // FIX manual-card: это ПОДСКАЗКА, а не перезапись. Старый код форсил 2.5
    // поверх любого значения при ААС+масса и клампил к 1.8 без ААС — молча
    // снося ручной ввод г/кг (и сид 2.5 умирал при монтировании). Теперь только
    // заполняем пустое (suggest-if-empty), явный ввод пользователя свят.
    if (aasCount > 0 && goal === 'mass' && !(manualGPerKgRef.current.protein > 0)) {
      setManualGPerKg((prev) => ({ ...prev, protein: 2.5 }));
    }
    const insulinCount = safeInjections.filter((i) => i.type === 'инсулин').length;
    // A3-fix (2026-10-18): инсулин-подсказка (+10% ккал) осмысленна только в ручном
    // режиме — раньше она засеивала manualKcal и в auto: план значение игнорировал,
    // но персист-эффект писал he_manual_kcal, и инициализатор при перезагрузке
    // молча включал режим manual, который пользователь не выбирал.
    if (insulinCount > 0 && kbjuModeRef.current === 'manual') {
      setManualKcal((prev) => prev || Math.round(effectiveKcalRef.current * 1.1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectionsSignature, goal]);

  // P0-fix (Aug 5 2026): мёртвый useEffect чтения `he_nutrition_profile` удалён —
  // этот ключ никем не пишется, код был мёртв. Миграция из этого ключа не нужна:
  // unified-profile.ts мигрирует все настройки в UnifiedSettings, и планировщик
  // читает их через `getProfile()` + `useProfileSection()`.

  // ── Supplement / Water timeline builders (подняты ВЫШЕ generatePlan во избежание TDZ) ──
  const buildSupplementTimeline = (
    mealTimes: { time: string; label: string; pct: number }[],
    isTrainingDay: boolean,
  ) => {
    const userSupps = takenSupplements.map((sid) => ALL_SUBSTANCES.find((a) => a.id === sid)).filter(Boolean);
    const timeline: { time: string; items: { name: string; dose: string; note: string }[] }[] = [];
    mealTimes.forEach((mt) => {
      const isMorning = mt.label === 'Завтрак';
      const isEvening = mt.label === 'Ужин' || mt.label === 'Перекус';
      const isPreW = mt.label === 'Предтрен';
      const isPostW = mt.label === 'Пост-трен';
      const isBed = mt.label === 'Ужин' || mt.label === 'Перекус';
      const slotItems: { name: string; dose: string; note: string }[] = [];
      if (isMorning) {
        if (userSupps.some((s) => (s?.id || '').includes('creatine')))
          slotItems.push({ name: 'Креатин', dose: '5г', note: 'С завтраком для лучшего усвоения' });
        if (userSupps.some((s) => (s?.id || '').includes('d3') || (s?.id || '').includes('vitamin_d')))
          slotItems.push({ name: 'D3+K2', dose: '5000ME+100мкг', note: 'С жирной пищей' });
        if (userSupps.some((s) => (s?.id || '').includes('omega') || (s?.id || '').includes('fish_oil')))
          slotItems.push({ name: 'Омега-3', dose: '2-3г', note: 'С едой для абсорбции' });
        if (userSupps.some((s) => (s?.id || '').includes('nac') || (s?.id || '').includes('n_acetyl')))
          slotItems.push({ name: 'NAC', dose: '600-1200мг', note: 'Защита печени' });
        if (userSupps.some((s) => (s?.id || '').includes('tudca')))
          slotItems.push({ name: 'TUDCA', dose: '500мг', note: 'С едой. Желчеотток' });
      }
      if (
        isPreW &&
        isTrainingDay &&
        userSupps.some((s) => (s?.id || '').includes('bcaa') || (s?.id || '').includes('eaa'))
      )
        slotItems.push({ name: 'BCAA/EAA', dose: '10-15г', note: 'За 30 мин до тренировки' });
      if (isPostW && isTrainingDay) {
        if (userSupps.some((s) => (s?.id || '').includes('whey') || (s?.id || '').includes('protein')))
          slotItems.push({ name: 'Протеин', dose: '30-50г', note: 'После тренировки' });
        if (userSupps.some((s) => (s?.id || '').includes('creatine')))
          slotItems.push({
            name: 'Креатин',
            dose: '5г',
            note: 'С углеводами postW (инсулин усиливает транспорт в мышцы)',
          });
      }
      if (isEvening) {
        if (userSupps.some((s) => (s?.id || '').includes('omega') || (s?.id || '').includes('fish_oil')))
          slotItems.push({ name: 'Омега-3', dose: '2-3г', note: 'Второй приём за день' });
        if (userSupps.some((s) => (s?.id || '').includes('nac') || (s?.id || '').includes('n_acetyl')))
          slotItems.push({ name: 'NAC', dose: '600-1200мг', note: 'Вечерний приём' });
        if (userSupps.some((s) => (s?.id || '').includes('tudca')))
          slotItems.push({ name: 'TUDCA', dose: '500мг', note: 'Вечерний приём' });
      }
      if (isBed) {
        if (userSupps.some((s) => (s?.id || '').includes('magnesium') || (s?.id || '').includes('mg_')))
          slotItems.push({ name: 'Магний', dose: '400мг', note: 'За 30 мин до сна' });
        if (userSupps.some((s) => (s?.id || '').includes('zinc') || (s?.id || '').includes('zn_')))
          slotItems.push({ name: 'Цинк', dose: '30мг', note: 'С едой, не с кальцием' });
        if (userSupps.some((s) => (s?.id || '').includes('melatonin')))
          slotItems.push({ name: 'Мелатонин', dose: '3-5мг', note: 'За 30-60 мин до сна' });
        if (userSupps.some((s) => (s?.id || '').includes('casein')))
          slotItems.push({ name: 'Казеин', dose: '30-40г', note: 'Медленный белок на ночь' });
      }
      if (slotItems.length > 0) timeline.push({ time: mt.time, items: slotItems });
    });
    const phaseSupps: { name: string; dose: string; note: string }[] = [];
    const aasOral = injections.some((i) => i.type === 'ААС' && i.esterType !== 'long');
    const aasAny = injections.some((i) => i.type === 'ААС');
    const hasInsulin = injections.some((i) => i.type === 'инсулин');
    const hasGH = injections.some((i) => i.type === 'ГР');
    if (phase === 'course') {
      if (aasOral) {
        phaseSupps.push({ name: 'NAC', dose: '1200-1800мг', note: 'Оральные ААС → удвоенная доза NAC' });
        phaseSupps.push({ name: 'TUDCA', dose: '1000-1500мг', note: 'Оральные ААС → повышенный желчеотток' });
      }
      if (aasAny) {
        phaseSupps.push({ name: 'Омега-3', dose: '3-6г EPA+DHA', note: 'Кардиопротекция на курсе' });
        phaseSupps.push({ name: 'CoQ10', dose: '200-300мг', note: 'Митохондриальная защита миокарда' });
      }
      if (hasGH) {
        phaseSupps.push({ name: 'Берберин', dose: '500мг 3×/день', note: 'Контроль глюкозы при ГР' });
        phaseSupps.push({ name: 'R-ALA', dose: '300-600мг', note: 'Инсулиносенситайзер при ГР' });
      }
      if (hasInsulin) {
        phaseSupps.push({ name: 'Берберин', dose: '500мг 3×/день', note: 'Инсулиносенситайзер' });
        phaseSupps.push({ name: 'Хром', dose: '400-600мкг', note: 'Усиление действия инсулина' });
      }
    }
    if (phase === 'pct') {
      phaseSupps.push({ name: 'D3+K2', dose: '10000ME+200мкг', note: 'Поддержка тестостерона на ПКТ' });
      phaseSupps.push({ name: 'Цинк', dose: '50мг', note: 'Ароматаза + тестостерон' });
      phaseSupps.push({ name: 'Магний', dose: '500мг', note: 'Сон + кортизол на ПКТ' });
      phaseSupps.push({ name: 'Ашваганда', dose: '600мг', note: 'Адаптоген: кортизол + тестостерон' });
    }
    if (phase === 'cutting') {
      phaseSupps.push({ name: 'L-Карнитин', dose: '2-3г', note: 'Липолиз + транспорт ЖК в митохондрии' });
      phaseSupps.push({ name: 'Зелёный чай', dose: '500мг EGCG', note: 'Термогенез + антиоксидант' });
      phaseSupps.push({ name: 'Йохимбин', dose: '5-10мг', note: 'α2-антагонист — stubborn fat' });
      phaseSupps.push({ name: 'Клетчатка', dose: '10-15г', note: 'Сытость + ЖКТ на дефиците' });
    }
    // #3 Женские правила добавок (тайминг по фазе цикла).
    if (sex === 'female') {
      const fRules = getFemaleSupplementRules((cyclePhase as MenstrualPhase) || 'none');
      if (fRules.length > 0) {
        timeline.push({
          time: '▸ Женское',
          items: [
            { name: 'Тайминг добавок', dose: '—', note: fRules.map((r) => `${r.supplement}: ${r.rule}`).join(' | ') },
          ],
        });
        timeline.push(
          ...fRules.map((r) => ({ time: '', items: [{ name: r.supplement, dose: 'см. правило', note: r.rule }] })),
        );
      }
    }
    if (phaseSupps.length > 0) {
      timeline.push({
        time: '▸ Фаза',
        items: [
          {
            name: `Фаза «${phase}»`,
            dose: '—',
            note: phaseSupps.map((s) => `${s.name} ${s.dose}: ${s.note}`).join(' | '),
          },
        ],
      });
      timeline.push(...phaseSupps.map((s) => ({ time: '', items: [s] })));
    }
    return timeline;
  };
  // Водный таймлайн вынесен в planner-water-timeline.ts (объём = цель, тайминги от сна/тренировки).

  // FIX button-audit: набор исключений последней генерации. Ребаланс после ручных правок
  // («пропустить приём», замена рецептом) раньше шёл БЕЗ него — аллерген мог вернуться в тарелку.
  const _excludedIdsRef = useRef<Set<string>>(new Set());
  const _genSeqRef = useRef<number>(0);
  // ─── Generate Plan ───
  const generatePlan = async (
    days: 1 | 3 | 7,
    weekIndex?: number,
    dayIndex?: number,
    opts?: {
      skipUndo?: boolean;
      async?: boolean;
      overrides?: {
        mealsCount?: number;
        manualTargets?: { kcal?: number; protein?: number; fat?: number; carbs?: number };
        adaptiveKcalOffset?: number;
      };
    },
  ) => {
    const _mySeq = ++_genSeqRef.current;
    // FIX (аудит PLN-07): валидация безопасности — в самой генерации, а не только на кнопках
    // Settings. Results/месяц/регенерация дня больше не обходят pregnancy+cutting/BMI/sleep.
    const _inputError = validatePlannerInputs({
      weight,
      height,
      age,
      sex: sex === 'female' ? 'female' : 'male',
      bodyFatPct,
      lifeStage,
      goal,
      sleepHours,
    });
    if (_inputError) {
      try {
        setErrorMsg(_inputError);
        (window as any).showToast?.(_inputError, 'error');
      } catch {}
      return;
    }
    // ⏳ Неблокирующая генерация 3/7 дней: yield между днями, чтобы UI не фризил.
    // Многодневная генерация (3/7) ВСЕГДА неблокирующая — независимо от вызывающего
    // (месяц и другие точки входа не обязаны помнить про { async: true }).
    const isAsync = opts?.async === true || days >= 3;
    const maybeYield = async () => {
      if (isAsync) await new Promise<void>((r) => setTimeout(() => r(), 20));
    };
    if (isAsync) {
      try {
        setPlanBusy(true);
        setErrorMsg(null);
      } catch {}
    }
    // FIX (аудит PLN-23, ревью): снимок UI-состояния до генерации. При ошибке
    // движка возвращаем не только план, но и planDays/выбранные дни/undo —
    // иначе «1 день → 7 дней» падал, оставляя planDays=7 без weekPlan.
    const _uiBefore = {
      planDays,
      selectedDayIndex,
      weekEditDay,
      threeEditDay,
      undo: undoStack,
    };
    const _restoreUi = () => {
      if (_genSeqRef.current !== _mySeq) return;
      try {
        setPlanDays(_uiBefore.planDays);
        setSelectedDayIndex(_uiBefore.selectedDayIndex);
        setWeekEditDay(_uiBefore.weekEditDay);
        setThreeEditDay(_uiBefore.threeEditDay);
        // FIX (PLN-22, ревью): при месячной генерации (skipUndo) undo-запись
        // создал runMonthPlan; не откатывать её на неудачной неделе.
        if (!opts?.skipUndo) setUndoStack(_uiBefore.undo);
      } catch {}
    };
    try {
      // P1-fix: опция skipUndo для массовой генерации (месяц) — иначе 5×saveUndo заполняет
      // undoStack (cap=5) и уничтожает историю отмен пользователя.
      if (!opts?.skipUndo) saveUndo();
      setPlanDays(days);
      if (dayIndex !== undefined) setSelectedDayIndex(dayIndex);
      setWeekEditDay(null); // FIX button-audit: новая генерация сбрасывает редактирование недели
      setThreeEditDay(null); // B8: и редактирование 3-дневного дня тоже

      // v6: V2 — единственный движок (classic удалён). simple/minimal — пресеты pro (quality:'basic' + variety/budget).
      try {
          const toMin = (t: string) =>
            t?.includes(':') ? parseInt(t.split(':')[0]) * 60 + parseInt(t.split(':')[1]) : 0;
          const bfPct = bodyFatPct > 3 ? bodyFatPct : sex === 'male' ? 15 : 22;
          const lbmKg = weight * (1 - bfPct / 100);
          const trainStartMin = linkToTraining && trainStart?.includes(':') ? toMin(trainStart) : undefined;
          const excludedIds = new Set<string>(excludedFoods || []);
          (healthIssues || []).forEach((hid) => {
            const issue = HEALTH_ISSUES.find((h) => h.id === hid);
            if (issue?.foodIds)
              issue.foodIds.forEach((fid) => {
                if (FOOD_DB.some((f) => f.id === fid)) excludedIds.add(fid);
              });
          });
          getAutoExcludedFoodIds(FOOD_DB, healthIssues || []).forEach((fid) => excludedIds.add(fid));
          // FIX button-audit: «Исключённые категории» (напр. молочка/крупы) теперь жёстко
          // разворачиваются в id и идут тем же путём, что аллергены. Раньше категория
          // фильтровала только пулы, а прямые FOOD_DB-добавки (микро-топ-апы, источники ночи)
          // её игнорировали — настройка «не работала».
          for (const f of FOOD_DB) {
            if ((excludedCategories || []).includes(String(f.category || ''))) excludedIds.add(f.id);
          }
          // FIX allergens-restrictions: аллергены и dietPrefs-ограничения теперь исключаются
          // единым резолвером в ОБОИХ путях генерации (раньше pro-движок их игнорировал).
          for (const fid of resolveAllExcludedFoodIds(FOOD_DB, allergens || [], dietPrefs || [])) excludedIds.add(fid);
          // FIX button-audit: «Веган»/«Пескетарианец» из профиля теперь реально исключают
          // мясо/рыбу/молочку (раньше генерация знала только 'vegetarian').
          for (const fid of resolveDietTypeExclusions(FOOD_DB as any, dietPrefs || [])) excludedIds.add(fid);
          _excludedIdsRef.current = excludedIds;
          try {
            setAllergenExcludedCount(countExcludedByAllergens(FOOD_DB, allergens || []));
          } catch {}
          const lockedIds = new Set<string>([...(lockedFoodIds || [])]);
          // D (Эпик D): сквозной ledger разнообразия — месяц НЕ сбрасывает «недавние»
          // продукты/рецепты между неделями (раньше каждая generatePlan(7, w) начинала
          // с пустого recentFoodIds/_usedRecipeNames → recipes повторялись week-to-week).
          // P1-1/P1-4 (план NUTRITION-VARIETY-PLAN): леджер теперь ПЕРЕЖИВАЕТ и обычные
          // перегенерации (персист he_planner_variety_ledger_v1, капы foods 60 / recipes 30 /
          // recent 2 дня / weekFamilies 7 дней) — «Перегенерировать» больше не даёт тот же
          // план. Мягкая деприоритизация с fresh-гейтами — гарантии (квоты/капы) не меняются.
          const _ledger = varietyLedgerRef.current;
          const recentFoodIds = _ledger.foods;
          // B5 (междневная ротация): семейства гарниров предыдущих дней текущей генерации —
          // движок деприоритизирует «рис в каждый день», если есть ≥2 свежих альтернатив.
          const recentStapleFamilies = new Set<string>();
          const collectFoods = (plan: any) => {
            if (plan?.meals)
              plan.meals.forEach((m: any) =>
                m.items?.forEach((it: any) => {
                  if (it.id) recentFoodIds.add(it.id);
                }),
              );
            if (plan?.days)
              plan.days.forEach((d: any) =>
                d?.meals?.forEach((m: any) =>
                  m.items?.forEach((it: any) => {
                    if (it.id) recentFoodIds.add(it.id);
                  }),
                ),
              );
          };
          const collectFamilies = (plan: any) => {
            const addFrom = (items: any[]) =>
              items.forEach((it: any) => {
                const fam = stapleFamilyOf(it.id || '');
                if (fam) recentStapleFamilies.add(fam);
              });
            if (plan?.meals) plan.meals.forEach((m: any) => addFrom(m.items || []));
            if (plan?.days) plan.days.forEach((d: any) => d?.meals?.forEach((m: any) => addFrom(m.items || [])));
          };
          if (days >= 3 && dayPlan) {
            collectFoods(dayPlan);
            collectFamilies(dayPlan);
          }
          if (days >= 7 && threeDayPlan) {
            collectFoods(threeDayPlan);
            collectFamilies(threeDayPlan);
          }
          // P0-7 (разнообразие): при недельной перегенерации recents читались только из
          // 3дн-плана — weekPlan (прошлая неделя) игнорировался, и новая неделя стартовала
          // «с чистой памятью», повторяя набор прошлой недели. Мягкая деприоритизация.
          if (days >= 7 && weekPlan) {
            collectFoods(weekPlan as any);
            collectFamilies(weekPlan as any);
          }
          if ((dietPrefs || []).includes('vegetarian')) {
            Object.entries(FOOD_ALLERGEN_DIET).forEach(([fid, tags]) => {
              if (tags.isVegetarian === false) excludedIds.add(fid);
            });
          }
          // FIX button-audit: явный dayIndex из вызова имеет приоритет. Раньше аргумент
          // игнорировался, а `setSelectedDayIndex(idx)` ещё не применён в этом тике — клик по
          // дню недели собирал ПРЕДЫДУЩИЙ день (тренировка/отдых, циклирование, фаза цикла)
          // и подписывал его новым днём.
          const dayIdx = days === 1 ? (dayIndex ?? selectedDayIndex) : 0;
          const isTrainingDay = isTrainDay(dayIdx);
          // Эпик-хвост (детерминизм): seeded-соль — персистентный счётчик (he_planner_gen_salt).
          // Первая генерация при равных входах всегда даёт один план (соль 0), каждая
          // следующая «Перегенерировать» инкрементирует — новый вариант. Инвариант плана
          // «детерминизм (seeded)» соблюдается: одинаковые входные + счётчик = тот же выход.
          const planRandomSalt = (() => {
            const s = genSaltRef.current;
            genSaltRef.current = s + 1;
            try {
              localStorage.setItem('he_planner_gen_salt', String(genSaltRef.current));
            } catch {}
            return s % 1000000;
          })();
          // 🍳 Режим «по рецептам»: имена рецептов, уже использованные в МНОГОДНЕВНОМ плане
          // (разнообразие между днями — один рецепт не повторяется на протяжении генерации).
          // D (Эпик D): в месяце леджер не сбрасывается между неделями.
          const _usedRecipeNames = _ledger.recipes;

          // Эпик 4: микро/DIAAS-контур — сброс лидера для обычной генерации, сквозной в месяце.
          const _microLedger =
            weekIndex !== undefined
              ? microLedgerRef.current
              : (microLedgerRef.current = { preferIds: new Set(), notes: [] });

          // 🧪 Собираем lab values из v2Labs (строки → числа) для диетической коррекции.
          // ВАЖНО (units-fix): v2Labs содержит и СЫВОРОТОЧНЫЕ анализы (ALT/AST/LDL/гематокрит/…),
          // и ЦЕЛЕВЫЕ дневные электролиты питания (Натрий/Калий/Магний в мг). Движок
          // computeLabDietAdjustment трактует Na/K как сывороточные (K >5.0 ммоль/л, Na >145 ммоль/л);
          // unit-guard в движке реагирует ТОЛЬКО на сывороточный диапазон (K 2.5–10, Na 100–200),
          // поэтому дневные 4500 мг калия не дают ложную «гиперкалиемию». Передаём всё (uppercase),
          // а решение о применимости — в движке.
          const SERUM_LAB_KEYS = new Set([
            'glucose',
            'insulin',
            'homa_ir',
            'alt',
            'ast',
            'ggt',
            'creatinine',
            'urea',
            'hematocrit',
            'hemoglobin',
            'hdl',
            'ldl',
            'apob',
            'tsh',
            'vitamin_d',
            'ferritin',
            'homocysteine',
            'crp',
            'testosterone',
            'estradiol',
            'prolactin',
            'hba1c',
            'glycated_hemoglobin',
            'sodium',
            'potassium',
            'magnesium',
          ]);
          const labValuesForPlan: Record<string, number> = {};
          Object.entries(v2Labs).forEach(([key, val]) => {
            const k = (key || '').toLowerCase();
            if (!SERUM_LAB_KEYS.has(k)) return; // прочие ключи (рецепты/настройки) не анализы
            const num = parseFloat(val as string);
            if (!isNaN(num) && num > 0) labValuesForPlan[k.toUpperCase()] = num;
          });

          // Адаптация по дневнику: компенсация вчерашнего отклонения для сегодняшнего дня.
          // FIX stale-closure (button-audit): явные ручные цели из opts перекрывают state —
          // иначе кнопки «Применить в КБЖУ»/«Применить к плану» собирали день по старым целям.
          const _mtOv = opts?.overrides?.manualTargets;
          // FIX button-audit: 0 — легальная цель (напр. жир 0 в кето-дне), поэтому «ноль» считается
          // заданным значением, а не отсутствием; защита от мусора остаётся через isFinite.
          const _numOv = (v: unknown): number | undefined =>
            typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined;
          const _ovKcal = _numOv(_mtOv?.kcal);
          const _ovP = _numOv(_mtOv?.protein);
          const _ovF = _numOv(_mtOv?.fat);
          const _ovC = _numOv(_mtOv?.carbs);
          const _manualRun =
            kbjuMode === 'manual' ||
            _ovKcal !== undefined ||
            _ovP !== undefined ||
            _ovF !== undefined ||
            _ovC !== undefined;
          // FIX button-audit: БУЧ привязан к тренировкам — «ударные» 3 дня недели
          // (первые три тренировки окна 0..6). Остальные тренировки идут как НУ.
          const _butchHighOffsets = (() => {
            const set = new Set<number>();
            for (const o of [0, 1, 2, 3, 4, 5, 6]) {
              if (isTrainDay(o) && set.size < 3) set.add(o);
            }
            return set;
          })();
          const _effAdaptiveOffset =
            opts?.overrides?.adaptiveKcalOffset !== undefined
              ? opts.overrides.adaptiveKcalOffset
              : adaptiveKcalOffsetRef.current;
          const _effDayTargets =
            !_manualRun && kbjuMode === 'auto' && _effAdaptiveOffset !== adaptiveKcalOffset
              ? buildTargetsForOffset(_effAdaptiveOffset)
              : dayTargets;
          const _effApplied =
            _effDayTargets !== dayTargets
              ? applyBBNutritionToTargets({
                  protein: _effDayTargets.protein,
                  fats: _effDayTargets.fats,
                  carbs: _effDayTargets.carbs,
                  kcal: _effDayTargets.kcal,
                  bbNote: bbNutritionNote,
                  locked: kbjuMode === 'manual',
                })
              : { kcal: effectiveKcal, protein: effectiveP, fats: effectiveF, carbs: effectiveC };
          const baseGoalKcal = Math.max(MANUAL_GOAL_FLOORS.kcal, _ovKcal ?? (_effApplied.kcal || weight * 30 || 2500));
          const baseGoalP = Math.max(MANUAL_GOAL_FLOORS.protein, _ovP ?? (_effApplied.protein || weight * 2 || 160));
          const baseGoalF = Math.max(MANUAL_GOAL_FLOORS.fat, _ovF ?? (_effApplied.fats || weight * 0.8 || 70));
          const baseGoalC = Math.max(MANUAL_GOAL_FLOORS.carbs, _ovC ?? (_effApplied.carbs || weight * 3.5 || 300));
          // FIX button-audit: движок поднимает цели до физиологических минимумов (1200 ккал /
          // 80 Б / 30 Ж / 50 У), а плитки показывают введённые числа — пользователь видел одно,
          // готовилось другое. Теперь расхождение явно названо в заметках дня.
          const _floorNotes: string[] = [];
          {
            const _inKcal = _ovKcal ?? (kbjuMode === 'manual' ? manualKcal : null) ?? effectiveKcal;
            const _inP = _ovP ?? (kbjuMode === 'manual' ? manualP : null) ?? effectiveP;
            const _inF = _ovF ?? (kbjuMode === 'manual' ? manualF : null) ?? effectiveF;
            const _inC = _ovC ?? (kbjuMode === 'manual' ? manualC : null) ?? effectiveC;
            if (typeof _inKcal === 'number' && _inKcal > 0 && _inKcal < 1200)
              _floorNotes.push('ккал ' + Math.round(_inKcal) + ' → 1200 (минимум)');
            if (typeof _inP === 'number' && _inP > 0 && _inP < 80)
              _floorNotes.push('белок ' + Math.round(_inP) + ' → 80 г (минимум)');
            if (typeof _inF === 'number' && _inF > 0 && _inF < 30)
              _floorNotes.push('жиры ' + Math.round(_inF) + ' → 30 г (минимум)');
            if (typeof _inC === 'number' && _inC > 0 && _inC < 50)
              _floorNotes.push('углеводы ' + Math.round(_inC) + ' → 50 г (минимум)');
          }
          // Эпик 5: rolling-компенсация считается ВНУТРИ buildOneDay по дате каждого дня
          // (день N компенсирует факт дня N−1) — см. ниже.
          // Smart 7-day variety: rolling window of food IDs from the last 2 built days.
          // recentFoodIds (existing) accumulates ALL prior days; hardWindow holds the last 2
          // for the stricter hard-exclusion (adjacent days don't repeat products).
          // D (Эпик D): в месяце окно сшивается с прошлой неделей (стык недель не повторяет стейплы).
          // P1-1: леджер теперь персистится — окно последних 2 дней живёт и между перегенерациями.
          const hardWindow: string[][] =
            varietyLedgerRef.current.recent.length > 0 ? [...varietyLedgerRef.current.recent] : [];
          // FIX «свалка»: offset уже пушивший семейства в weekFamilies (в week-пути день 0
          // строится дважды: d1 + week-цикл — двойной пуш давал бан с первого дня недели).
          const _pushedFamOffsets = new Set<number>();
          const collectDayFoods = (day: any): string[] => {
            const ids: string[] = [];
            if (day?.meals)
              day.meals.forEach((m: any) =>
                m.items?.forEach((it: any) => {
                  if (it.id) ids.push(it.id);
                }),
              );
            return ids;
          };

          // FIX (аудит PLN-28): рецептурный режим мог молча откатиться на продукты.
          // Флаг собирается по дням и один раз показывается тостом после генерации.
          let _recipeFallback = false;
          // FIX (аудит PLN-25): simple/minimal скрывают Pro-настройки — генерация
          // не должна применять их «из-под полы». Настройки не стираем: вернувшись
          // в Pro, пользователь получает их обратно.
          const _isProMode = plannerMode === 'pro';
          const _isMinimalMode = plannerMode === 'minimal';
          const buildOneDay = async (offset: number): Promise<any> => {
            // Эпик 1 + Wave 5: для многодневной генерации (3/7 дней) пересчитываем
            // циклирование ББ-плана по РЕАЛЬНОМУ дню недели каждого дня (todayDow + offset),
            // а не замораживаем результат «сегодня» на всю неделю. В manual-режиме locked=true.
            const _dayDow = (((new Date().getDay() || 7) - 1 + offset) % 7) + 1;
            const _dayBb = bbNutritionNote
              ? applyBBNutritionToTargets({
                  protein: _effDayTargets.protein,
                  fats: _effDayTargets.fats,
                  carbs: _effDayTargets.carbs,
                  kcal: _effDayTargets.kcal,
                  bbNote: bbNutritionNote,
                  todayDow: _dayDow,
                  locked: _manualRun,
                })
              : null;
            const dayBaseGoalKcal = _dayBb ? Math.max(1200, _dayBb.kcal || baseGoalKcal) : baseGoalKcal;
            const dayBaseGoalP = _dayBb ? Math.max(80, _dayBb.protein || baseGoalP) : baseGoalP;
            const dayBaseGoalF = _dayBb ? Math.max(30, _dayBb.fats || baseGoalF) : baseGoalF;
            const dayBaseGoalC = _dayBb
              ? Math.max(planType === 'keto' ? 0 : 50, _dayBb.carbs || baseGoalC)
              : baseGoalC;
            const isTrain = isTrainDay(offset);
            // FIX (аудит PLN-25, ревью): периодизация — Pro-настройка; в simple/minimal
            // скрытая карточка не должна менять день.
            // FIX (аудит PLN-12): ручное КБЖУ — «ровно введённые граммы»; карб-цикл
            // не имеет права двигать день.
            const _perio =
              _isProMode && !_manualRun
                ? applyCarbPeriodizationMods(carbPeriodization, offset, isTrain, _butchHighOffsets)
                : { dayKcalMod: 1, dayCarbMod: 1, isRefeedDay: false };
            let dayKcalMod = _perio.dayKcalMod,
              dayCarbMod = _perio.dayCarbMod;
            let isRefeedDay = _perio.isRefeedDay;
            // Эпик 6: день тяжёлых ног/высокого объёма — угли +25%, ккал +5%
            // (Helms 2014/2019: legs/high-volume день — максимальная гликогеновая ёмкость).
            // heavyTrainDay — день недели из DAY_LABELS; применяется поверх периодизации.
            const _isHeavyDay = _isProMode && !_manualRun && isHeavyDayForOffset(heavyTrainDay, offset, DAY_LABELS);
            if (_isHeavyDay) {
              dayKcalMod *= 1.05;
              dayCarbMod *= 1.25;
            }
            // #1 Женская фаза цикла: ручной выбор — оверрайд; иначе авто-фаза из календаря
            // (Эпик 7: средняя длина + последний лог начала периода, he_cycle_log).
            // P3-fix: в многодневной генерации фаза считается на ДАТУ дня (offset),
            // а не всегда на «сегодня» — иначе вся неделя жила в одной фазе.
            const _cycleDate = isoAddDays(isoToday(), offset);
            const _autoCycle = autoCyclePhase(undefined, _cycleDate);
            const _cyclePhaseEff: MenstrualPhase =
              sex === 'female'
                ? (cyclePhase as MenstrualPhase) && (cyclePhase as MenstrualPhase) !== 'none'
                  ? (cyclePhase as MenstrualPhase)
                  : _autoCycle.phase
                : 'none';
            const _cycleCalendarNote =
              sex === 'female' && (!cyclePhase || cyclePhase === 'none') && _cyclePhaseEff !== 'none'
                ? `📅 Фаза цикла рассчитана по календарю: ${CYCLE_PHASE_RU[_cyclePhaseEff]} (длина цикла ${_autoCycle.length} дн). Ручной выбор в настройках перекрывает.`
                : undefined;
            const _mp =
              sex === 'female'
                ? getMenstrualPhaseNutrition(_cyclePhaseEff, {
                    irregularCycleOrOcp: _isProMode ? irregularCycleOrOcp : false,
                  })
                : null;
            if (_mp) {
              dayKcalMod *= _mp.kcalMod;
              dayCarbMod *= _mp.carbMod;
            }
            // #2 Кости/кальций для женщин: повышенный Ca при низком %жира/аменорее/менопаузе.
            const _caInfo = sex === 'female' ? getCalciumTarget('female', bfPct, _cyclePhaseEff, age) : null;
            const _boneNotes: string[] = [];
            if (_caInfo && _caInfo.boneRisk) _boneNotes.push(_caInfo.note, calciumDoseSplitNote());
            // #7 Сон-питание: при плохом сне/дефиците — триптофан/Mg/вишня.
            // #6 Diet-break диагностика: долгая сушка + метаболическая адаптация → рекомендация 2-недельного maintenance.
            // #5 Категория бодибилдинга → целевой %жира + акцент.
            const _bbCat = getBBCategory(bbCategory, sex);
            const _categoryNote: string | undefined = _bbCat
              ? `${_bbCat.label}: целевой %жира ~${_bbCat.targetBodyFatPct}% — ${_bbCat.note}`
              : undefined;
            // #3 Категория -> агрессивность дефицита при сушке (суше категории -> больше дефицит, с капом RED-S).
            // #3+#7 Категория + target-BF: комбинированный дефицит-мод (более консервативный, без RED-S).
            if (_bbCat) {
              const _defMod = getCombinedDeficitMod(
                bfPct,
                _bbCat.targetBodyFatPct,
                goal === 'cutting' || goal === 'fat_loss',
              );
              dayKcalMod *= _defMod;
            }
            // #4 Пик-неделя ББ: legacy-множители удалены — единый план через bbContestPrepPlan
            let _peakNote: string | undefined = undefined;
            // #10 Жизненные этапы / контрацепция.
            const _lifeStageNote: string | undefined =
              sex === 'female' ? getLifeStageNote(lifeStage) || undefined : undefined;
            const _dietBreakNote: string | undefined =
              (goal === 'cutting' || goal === 'fat_loss') && metabolicAdaptEnabled && metabolicAdaptPct > 0
                ? '📉 Diet break рекомендован: метаболическая адаптация обнаружена. Перейдите на 2 недели maintenance (калорий поддержания) для восстановления лептина/гормонов и щитовидной. Белок 2.2 г/кг, углеводы восстановления, тренировки сохранить.'
                : undefined;
            const _sleepParts: string[] = [];
            if (sleepHours < 7 || sleepQuality < 6)
              _sleepParts.push(
                '😴 Сон слабый: добавьте tryptophan-источники (индейка, яйцо, творог, овсянка) + Mg glycinate на ночь. Тарт-вишня (мелатонин) перед сном. Избегать кофеин/алкоголя после 15:00.',
              );
            // P1-фикс: стресс больше не тихий no-op — даёт видимую заметку (на калораж/макросы не влияет).
            if (stressLevel >= 7)
              _sleepParts.push(
                '😰 Высокий стресс: кортизол↑ → приоритет Mg glycinate/теанину/ашваганде, стабильные приёмы, не урезайте калории агрессивно.',
              );
            const _sleepNote: string | undefined = _sleepParts.length > 0 ? _sleepParts.join(' ') : undefined;
            // Эпик 5: скользящая компенсация — база даты КАЖДОГО дня серии (день N
            // компенсирует факт дня N−1). Раньше применялась только к offset 0.
            const _prepDate = isoAddDays(isoToday(), offset);
            const diaryComp: CompensationResult | null = diaryAdaptation
              ? computeRollingCompensation(
                  { kcal: baseGoalKcal, p: baseGoalP, f: baseGoalF, c: baseGoalC },
                  7,
                  _prepDate,
                )
              : null;
            // #7 Anti-oscillation: если компенсация и cycling толкают в одну сторону —
            // демпфируем компенсацию (не стекаем +15% training-day с +200 недобора).
            // FIX (аудит PLN-11): ручное КБЖУ — «ровно введённые граммы»; компенсация
            // по дневнику в ручном режиме не применяется.
            const _diaryActive = !!(diaryComp && diaryComp.applied) && !_manualRun;
            const _cycDir = dayKcalMod - 1; // >0 = up-day, <0 = down-day
            const _dampK =
              _diaryActive && Math.sign(_cycDir) === Math.sign(diaryComp.delta.kcal) ? 1 - Math.abs(_cycDir) : 1;
            const _dampC =
              _diaryActive && Math.sign(dayCarbMod - 1) === Math.sign(diaryComp.delta.c)
                ? 1 - Math.abs(dayCarbMod - 1)
                : 1;
            // Эпик 1: недельная волна 2+1 (бывший periodizationEnabled) — в applyCarbPeriodizationMods (mode 'wave').
            // #4b Пик-неделя ББ / 🏁 Contest prep: абсолютные цели по РЕАЛЬНОЙ дате дня
            // (today + offset) — приоритет над cycling/компенсацией.
            // Приоритет источников: единый план (goals.bbContestPrepPlan, покрывает и подготовку)
            // → legacy конфиг (goals.bbPeakConfig, только пик-неделя).
            const _specialNotes: string[] = [];
            // Полы целей из настроек (см. _floorNotes выше) — показываем честно.
            if (typeof _floorNotes !== 'undefined' && _floorNotes.length > 0) {
              _specialNotes.push('⚖️ Цели подняты до минимумов движка: ' + _floorNotes.join(', ') + '.');
            }
            const _specialMealOverrides: {
              targetLabel: string;
              kind: 'cheat' | 'refeed' | 'fast' | 'custom';
              p?: number;
              c?: number;
              f?: number;
            }[] = [];
            let _fastingDay = false;
            try {
              // FIX (аудит PLN-25, ревью): календарь спецприёмов — Pro-карточка.
              const _sm = _isProMode && !_manualRun ? JSON.parse(localStorage.getItem('he_special_meals') || '[]') : [];
              if (Array.isArray(_sm)) {
                const _todaySpecial = _sm.filter((m: any) => m && m.date === _prepDate);
                if (!isRefeedDay) {
                  const _rf = _todaySpecial.find((m: any) => m.type === 'refeed');
                  if (_rf) {
                    isRefeedDay = true;
                    dayKcalMod = 1.12;
                    dayCarbMod = 2.2;
                    _specialNotes.push(
                      '🔄 Рефид по расписанию: углеводы ×2.2, жиры снижены — восстановление гликогена и лептина.',
                    );
                  }
                }
                const _cm = _todaySpecial.find((m: any) => m.type === 'cheat_meal');
                if (_cm && !isRefeedDay) {
                  dayKcalMod = Math.max(dayKcalMod, 1.12);
                  _specialNotes.push(
                    '🍔 Читмил по расписанию: калорийность дня повышена, один приём — свободный выбор (до 1500 ккал). Не компенсировать на следующий день.',
                  );
                }
                const _fast = _todaySpecial.find((m: any) => m.type === 'fast');
                if (_fast) {
                  _fastingDay = true;
                  dayKcalMod = Math.min(dayKcalMod, 0.75);
                  dayCarbMod = Math.min(dayCarbMod, 0.7);
                  _specialNotes.push(
                    '⏳ Фастинг по расписанию: калорийность снижена, приёмов меньше, первый приём позже (окно ~8 ч, напр. 12:00–20:00).',
                  );
                }
                // E23: диет-брейк — ПОЛНОЦЕННЫЙ день/неделя на поддержании (калории к поддержанию,
                // углеводы выше, дефицит приостановлен). Календарь пишет по одному такому дню на каждый
                // день брейк-недели. Калорийность — от TDEE профиля (или +12% к цели дефицита).
                const _db = _todaySpecial.find((m: any) => m.type === 'diet_break');
                if (_db) {
                  const _maint = Math.max(1200, Math.round((calcTargets as any)?.tdee || baseGoalKcal * 1.12));
                  dayKcalMod = Math.max(dayKcalMod, _maint / Math.max(1, baseGoalKcal));
                  dayCarbMod = Math.max(dayCarbMod, 1.15);
                  _specialNotes.push(
                    '🏖 Diet break: день на поддержании — калории к поддержанию, углеводы выше, дефицит приостановлен (гормоны/лептин/психика).',
                  );
                }
                // E6 (спецприём → замена приёма): записи календаря с replaceMeal РЕАЛЬНО
                // перестраивают целевой приём (раньше только баннер «замена: Ужин»).
                for (const _s of _todaySpecial) {
                  if (!_s.replaceMeal) continue;
                  _specialMealOverrides.push({
                    targetLabel: _s.replaceMeal,
                    kind: _s.type === 'cheat_meal' ? 'cheat' : _s.type === 'refeed' ? 'refeed' : 'fast',
                  });
                }
              }
            } catch {}
            // E6: активная конфигурация спецприёма (модалка) с включённой заменой — явные макросы.
            if (_isProMode && !_manualRun && specialMealMode && specialMealReplaceMode) {
              // P1-fix: явный «Заменить приём» приоритетнее, иначе цель берётся из «Времени приёма»
              // (раньше без явной цели выбор времени не влиял ни на что — «показано ≠ применяется»).
              const _smTarget = effectiveSpecialMealTarget(specialMealReplaceTarget, specialMealTiming);
              if (_smTarget)
                _specialMealOverrides.push({
                  targetLabel: _smTarget,
                  kind: 'custom',
                  p: specialMealProteinG,
                  c: specialMealCarbsG,
                  f: specialMealTiming === 'before_bed' ? 10 : specialMealFatG,
                });
            }
            const _effMealsRaw = _fastingDay
              ? Math.max(3, (opts?.overrides?.mealsCount ?? mealsCount) - 1)
              : (opts?.overrides?.mealsCount ?? mealsCount);
            const _effMealsCount = _effMealsRaw;
            // FIX B7: читаем prep-план/конфиг из ref — они актуальны уже в том же тике,
            // где их только что выставили (setState приходит на следующем рендере).
            const _bbPrepPlan = bbPrepPlanRef.current;
            const _bbPrepConfig = bbPrepConfigRef.current;
            const _inPrepWindow = _bbPrepPlan ? prepPhaseForDate(_bbPrepPlan, _prepDate) !== null : false;
            // 🗓 Годовой план: активный блок на дату (для подсказки про contest prep).
            const _annualPhase = annualPlan ? annualPlanPhaseForDate(annualPlan, _prepDate) : null;
            // B19-доп (запрос пользователя, 2026-10-29): РУЧНОЕ КБЖУ — ИСТОЧНИК ИСТИНЫ.
            // Пользователь ввёл граммы сам, поэтому ни волна периодизации, ни «тяжёлый»
            // день, ни фаза цикла, ни спецприёмы не имеют права их масштабировать: иначе
            // баннер «План будет собран на: …» врёт. Что было: ручные 310 г углеводов на
            // рефиде становились 682 г (×2.2), жир 80 г → 40 г (рефид делит жир пополам),
            // тяжёлый день молча добавлял +25% углеводов к введённому числу.
            if (_manualRun) {
              dayKcalMod = 1;
              dayCarbMod = 1;
              isRefeedDay = false;
              // Заметки выше обещают «углеводы ×2.2 / углеводы выше / день на поддержании» —
              // в ручном режиме это неправда, поэтому убираем их, а не оставляем врать.
              for (let _ni = _specialNotes.length - 1; _ni >= 0; _ni--) {
                if (/×2\.2|×1\.25|углеводы выше|поддержании/.test(_specialNotes[_ni])) _specialNotes.splice(_ni, 1);
              }
              _specialNotes.push(
                '🔒 Ручное КБЖУ: цели дня — ровно введённые вами граммы. Волна периодизации, тяжёлый день, фаза цикла и спецприёмы их не масштабируют.',
              );
            }
            // B11 (аудит 2026-10): волна карб-периодизации больше не безлимитна. Базовая цель
            // (baseGoalC) уже ограничена клиническим потолком в buildDayTargets, а сама волна
            // ограничена абсолютным пределом 12 г/кг (см. applyCarbWave). Дни явной
            // суперкомпенсации (рефид/карб-лоад) и ручной режим (пользователь сам задал
            // граммы, потолок в нём уже отключён через carbCapGPerKg = 0) — исключения.
            const _waveC = applyCarbWave(dayBaseGoalC, dayCarbMod, weight, {
              allowSupercompensation: isRefeedDay || _manualRun,
              minCarbG: planType === 'keto' ? 0 : undefined,
            });
            if (_waveC.waveClipped) {
              _specialNotes.push(
                `🔁 Волна карб-периодизации ограничена физиологическим пределом ${CARB_WAVE_HARD_CAP_G_PER_KG} г/кг (${Math.round(weight * CARB_WAVE_HARD_CAP_G_PER_KG)} г): выше этого уровня углеводы не дают дополнительного гликогена.`,
              );
            }
            const _peakTargets = (() => {
              let pt =
                _bbPrepPlan && _inPrepWindow
                  ? nutritionTargetsForPrepDate(
                      _prepDate,
                      _bbPrepPlan,
                      {
                        kcal: Math.round(
                          Math.max(1200, dayBaseGoalKcal * dayKcalMod) +
                            (_diaryActive ? diaryComp.delta.kcal * _dampK : 0),
                        ),
                        proteinG: Math.round(Math.max(80, dayBaseGoalP) + (_diaryActive ? diaryComp.delta.p : 0)),
                        fatG: Math.round(
                          Math.max(30, dayBaseGoalF * (isRefeedDay ? 0.5 : 1)) + (_diaryActive ? diaryComp.delta.f : 0),
                        ),
                        carbsG: Math.round(_waveC.carbsG + (_diaryActive ? diaryComp.delta.c * _dampC : 0)),
                        waterMl: 3000,
                        sodiumMg: PREP_SODIUM_BASE_MG,
                      },
                      { isHeavyTrainDay: isTrainDay(offset) },
                    )
                  : _bbPrepConfig
                    ? computePeakWeekNutritionTargets(
                        _prepDate,
                        {
                          kcal: Math.round(
                            Math.max(1200, dayBaseGoalKcal * dayKcalMod) +
                              (_diaryActive ? diaryComp.delta.kcal * _dampK : 0),
                          ),
                          proteinG: Math.round(Math.max(80, dayBaseGoalP) + (_diaryActive ? diaryComp.delta.p : 0)),
                          fatG: Math.round(
                            Math.max(30, dayBaseGoalF * (isRefeedDay ? 0.5 : 1)) +
                              (_diaryActive ? diaryComp.delta.f : 0),
                          ),
                          carbsG: Math.round(_waveC.carbsG + (_diaryActive ? diaryComp.delta.c * _dampC : 0)),
                          waterMl: 3000,
                          sodiumMg: PREP_SODIUM_BASE_MG,
                        },
                        _bbPrepConfig,
                      )
                    : null;
              const _visSync = peakVisualSyncRef.current;
              if (pt && (pt.phase || _inPrepWindow) && _visSync && _visSync.date === _prepDate) {
                const dC = Number(_visSync.deltaCarbsG) || 0;
                const dW = Number(_visSync.waterDeltaMl) || 0;
                const dNa = Number(_visSync.sodiumDeltaMg) || 0;
                if (dC !== 0 || dW !== 0 || dNa !== 0) {
                  const nextCarbs = Math.max(20, Math.round((pt.carbsG || 0) + dC));
                  const actualDC = nextCarbs - (pt.carbsG || 0);
                  const nextKcal = Math.max(1200, Math.round((pt.kcal || 0) + actualDC * 4));
                  const nextWater = Math.max(500, Math.round((pt.waterMl || 3000) + dW));
                  const nextSodium = Math.max(300, Math.round((pt.sodiumMg || PREP_SODIUM_BASE_MG) + dNa));
                  pt = {
                    ...pt,
                    carbsG: nextCarbs,
                    kcal: nextKcal,
                    waterMl: nextWater,
                    sodiumMg: nextSodium,
                    note: `${pt.note ? pt.note + ' · ' : ''}👁 Визуал (${_visSync.visual}): У ${actualDC >= 0 ? '+' : ''}${actualDC}г, 💧 ${dW >= 0 ? '+' : ''}${dW}мл, 🧂 ${dNa >= 0 ? '+' : ''}${dNa}мг`,
                  };
                }
              }
              return pt;
            })();
            if (_peakTargets?.phase) _peakNote = _peakTargets.note;
            else if (_bbPrepPlan && _peakTargets?.note) _peakNote = _peakTargets.note;
            else if (
              _annualPhase &&
              _annualPhase.block.ref.kind === 'BB' &&
              _annualPhase.block.ref.phase === 'contest_prep' &&
              !_bbPrepPlan &&
              !_bbPrepConfig &&
              !_peakNote
            ) {
              _peakNote =
                '🏁 Годовой план: эта неделя — contest prep, но prep-план не собран. Соберите «🏁 Contest prep» в ББ-авто (или включите «🎭 Пик-неделю» у блока в Годовом плане) — иначе цели подготовки не применяются.';
            }
            const _applyPrepTargets = !!(_peakTargets && (_peakTargets.phase || _inPrepWindow));
            const _bankSched =
              days >= 3 && calorieBankEventDay !== null && !_manualRun && !_applyPrepTargets
                ? buildCalorieBankingSchedule({
                    baseDailyKcal: Math.max(1200, Math.round(dayBaseGoalKcal * dayKcalMod)),
                    daysCount: days >= 7 ? 7 : 3,
                    eventDayOffset: calorieBankEventDay,
                    eventBoostPct: 0.25,
                    weightKg: weight,
                    proteinG: dayBaseGoalP,
                    fatG: dayBaseGoalF,
                  })
                : null;
            const _bankAdj = _bankSched ? _bankSched[offset % _bankSched.length] : null;
            if (_bankAdj && _bankAdj.deltaKcal !== 0) {
              _specialNotes.push(`🏦 ${_bankAdj.note}`);
            }
            const _rawDayKcal = Math.round(
              Math.max(1200, dayBaseGoalKcal * dayKcalMod + (_bankAdj ? _bankAdj.deltaKcal : 0)) +
                (_diaryActive ? diaryComp.delta.kcal * _dampK : 0),
            );
            const _rawDayP = Math.round(Math.max(80, dayBaseGoalP) + (_diaryActive ? diaryComp.delta.p : 0));
            const _rawDayF = Math.round(
              Math.max(30, (_bankAdj && _bankAdj.deltaKcal !== 0 ? _bankAdj.f : dayBaseGoalF * (isRefeedDay ? 0.5 : 1))) +
                (_diaryActive ? diaryComp.delta.f : 0),
            );
            const _rawDayC = Math.round(
              (_bankAdj && _bankAdj.deltaKcal !== 0
                ? _bankAdj.c
                : _waveC.carbsG) + (_diaryActive ? diaryComp.delta.c * _dampC : 0),
            );
            const _dayGoalRec =
              !_applyPrepTargets && !_manualRun
                ? reconcileDayTargets({
                    kcal: _rawDayKcal,
                    p: _rawDayP,
                    f: _rawDayF,
                    c: _rawDayC,
                    priority: isRefeedDay ? 'macros' : 'kcal',
                    dietStyle: planType,
                    minCarbG: planType === 'keto' ? 0 : undefined,
                  })
                : null;
            const input: MealPlanInput = {
              weightKg: weight,
              lbmKg,
              bodyFatPct: bfPct,
              sex,
              // D-22: nutrMult already folded into effective* above — do NOT multiply again.
              // D-22: nutrMult folded into effective* above. Адаптация по дневнику: компенсация
              // вчерашнего отклонения применяется только к «сегодня» (offset === dayIdx).
              goalKcal: _applyPrepTargets ? _peakTargets.kcal : (_dayGoalRec ? _dayGoalRec.kcal : _rawDayKcal),
              goalProteinG: _applyPrepTargets ? _peakTargets.proteinG : (_dayGoalRec ? _dayGoalRec.p : _rawDayP),
              goalFatG: _applyPrepTargets ? _peakTargets.fatG : (_dayGoalRec ? _dayGoalRec.f : _rawDayF),
              goalCarbsG: _applyPrepTargets ? _peakTargets.carbsG : (_dayGoalRec ? _dayGoalRec.c : _rawDayC),
              manualTargetsLocked: _manualRun,
              // QG52: справедливость приёмов в рецептурном контуре применяется ПОСЛЕ посадки
              // блюд (§8.51) — движку сообщаем, что день дальше пересоберётся из рецептов.
              recipeAssembly:
                _isProMode &&
                generationModeRef.current === 'recipes' &&
                !(proteinSourceMode === 'meat_fish' && strictFlesh),
              // ─── Синхронизация с пери-воркаутом (тумблер + кнопка «Взять из плана») ───
              // Тумблер ВКЛЮЧАЕТ потребление бюджета, но сам бюджет существует только после
              // синка (he_peri_sync пишет кнопка «Взять из плана тренировок»). Поэтому здесь НЕТ
              // фолбэка на план: без нажатой кнопки окна остаются прежними. Бюджет читается из
              // хранилища, а не из React-состояния: кнопка в карточке пишет he_peri_sync и сразу
              // зовёт generation, состояние ещё не перерисовано. Движок получает окна
              // до/после/интра и переносит разницу в основные приёмы так, что дневная сумма
              // углеводов не меняется (КБЖУ ≤3% держится).
              periBudget: (() => {
                if (!periSyncRef.current) return undefined;
                const _bw = Math.max(30, weight || 75);
                const _stored = readPeriSync();
                if (!_stored) return undefined;
                // P1-fix «неделя одним тоннажем»: синк из ПЛАНА привязан к дню недели.
                // В многодневной сборке (3/7 дней) окно считается по плановой сессии
                // ИМЕННО этого дня, а не по сегодняшней. Синк из сессии/ручной ввод —
                // один на весь план (другого источника нет).
                if (_stored.source === 'plan' && offset > 0 && plannedDayCount() === 7) {
                  const _pd = readPlannedSession({ dowIndex: (todayDowIndex() + offset) % 7 });
                  if (_pd && (_pd.tonnageKg > 0 || _pd.durationMin > 0)) {
                    return periBudgetForEngine(
                      resolvePeriBudget({
                        bodyWeight: _bw,
                        goal,
                        sportMode: _isProMode ? sportMode : 'strength',
                        gutTrainingWeeks: _isProMode ? gutTrainingWeeks : 0,
                        sweatRateLPerHr: _isProMode ? sweatRateLPerHr : undefined,
                        twoADay: _isProMode ? twoADay : false,
                        stored: {
                          ..._stored,
                          tonnageKg: _pd.tonnageKg,
                          durationMin: _pd.durationMin,
                          intensity: _pd.intensity,
                          dayLabel: _pd.dayLabel,
                        },
                      }),
                    );
                  }
                }
                return periBudgetForEngine(
                  resolvePeriBudget({
                    bodyWeight: _bw,
                    goal,
                    sportMode: _isProMode ? sportMode : 'strength',
                    gutTrainingWeeks: _isProMode ? gutTrainingWeeks : 0,
                    sweatRateLPerHr: _isProMode ? sweatRateLPerHr : undefined,
                    twoADay: _isProMode ? twoADay : false,
                    stored: _stored,
                  }),
                );
              })(),
              // Режим белка «мясо и рыба» (мягкий): обед/ужин предпочитают flesh-белок,
              // завтрак/перекусы остаются яйцами/творогом/сывороткой (MPS-типология).
              // Кнопка видна во всех режимах планировщика (карточка «Источник белка»),
              // поэтому режим не гейтится по Pro: иначе simple/minimal молча игнорировали выбор.
              proteinSourceMode,
              proteinAnchors,
              // P0-фикс: привязка к тренировке больше НЕ гейтится по plannerMode —
              // тумблер «Привязать к тренировкам» включён → пред-/пост-трен и тайминг
              // работают во ВСЕХ режимах (раньше в simple/minimal peri-окна молча
              // исчезали, хотя расписание продолжало двигать углеводы).
              mealsCount: _effMealsCount,
              isTrainingDay: linkToTraining ? isTrainDay(offset) : false,
              trainStartMin: linkToTraining && isTrainDay(offset) ? toMin(trainStart) : undefined,
              allowIntraWorkout: linkToTraining && intraWorkoutEnabled && trainIntensity !== 'low',
              trainDurationMin: linkToTraining
                ? (() => {
                    // P1-фикс: длительность сессии из окна «Начало/Конец» тренировки (раньше окно
                    // не влияло на генерацию — брался только minutesPerSession из профиля).
                    const _dur = toMin(trainEnd) - toMin(trainStart);
                    if (Number.isFinite(_dur) && _dur >= 20 && _dur <= 300) return Math.round(_dur);
                    return s?.training?.minutesPerSession || 60;
                  })()
                : undefined,
              trainIntensity: (trainIntensity as any) || 'medium',
              // FIX button-audit: carbAutoCycle — ЛЕГАСИ-механизм (режим 'auto'). Для
              // carb_cycle/butch цель дня уже пересчитана волной в buildOneDay, и движок
              // применял второй множитель: «+30 %/−30 %» превращались в ×1.456/×0.616.
              // FIX button-audit: привязка к тренировке = рацион вокруг сессии: углеводный
              // тайминг peri (пред/интра/пост) включается и вне легаси-режима 'auto'.
              carbAutoCycle: _isProMode ? (carbPeriodization as any) === 'auto' || !!linkToTraining : !!linkToTraining,
              // P1-фикс: менструальные avoidIds — мягкий сигнал (приоритет), а не
              // hard-exclusion. Раньше лютеиновая фаза удаляла из ДНЯ белый рис/картофель/
              // хлеб целиком — на bulk-высокоуглеводном дне это выкашивало нужные носители.
              excludedIds,
              allergenTags: selectedAllergenTags(allergens || [], dietPrefs || []),
              preferredIds: (() => {
                const s = new Set(
                  expandRecipePreferred(preferredFoods, [...getRecipes(), ...(userRecipes || [])], FOOD_DB),
                );
                if (_mp) _mp.priorityIds.forEach((id: string) => s.add(id));
                _microLedger.preferIds.forEach((id: string) => s.add(id));
                if (_isProMode && planType === 'mediterranean')
                  ['salmon', 'mackerel', 'olive_oil', 'tomato', 'cucumber', 'yogurt_greek', 'avocado'].forEach(
                    (id: string) => {
                      if (!excludedIds.has(id) && FOOD_DB.some((f) => f.id === id)) s.add(id);
                    },
                  );
                return s;
              })(),
              preferredByMeal: Object.fromEntries(
                Object.entries(preferredByMeal || {}).map(([k, v]) => [k, new Set((v as string[]) || [])]),
              ),
              // «Только любимые»: только реальные FOOD_DB-id из любимых (не recipe-маркеры),
              // уже прошедшие аллергены/исключения. Пусто → движок вернёт обычный день.
              favoritesOnly,
              favoriteIds: (() => {
                const fav = new Set<string>();
                const add = (id: string) => {
                  if (!id || id.startsWith('__')) return;
                  if (excludedIds.has(id)) return;
                  if (FOOD_DB.some((f) => f.id === id)) fav.add(id);
                };
                (preferredFoods || []).forEach(add);
                Object.values(preferredByMeal || {}).forEach((ids) => (ids || []).forEach(add));
                return fav;
              })(),
              favoriteRecipeNames: (() => {
                const rec = new Set<string>(favoriteRecipes);
                for (const id of preferredFoods || []) {
                  if (id.startsWith('__recipe__')) rec.add(id.replace(/^__recipe__/, ''));
                  else if (id.startsWith('__user_recipe__')) rec.add(id.replace(/^__user_recipe__/, ''));
                }
                return rec;
              })(),
              // Эпик-хвост (8г): specificity удалён из генерации (legacy no-op, UI нет) — движок использует default
              intolerances,
              tasteProfile: _isProMode && !Array.isArray(tasteProfile) ? tasteProfile : undefined,
              categoryPref: { preferred: [], excluded: excludedCategories },
              deprioritizedIds: (() => {
                const s = getDeprioritizedIds();
                if (_mp) _mp.avoidIds.forEach((id: string) => s.add(id));
                return s;
              })(),
              lockedIds,
              recentFoodIds,
              recentStapleFamilies: offset > 0 ? recentStapleFamilies : undefined,
              // P1-3: недельная ротация «одна крупа ≤2 дней недели» — из ledger weekFamilies.
              weekStapleFamilies: (() => {
                const _wf = varietyLedgerRef.current.weekFamilies;
                if (!_wf || _wf.length === 0) return undefined;
                const m: Record<string, number> = {};
                for (const day of _wf) for (const fam of day) m[fam] = (m[fam] || 0) + 1;
                return Object.keys(m).length > 0 ? m : undefined;
              })(),
              // P1-6: стиль HV (real — дефолт, поведение байт-в-байт).
              hvStyle: _isProMode ? hvStyle : 'real',
              specialMealOverride: _isProMode && _specialMealOverrides.length > 0 ? _specialMealOverrides : undefined,
              hardRecentIds: new Set(hardWindow.flat()),
              varietyStrictness: _isProMode ? varietyStrictness : 'soft',
              diaryCompensation:
                _isProMode && _diaryActive
                  ? {
                      kcalDelta: diaryComp.delta.kcal,
                      pDelta: diaryComp.delta.p,
                      fDelta: diaryComp.delta.f,
                      cDelta: diaryComp.delta.c,
                      note: diaryComp.note,
                      severity: diaryComp.severity,
                    }
                  : undefined,
              // FIX button-audit: в ручном КБЖУ карточка бюджета скрыта с подписью
              // «не применяется», но значение всё равно меняло пул (премиум/элит). Держим нейтраль.
              budget: kbjuMode === 'manual' ? 'medium' : _isMinimalMode ? 'low' : !_isProMode ? 'medium' : budget,
              isVegetarian:
                dietPrefs.includes('vegetarian') || dietPrefs.includes('vegan') || dietPrefs.includes('pescatarian'),
              allowFish: dietPrefs.includes('pescatarian'),
              strictFlesh: proteinSourceMode === 'meat_fish' && strictFlesh,
              fishOnly: dietPrefs.includes('pescatarian'),
              isCutting: goal === 'cutting' || goal === 'fat_loss',
              dayOffset: offset,
              cyclePhase: (_isProMode ? phase : 'maintenance') as any,
              randomSalt: planRandomSalt,
              variety: _isMinimalMode ? 'minimal' : !_isProMode ? 'medium' : variety,
              // P1-9: «Снять потолок» — 0 = явный «без потолка» в движке; без оверрайда
              // движок использует свой дефолт (байт-в-байт, как раньше). Ручной КБЖУ —
              // цели пользователя: потолок углеводов не применяем (0 = без потолка).
              carbCapGPerKg: carbCapOverride || _manualRun ? 0 : undefined,
              wakeTime,
              lunchTime,
              dinnerTime,
              bedTime,
              // Хвост-3: floor/MPS-модификаторы стиля питания теперь из ЕДИНОГО источника
              // (planTypeFloorMods в planner-day-targets) — движок сам выводит их из planType.
              // Декоративный planTypeMod (PLAN_TYPES pMult/fMult/cMult) удалён.
              planType: _isProMode ? planType : 'classic',
              eveningLowCarb: _isProMode ? eveningLowCarb : false,
              nightCarbsG: _isProMode ? nightCarbs : 0,
              addMilkToBreakfast: _isProMode ? addMilkToBreakfast : false,
              breakfastStyle: _isProMode ? breakfastStyle : ('auto' as any),
              breakfastTemplate: _isProMode ? breakfastTemplate : ('auto' as any),
              labValues: _isProMode && Object.keys(labValuesForPlan).length > 0 ? labValuesForPlan : undefined,
              calciumTargetOverride: _caInfo ? _caInfo.target : undefined,
              // PRO-3 Э6: Na-цель — во ВСЕ фазы препа (не только пик), единый источник (PREP_SODIUM_BASE_MG).
              sodiumTargetOverride: _peakTargets ? _peakTargets.sodiumMg : undefined,
              potassiumTargetOverride: _peakTargets ? _peakTargets.potassiumMg : undefined,
              menstrualPhaseNote: _mp ? _mp.note : undefined,
              carbGiPref: _mp ? _mp.carbGiPref : undefined,
              quality: _isProMode ? 'full' : 'basic',
              // Этап 4 (БАГ-15/16): инъекции в V2-движок для привязки приёмов к уколам.
              injections: (_isProMode ? injections : []).map((i) => ({
                type: i.type,
                name: i.name,
                time: i.time,
                dose: i.dose,
                esterType: i.esterType,
                trainLinked: i.trainLinked,
                trainTiming: i.trainTiming,
              })),
              // Этап 5: настоящий рефид-день — движок выбирает быстрые/низкоклетчаточные углеводы.
              refeedDay: isRefeedDay,
              // Этап 7: лимит клетчатки из prep/пик-недели ББ (fiberMaxG) — на пик-дне лёгкие овощи.
              fiberCapG: _peakTargets?.fiberMaxG,
              // Э2-PRO-3: низкоклетчаточный состав — ТОЛЬКО пик-день (phase != null);
              // подготовка/тапер держат обычный состав даже при капе <35 (женские препы).
              lowFiberComposition: _peakTargets ? _peakTargets.phase != null : undefined,
              // D-28: «загрузка под утреннюю тренировку» + «еда на работе» (portable) в pro-движок.
              morningTrainLoad,
              portableMode: workFood === 'portable',
              // Работа: окно смены для сдвига обеда/ужина (раньше только классика)
              workStartMin: _isMinimalMode
                ? 9 * 60
                : (() => {
                    try {
                      const [h, m] = (workStartTime || '09:00').split(':').map(Number);
                      return h * 60 + m;
                    } catch {
                      return 9 * 60;
                    }
                  })(),
              workEndMin: _isMinimalMode
                ? 18 * 60
                : (() => {
                    try {
                      const [h, m] = (workEndTime || '18:00').split(':').map(Number);
                      return h * 60 + m;
                    } catch {
                      return 18 * 60;
                    }
                  })(),
              isWorkDay: _isMinimalMode
                ? workFood === 'portable'
                : (() => {
                    try {
                      if (!workScheduleEnabled) return workFood === 'portable';
                      return isWorkDayForIndex(offset, {
                        enabled: true,
                        scheduleType: workScheduleType,
                        workDays,
                      });
                    } catch {
                      return false;
                    }
                  })(),
            };
            // #1 RED-S / Energy Availability: критично для женщин-спортсменок (EA < 30 ккал/кг FFM).
            // FIX B16 (аудит 2026-10): при ОТСУТСТВИИ % жира в EA уходила выдуманная LBM
            // (15%/22% заглушка) — EA завышалась и статус мог быть ложно-«optimal».
            // Теперь: флаг «оценка», FFM считается по весу (нижняя граница EA) + явная пометка.
            const _bfEstimated = !(bodyFatPct > 3);
            const _ea = computeEnergyAvailability(
              input.goalKcal,
              weight,
              _bfEstimated ? 0 : lbmKg,
              !!input.isTrainingDay,
              input.trainDurationMin || 60,
              (trainIntensity as any) || 'medium',
              sex,
              _bfEstimated,
            );
            // Эпик-хвост: hungerLevel удалён из генерации полностью (множитель белка,
            // prefer-овощи и hungerNote были шумовым сигналом).
            const _redSNote: string | undefined = _ea.note || undefined;
            const rawV2 = await buildDayPlanAsync(input);
            // D-28 П3: заметки спец-приёмов по дате (рефид/читмил/фастинг) — в proNotes плана.
            if (_isProMode && _specialNotes.length > 0 && rawV2 && Array.isArray(rawV2.notes)) {
              rawV2.notes = [...rawV2.notes, ..._specialNotes];
            }
            const v2: any = {
              ...rawV2,
              meals: Array.isArray(rawV2?.meals) ? rawV2.meals : [],
              totals: rawV2?.totals || { kcal: 0, p: 0, f: 0, c: 0, fiber: 0 },
              diversity: rawV2?.diversity || { uniqueFoods: 0, categories: {} },
              mpsSummary: rawV2?.mpsSummary || { feedings: 0 },
              microSummary: rawV2?.microSummary || { coverage: [] },
            };
            // Эпик 4: микро/DIAAS-контур — дефициты/слабые звенья дня становятся prefer-сигналом
            // для СЛЕДУЮЩЕГО дня серии (мягкий буст, не хард-фильтр). Заметка вчерашнего контура
            // попадает в proNotes сегодняшнего дня (offset > 0).
            try {
              const _def = microDeficitToPreferIds(
                v2.microSummary?.coverage,
                dietPrefs.includes('vegetarian'),
                excludedIds,
              );
              const _diaasMeals = v2.meals.map((m: any) => ({
                label: m?.label || '',
                diaas: (() => {
                  try {
                    return calcMealDIAAS(
                      (Array.isArray(m?.items) ? m.items : []).map((it: any) => ({
                        foodId: it.id,
                        weightGrams: it.amount || 0,
                      })),
                    ).diaas;
                  } catch {
                    return null;
                  }
                })(),
              }));
              const _weak = diaasWeakLinkToPreferIds(_diaasMeals, excludedIds);
              _microLedger.preferIds = new Set<string>([..._def.preferIds, ..._weak.preferIds]);
              _microLedger.notes = [_def.note, _weak.note].filter((n): n is string => Boolean(n));
            } catch {
              /* контур не должен ломать генерацию */
            }
            if (offset > 0 && _microLedger.notes.length > 0 && Array.isArray(v2.notes)) {
              v2.notes = [...v2.notes, ..._microLedger.notes];
            }
            // #8 Health-score дня: composite 0-100 (микро/fiber/MPS/EA/диверс − конфликты).
            const _fiberT = sex === 'female' ? 25 : 35;
            const _cov = (v2.microSummary?.coverage || []).filter((c: any) => !['Na', 'VitA'].includes(c.nutrient));
            const _microAvg =
              _cov.length > 0
                ? Math.min(
                    100,
                    Math.round(_cov.reduce((s: number, c: any) => s + Math.min(100, c.pct), 0) / _cov.length),
                  )
                : 70;
            const _fiberScore = Math.min(100, Math.round(((v2.totals.fiber || 0) / _fiberT) * 100));
            const _mpsScore = Math.min(100, Math.round(((v2.mpsSummary.feedings || 0) / 4) * 100));
            const _eaScore = _ea.status === 'risk' ? 40 : _ea.status === 'reduced' ? 75 : 100;
            const _divScore = Math.min(100, Math.round(((v2.diversity.uniqueFoods || 0) / 8) * 100));
            const _conflicts = v2.meals.reduce(
              (s: number, m: any) => s + (m.rationale || []).filter((r: string) => r.startsWith('⚠')).length,
              0,
            );
            const _healthScore = Math.max(
              0,
              Math.min(
                100,
                Math.round(_microAvg * 0.3 + _fiberScore * 0.15 + _mpsScore * 0.2 + _eaScore * 0.2 + _divScore * 0.15) -
                  _conflicts * 5,
              ),
            );
            const _healthStatus: 'green' | 'yellow' | 'red' =
              _healthScore >= 75 ? 'green' : _healthScore >= 55 ? 'yellow' : 'red';
            // Эпик 9в: тренд качества — запись скора дня (0-10) в историю (все режимы).
            try {
              addDayScore(_prepDate, _healthScore / 10);
            } catch {}
            // Преобразуем DayPlanV2 → совместимый формат старого dayPlan.
            // P1b: сохраняем role и _cocktail пунктов (иначе теги коктейлей-добивок,
            // назначенные движком, не доходят до выдачи — бейджи не рисуются).
            const meals = v2.meals.map((m: any) => ({
              label: m?.label || 'Приём пищи',
              time: m?.time || '',
              items: (Array.isArray(m?.items) ? m.items : []).map((it: any) => ({
                name: it.name,
                id: it.id,
                amount: it.amount,
                kcal: it.kcal,
                p: it.p,
                f: it.f,
                c: it.c,
                fiber: it.fiber,
                leucine_mg: it.leucine_mg,
                // Натрий позиции (мг) — чтобы карточка соли в приёме не пересчитывала
                // из FOOD_DB после ручных правок порций (fallback в UI остаётся).
                // §8.143 п. 10: считаем из ТЕКУЩЕГО amount (FOOD_DB — плотность), кэш `na` — фолбэк
                // для составных блюд. Раньше писался голый кэш и при отсутствии поля — ничего.
                na: itemSodiumMg(it),
                role: it.role,
                ...((it as any)._cocktail ? { _cocktail: (it as any)._cocktail } : {}),
              })),
              totals: {
                kcal: m?.totals?.kcal || 0,
                p: m?.totals?.p || 0,
                f: m?.totals?.f || 0,
                c: m?.totals?.c || 0,
                fiber: m?.totals?.fiber || 0,
                // §8.143 п. 10: снимок больше не пишет ноль молча — натрий приёма
                // считается по позициям (mealSodiumMg), totals от движка — только фолбэк.
                na: mealSodiumMg({ items: m?.items, totalsNa: m?.totals?.na }),
              },
              type: m?.type,
              conflictWarnings: undefined,
              synergyNotes: undefined,
              rationale: m.rationale,
              mpsCheck: plannerModeRef.current === 'pro' ? m.mpsCheck : undefined,
              target: m.target,
            }));
            // 🍳 Режим генерации: 'recipes' → основные приёмы (Завтрак/Обед/Ужин) собираются
            // из готовых рецептов, перекусы остаются продуктами. 'products' → классика.
            const _genRecipes =
              _isProMode &&
              generationModeRef.current === 'recipes' &&
              !(proteinSourceMode === 'meat_fish' && strictFlesh);
            // 🍲 Рецепты-подсказки: к каждому приёму подбираем 1-3 подходящих рецепта
            // (Эпик 8: тумблер useRecipesInPlan удалён — подсказки работают всегда;
            // в режиме «по рецептам» основные приёмы пересобираются assembleRecipeDay).
            const _cookProf: CookProfile | undefined = cookProfileFromSettings({
              cookingSkill,
              cookingFrequency,
              cookTimeMin,
              batchCooking,
            });
            const _allRecipes = [...getRecipes(), ...(userRecipes || [])];
            // FIX button-audit: «Готовка впрок» был мёртвым тумблером — теперь расширяет
            // бюджет времени на блюдо (готовим партиями), а не только красит кнопку.
            const _recipeBudgetRaw = _cookProf
              ? prepTimeBudgetPerMeal(_cookProf, _effMealsCount) * (batchCooking ? 2 : 1)
              : 60;
            // §7.2-Р (а): карб-лоад блюда — только в экстрим-полосе дня (чипы-подсказки включительно).
            const _filteredRecipes = filterRecipePoolForBand(
              _cookProf ? filterByCookSkill(_allRecipes, _cookProf.skill) : _allRecipes,
              input.goalCarbsG,
              input.goalProteinG,
              weight,
            );
            if (_filteredRecipes.length > 0) {
              meals.forEach((m: any) => {
                // В режиме «по рецептам» основные приёмы получают recipeOptions ниже — чипы-подсказки им не нужны
                if (_genRecipes && isMainMealLabel(m.label)) return;
                const mealTypeMap: Record<
                  string,
                  'breakfast' | 'lunch' | 'snack' | 'dinner' | 'preworkout' | 'postworkout' | 'presleep' | 'snack2'
                > = {
                  Завтрак: 'breakfast',
                  Обед: 'lunch',
                  Ужин: 'dinner',
                  Перекус: 'snack',
                  'Второй завтрак': 'snack',
                  Полдник: 'snack',
                  Предтрен: 'preworkout',
                  'Пост-трен': 'postworkout',
                  'Перед сном': 'presleep',
                };
                const mt = mealTypeMap[m.label] || 'lunch';
                const tgt = m.target || { p: m.totals.p, c: m.totals.c, f: m.totals.f };
                const _currentItemIds = new Set((Array.isArray(m.items) ? m.items : []).map((it: any) => it.id));
                const suggestions = pickRecipesForMeal(
                  _filteredRecipes,
                  {
                    mealType: mt,
                    targetKcal:
                      m.totals.kcal || Math.round((tgt.p || 0) * 4 + (tgt.c || 0) * 4 + (tgt.f || 0) * 9) || 300,
                    targetProteinG: tgt.p || 30,
                    targetCarbsG: tgt.c || 40,
                    targetFatG: tgt.f || 15,
                    excludedIds: new Set<string>([...(excludedIds as Set<string>)]),
                    cookProfile: _cookProf,
                    isVegetarian:
                      dietPrefs.includes('vegetarian') ||
                      dietPrefs.includes('vegan') ||
                      dietPrefs.includes('pescatarian'),
                    maxPrepTimeMin: _recipeBudgetRaw,
                    proteinSourceMode,
                    proteinAnchors,
                  },
                  3,
                );
                if (suggestions.length > 0) {
                  m.recipeSuggestions = suggestions.map((r) => ({
                    name: r.name,
                    kcal: r.kcal,
                    protein: r.protein,
                    fat: r.fat,
                    carbs: r.carbs,
                    prepTimeMin: r.prepTimeMin,
                    usefulness: r.usefulness,
                    description: r.description,
                    ingredients: r.ingredients,
                    instructions: r.instructions,
                    tags: r.tags,
                  }));
                }
              });
            }
            // Вердикт рецептурного контура (считается по ЕГО финальной тарелке). Продуктовый
            // вердикт движка после посадки рецептов устаревает — см. фильтр нот ниже.
            let _asmVerdict: { deviationPct: number; withinTolerance: boolean } | null = null;
            // Эпик-хвост (4в): внутридневной DIAAS-ремонт — растительный белок в приёме
            // частично заменяется полным (комплиментарность), до оверрайдов целей.
            // _diaasMoved: ремонт ДО рецептурной посадки (FIX button-audit).
            const _diaasNotes: Array<{ mi: number; note: string }> = [];
            try {
              const _diaasRepair = repairDiaasWeakLinks(meals as any, excludedIds);
              if (_diaasRepair.notes.length > 0) {
                // FIX button-audit: DIAAS-ремонт изменил состав приёма — provenance рецепта
                // больше не описывает тарелку (печать показывала ингредиенты исходного блюда).
                const _beforeItems = (meals as any[]).map((m: any) =>
                  (m.items || []).map((i: any) => i.id + ':' + i.amount),
                );
                meals.splice(0, meals.length, ...(_diaasRepair.meals as any[]));
                const _changedIdx: number[] = [];
                (_diaasRepair.meals as any[]).forEach((m: any, mi: number) => {
                  const before = _beforeItems[mi];
                  const after = (m.items || []).map((i: any) => i.id + ':' + i.amount);
                  if (before && JSON.stringify(before) !== JSON.stringify(after)) {
                    _changedIdx.push(mi);
                    delete m.recipeApplied;
                    delete m.recipeAppliedData;
                    delete m.recipeApplied2;
                    delete m.recipeAppliedData2;
                  }
                });
                // Note привязан к приёму: если рецептурная посадка заменит тарелку,
                // описывать «замену тофу» на ней будет уже неправдой (см. фильтр после сборки).
                (_diaasRepair.notes as string[]).forEach((note: string, i: number) => {
                  const mi = _changedIdx[i];
                  if (mi !== undefined) _diaasNotes.push({ mi, note });
                });
              }
            } catch {}
            if (_genRecipes && _filteredRecipes.length > 0) {
              // A1: сборка рецептурного дня — чистая функция planner-recipe-mode
              const _asm = assembleRecipeDay({
                meals: meals as any,
                pool: _filteredRecipes,
                targets: { kcal: input.goalKcal, p: input.goalProteinG, f: input.goalFatG, c: input.goalCarbsG },
                fiberCapG: input.fiberCapG,
                excludedIds,
                allergenTags: selectedAllergenTags(allergens || [], dietPrefs || []),
                intolerances,
                // P1-04: исключённые рецепты (маркеры __recipe__/__user_recipe__ в he_excluded_foods).
                excludedRecipeNames: (() => {
                  const _s = new Set<string>();
                  for (const id of excludedFoods || []) {
                    if (id.startsWith('__recipe__')) _s.add(id.replace(/^__recipe__/, ''));
                    else if (id.startsWith('__user_recipe__')) _s.add(id.replace(/^__user_recipe__/, ''));
                  }
                  return _s.size > 0 ? _s : undefined;
                })(),
                cookProfile: _cookProf ?? undefined,
                maxPrepTimeMin: _recipeBudgetRaw,
                isVegetarian:
                  dietPrefs.includes('vegetarian') || dietPrefs.includes('vegan') || dietPrefs.includes('pescatarian'),
                allowFish: dietPrefs.includes('pescatarian'),
                categoryPref: { preferred: [], excluded: excludedCategories || [] },
                // ⭐ Избранное + «предпочтительные» рецепты из карточки предпочтений:
                // раньше маркеры __recipe__/__user_recipe__ в preferredFoods игнорировались,
                // и выбранные пользователем рецепты не получали бонус скоринга.
                preferredRecipeNames: (() => {
                  const _pref = new Set<string>(favoriteRecipes);
                  for (const id of preferredFoods || []) {
                    if (id.startsWith('__recipe__')) _pref.add(id.replace(/^__recipe__/, ''));
                    else if (id.startsWith('__user_recipe__')) _pref.add(id.replace(/^__user_recipe__/, ''));
                  }
                  return _pref.size > 0 ? _pref : undefined;
                })(),
                usedNamesAcrossDays: _usedRecipeNames,
                goal:
                  goal === 'cutting' || goal === 'fat_loss' ? 'cut' : goal === 'maintenance' ? 'maintenance' : 'mass',
                athleteWeightKg: weight,
                proteinSourceMode,
                proteinAnchors,
                favoritesOnly,
                favoriteRecipeNames: (() => {
                  const _pref = new Set<string>(favoriteRecipes);
                  for (const id of preferredFoods || []) {
                    if (id.startsWith('__recipe__')) _pref.add(id.replace(/^__recipe__/, ''));
                    else if (id.startsWith('__user_recipe__')) _pref.add(id.replace(/^__user_recipe__/, ''));
                  }
                  return _pref.size > 0 ? _pref : undefined;
                })(),
                // C2/C5 (Эпик C): peri-рецепты только в трен-день; субротация доборов по seed дня.
                trainDay: isTrainDay(offset),
                seed: planRandomSalt + offset,
                // P1-5/P1-6: строгость разнообразия и стиль HV в рецепт-путь.
                varietyStrictness,
                hvStyle,
                // P1-7: недельная субротация топапов (по ledger-неделе, не по сиду).
                weekIndex: Math.floor(offset / 7),
                // v3 portable: гейт добивок рецептурного пути в рабочее окно.
                portableMode: input.portableMode,
                isWorkDay: input.isWorkDay,
                workStartMin: input.workStartMin,
                workEndMin: input.workEndMin,
                // §8.135: рецептурный контур судит день каноном ПУТИ, а не общим 3 %. Движок
                // отдаёт его в поле `canonPct` дня (ручной день — 2 %); fallback — предикат входа.
                canonPct: (v2 as any)?.canonPct ?? plannerCanonPct(input as any),
                // FIX button-audit (E): спецприём с заменой приёма не должен затираться рецептом —
                // иначе выбранные пользователем макросы приёма исчезали после посадки блюд.
                // Метки дополнены фактическими подписями собранных приёмов: движок отдаёт
                // «Перекус 2» для слота snack2 и «🌙 Pre-sleep» для ночи (сравнение — по includes).
                specialMealTargetLabels:
                  _specialMealOverrides.length > 0
                    ? new Set(
                        _specialMealOverrides.flatMap((o) =>
                          o.targetLabel === 'Перед сном' ? [o.targetLabel, 'Pre-sleep'] : [o.targetLabel],
                        ),
                      )
                    : undefined,
              });
              meals.splice(0, meals.length, ...(_asm.meals as any[]));
              // FIX (аудит PLN-28): «по рецептам» включён, но ни одного блюда не
              // посажено — день фактически продуктовый. Не молчим об этом.
              if (
                _genRecipes &&
                !meals.some(
                  (m: any) => m?.recipeApplied || m?.recipeAppliedData || m?.recipeApplied2 || m?.recipeAppliedData2,
                )
              ) {
                _recipeFallback = true;
              }
              // Честность вердикта: ноты продуктового контура («⚠ «Не сошлось» 3.7%»,
              // «✓ Точность рациона … (Б 1%)», «✓ Корректор 19.1% → 18.2%», «LBM-коридор…»)
              // посчитаны ДО посадки блюд. После рецептов день живёт по своим числам
              // (замер: 141/112 г белка при ноте «Б 1%»), поэтому устаревшие вердикты
              // убираем — их место занимает вердикт рецептурного контура ниже.
              const _STALE_VERDICT =
                /(«Не сошлось»|Точность рациона:|Корректор дневных целей:|LBM-коридор мешал сходимости)/;
              if (Array.isArray(v2.notes))
                v2.notes = v2.notes.filter((n: any) => typeof n !== 'string' || !_STALE_VERDICT.test(n));
              _asmVerdict = { deviationPct: _asm.deviationPct, withinTolerance: _asm.withinTolerance };
              if (_asm.notes.length > 0) v2.notes = [...(Array.isArray(v2.notes) ? v2.notes : []), ..._asm.notes];
            }
            // Note DIAAS-ремонта описывает тарелку до рецепта: если приём занял рецепт,
            // состав другой — такую ноту не показываем (иначе карточка врёт о замене).
            if (_diaasNotes.length > 0) {
              const _kept = _diaasNotes.filter(({ mi }) => !(meals as any[])[mi]?.recipeApplied);
              if (_kept.length > 0) {
                v2.notes = [...(Array.isArray(v2.notes) ? v2.notes : []), ..._kept.map((x) => x.note)];
              }
            }
            // Эпик 6: ручные цели на приём (🎯) — пост-проход масштабирования к Б/Ж/У слота.
            // Инвариант: день не выходит за ±5% от цели (applyMealTargetOverrides с dayTargets).
            try {
              const _ovRaw = JSON.parse(localStorage.getItem('he_meal_target_overrides') || '[]');
              if (Array.isArray(_ovRaw) && _ovRaw.length > 0) {
                const _ov = _ovRaw.filter((o: any) => o && typeof o.label === 'string');
                const _applied = applyMealTargetOverrides(meals as any, _ov as any, {
                  kcal: input.goalKcal,
                  p: input.goalProteinG,
                  f: input.goalFatG,
                  c: input.goalCarbsG,
                });
                meals.splice(0, meals.length, ...(_applied.meals as any[]));
                if (_applied.notes.length > 0)
                  v2.notes = [...(Array.isArray(v2.notes) ? v2.notes : []), ..._applied.notes];
              }
            } catch {}
            // FIX button-audit: оверрайды целей приёма меняют тарелку ПОСЛЕ вердикта
            // рецептурного контура — пересчитываем отклонение по факту и заменяем ноту.
            // (DIAAS-ремонт теперь идёт ДО рецептов, поэтому в этот пересчёт не входит.)
            try {
              const _vt = sumDayTotals(meals as any);
              const _vg = {
                kcal: Math.max(1, Number(input.goalKcal) || 0),
                p: Math.max(1, Number(input.goalProteinG) || 0),
                f: Math.max(1, Number(input.goalFatG) || 0),
                c: Math.max(1, Number(input.goalCarbsG) || 0),
              };
              const _vdev =
                Math.max(
                  Math.abs((_vt.kcal || 0) - _vg.kcal) / _vg.kcal,
                  Math.abs((_vt.p || 0) - _vg.p) / _vg.p,
                  Math.abs((_vt.f || 0) - _vg.f) / _vg.f,
                  Math.abs((_vt.c || 0) - _vg.c) / _vg.c,
                ) * 100;
              const _vcanon = plannerCanonPct(input as any);
              const _vwithin = _vdev <= _vcanon;
              _asmVerdict = { deviationPct: _vdev, withinTolerance: _vwithin };
              const _VERDICT_RE = /(✓ День сведён к цели|⚠ Режим «по рецептам»: дневное отклонение)/;
              v2.notes = (Array.isArray(v2.notes) ? v2.notes : []).filter(
                (n: any) => typeof n !== 'string' || !_VERDICT_RE.test(n),
              );
              v2.notes.push(
                _vwithin
                  ? '✓ День сведён к цели после правок: ' + _vdev.toFixed(1) + ' % (канон ' + _vcanon + ' %)'
                  : '⚠ День после правок вне канона: ' +
                      _vdev.toFixed(1) +
                      ' % (>' +
                      _vcanon +
                      ' %) — тарелка изменена вручную.',
              );
            } catch {}
            // Итоги дня — ВСЕГДА из фактических приёмов, а не только в рецептурном контуре:
            // DIAAS-ремонт и ручные цели приёма меняют тарелку ПОСЛЕ движка. Иначе «ИТОГО ЗА ДЕНЬ»
            // и карточка разбора показывали бы числа, которых нет в списке блюд.
            const _finalDayTotals = sumDayTotals(meals as any);
            const _hasFinalTotals = (_finalDayTotals.kcal || 0) > 0;
            const dayKcalForPct = Math.max(1, _hasFinalTotals ? _finalDayTotals.kcal || 0 : v2.totals.kcal);
            const mealTimesPro = meals.map((m: { time: string; label: string; totals: { kcal: number } }) => ({
              time: m.time,
              label: m.label,
              pct: Math.round((m.totals.kcal / dayKcalForPct) * 100),
            }));
            // FIX allergens-restrictions: пост-генерационная проверка аллергенов в pro-пути
            // (раньше была только в legacy; с резолвером в excludedIds срабатывает редко —
            // только если пользователь вручную заменил продукт на аллергенный).
            const _allergenWarnings: { food: string; allergens: string[] }[] = [];
            if ((allergens || []).length > 0) {
              meals.forEach((m: any) =>
                (Array.isArray(m.items) ? m.items : []).forEach((it: any) => {
                  const food = findFoodById(it.id);
                  if (!food || excludedIds.has(food.id)) return;
                  const matched = allergens.filter((a) => matchesSelectedAllergen(food, a, FOOD_DB));
                  if (matched.length > 0)
                    _allergenWarnings.push({
                      food: it.name,
                      allergens: matched.map((a) => ALLERGEN_LIST.find((al) => al.id === a)?.label || a),
                    });
                }),
              );
            }
            // Smart 7-day variety: collect this day's foods so subsequent days see them (soft + hard window).
            // При batchCooking ("готовлю на 2 дня") на каждом втором дне (offset % 2 === 1) не накладываем
            // свежий анти-повторный штраф, чтобы пара соседних дней естественно делила заготовки.
            const _dayFoodIds = collectDayFoods({ meals });
            const _skipBatchPenalty = !!(batchCooking && days >= 3 && offset % 2 === 1);
            if (!_skipBatchPenalty) {
              _dayFoodIds.forEach((id: string) => recentFoodIds.add(id));
              hardWindow.push(_dayFoodIds);
              if (hardWindow.length > 2) hardWindow.shift();
            }
            varietyLedgerRef.current.recent = hardWindow.slice();
            // P1-3: семейства дня → недельный ledger («одна крупа ≤2 дней недели»,
            // гейт weekStapleFamilies в движке). P1-1/P1-4: весь леджер персистится
            // (СОХРАНЕНИЕ всегда — recents/fresh-гейт живут между регенерациями).
            // FIX «свалка» (жалоба Sep 09): пуш weekFamilies — только в многодневном
            // прогоне и 1 раз на offset (в week-пути день 0 строился дважды — d1 +
            // week-цикл — и его семейства сразу давали ≥2 → бан гарниров с 1-го дня);
            // одиночная генерация дня НЕ пушит (иначе 2-я регенерация дня банила
            // собственные гарниры → движок тянул остатки пула).
            try {
              const _dayFams = Array.from(
                new Set(_dayFoodIds.map((id: string) => stapleFamilyOf(id)).filter(Boolean) as string[]),
              );
              if (days >= 3 && !_pushedFamOffsets.has(offset)) {
                _pushedFamOffsets.add(offset);
                varietyLedgerRef.current.weekFamilies = [...varietyLedgerRef.current.weekFamilies, _dayFams].slice(
                  -LEDGER_WEEK_FAMILIES_CAP,
                );
              }
              saveVarietyLedger({
                foods: Array.from(varietyLedgerRef.current.foods),
                recipes: Array.from(varietyLedgerRef.current.recipes),
                recent: varietyLedgerRef.current.recent,
                weekFamilies: varietyLedgerRef.current.weekFamilies,
              });
            } catch {}
            const _dayNotes = [
              ...(v2.notes || []),
              ...((customNotes || '').trim() ? [`📝 Заметка: ${customNotes.trim()}`] : []),
            ];
            const _intraMeal = meals.find((m: any) => m?.type === 'intra');
            return {
              meals,
              // §8.143 п. 10.7 (ревью-2): тоталы дня обязаны нести `na` — иначе у только что
              // сгенерированного плана натрия нет ни на уровне дня, ни в 3/7-дневных агрегатах,
              // хотя каждый приём его знает; после первой же правки дня (`writeMealsToPlanDay`)
              // недельный итог становился «частичной суммой известных дней». Гейт тот же:
              // поле есть, только если сумма известна (> 0).
              totals: _hasFinalTotals
                ? {
                    kcal: _finalDayTotals.kcal,
                    p: _finalDayTotals.p,
                    f: _finalDayTotals.f,
                    c: _finalDayTotals.c,
                    fiber: _finalDayTotals.fiber || 0,
                    ...(typeof _finalDayTotals.na === 'number' && _finalDayTotals.na > 0
                      ? { na: _finalDayTotals.na }
                      : {}),
                  }
                : {
                    kcal: v2.totals.kcal,
                    p: v2.totals.p,
                    f: v2.totals.f,
                    c: v2.totals.c,
                    fiber: v2.totals.fiber,
                    ...(typeof (v2.totals as any).na === 'number' && (v2.totals as any).na > 0
                      ? { na: (v2.totals as any).na }
                      : {}),
                  },
              // Дневные цели (включая fiberCapG) + журнал проходов для UI-телеметрии, корректора и A/B.
              dayTargets: {
                kcal: Math.round(input.goalKcal),
                p: Math.round(input.goalProteinG),
                f: Math.round(input.goalFatG),
                c: Math.round(input.goalCarbsG),
                ...(typeof input.fiberCapG === 'number' ? { fiberCapG: input.fiberCapG } : {}),
              },
              passJournal: Array.isArray((v2 as any).passJournal) ? (v2 as any).passJournal : [],
              // Вердикт рецептурного контура — по его финальной тарелке (продуктовый удалён выше).
              ...(_asmVerdict
                ? { deviationPct: _asmVerdict.deviationPct, withinTolerance: _asmVerdict.withinTolerance }
                : {}),
              // §8.135: канон дня едет вместе с днём — по нему карточка «почему день не сошёлся»
              // и любые другие потребители судят точность ручного дня по 2 %, а не по 3 %.
              canonPct: (v2 as any)?.canonPct ?? plannerCanonPct(input as any),
              isTrainingDay: v2.isTrainingDay,
              allergenWarnings: _allergenWarnings,
              supplementTimeline: buildSupplementTimeline(mealTimesPro, v2.isTrainingDay),
              waterTimeline: (() => {
                // FIX button-audit: объём = цель. Таймлайн раскладывает РОВНО тот объём,
                // который считает buildWaterTarget (35 мл/кг + пот), а утро/вечер привязаны
                // к времени подъёма/сна (раньше 07:30/21:00 были хардкодом).
                const wl = buildWaterTimeline({
                  weightKg: weight,
                  meals: mealTimesPro,
                  isTrainingDay: !!v2.isTrainingDay,
                  trainStart,
                  trainDurationMin: toMin(trainEnd) - toMin(trainStart) || undefined,
                  intensity: (trainIntensity as any) || 'medium',
                  wakeTime,
                  bedTime,
                  // Та же надбавка, что в waterCalc (фарма/клетчатка) — числа совпадают.
                  extraMl: Math.round(((waterCalc?.fiberFactor || 0) + (waterCalc?.pharmaBonus || 0)) * 1000),
                });
                if (_peakTargets?.phase) {
                  const total = wl.reduce((s: number, w: any) => s + (w.ml || 0), 0);
                  const mult = total > 0 ? _peakTargets.waterMl / total : 1;
                  return wl.map((w: any) => ({ ...w, ml: Math.max(50, Math.round((w.ml || 0) * mult)) }));
                }
                return wl;
              })(),
              nutritionLogic:
                (v2.notes || []).length > 0
                  ? [{ label: 'Параметры подбора', rules: (v2.notes || []).slice(0, 6) }]
                  : [],
              dietDiversity: {
                uniqueFoods: v2.diversity.uniqueFoods,
                totalPortions: 0,
                categories: v2.diversity.categories,
                score: Math.min(10, v2.diversity.uniqueFoods),
                note: `${v2.diversity.uniqueFoods} уникальных продуктов`,
              },
              timingScores: Array.isArray((v2 as any).timingScores) ? (v2 as any).timingScores : [],
              intraWorkout: _intraMeal
                ? {
                    time: _intraMeal.time,
                    kcal: Math.round(_intraMeal.totals?.kcal || 0),
                    carbsG: Math.round(_intraMeal.totals?.c || 0),
                    proteinG: Math.round(_intraMeal.totals?.p || 0),
                    items: _intraMeal.items,
                  }
                : null,
              mpsSummary: v2.mpsSummary,
              // Применённые пери-окна (был синк → движок их и поставил): карточка
              // «Пери-воркаут» показывает РОВНО эти числа, а не свой пересчёт.
              peri: (v2 as any).peri,
              // P1-фикс: заметки пользователя («Заметки по питанию») больше не write-only —
              // доезжают до плана, разбора дня (notes) и печати/экспорта (proNotes).
              notes: _dayNotes,
              proNotes: _dayNotes,
              microSummary: v2.microSummary,
              diaryCompensation: _diaryActive ? diaryComp : undefined,
              isRefeedDay,
              refeedNote: isRefeedDay
                ? '🔄 Refeed-день: углеводы ×2.2 (восстановление гликогена/лептина), жиры снижены, белок удержан. Психологическая разгрузка на сушке.'
                : undefined,
              // Эпик 1: волна 2+1 — заметка недели из единой функции периодизации.
              periodizationWeekNote: _perio.weekNote,
              heavyDayNote: _isHeavyDay
                ? '🏋️ День тяжёлых ног/объёма: углеводы +25%, ккал +5% (гликоген к сессии).'
                : undefined,
              menstrualPhaseNote: _mp ? _mp.note : undefined,
              cycleCalendarNote: _cycleCalendarNote,
              boneNotes: _boneNotes.length > 0 ? _boneNotes : undefined,
              sleepNote: _sleepNote,
              dietBreakNote: _dietBreakNote,
              categoryNote: _categoryNote,
              peakWeekNote: _peakNote,
              lifeStageNote: _lifeStageNote,
              redSNote: _redSNote,
              energyAvailability: _ea,
              healthScore: _isProMode
                ? {
                    score: _healthScore,
                    status: _healthStatus,
                    micro: _microAvg,
                    fiber: _fiberScore,
                    mps: _mpsScore,
                    ea: _eaScore,
                    diversity: _divScore,
                    conflicts: _conflicts,
                  }
                : null,
            };
          };

          // FIX «свалка»: окно weekFamilies — только текущая многодневная генерация
          // (пушится в buildOneDay; ресет здесь = новая неделя начинается с чистого окна,
          // баны из прошлых регенераций не наследуются).
          varietyLedgerRef.current.weekFamilies = [];
          await maybeYield();
          if (_genSeqRef.current !== _mySeq) return false;
          let d1: any = null,
            d2: any = null,
            d3: any = null,
            weekDays: any[] = [],
            weekData: any = null;
          if (days < 7) {
            d1 = await buildOneDay(dayIdx);
            setDayPlan(d1);
          }
          if (days === 3) {
            await maybeYield();
            if (_genSeqRef.current !== _mySeq) return false;
            d2 = await buildOneDay(1);
            await maybeYield();
            if (_genSeqRef.current !== _mySeq) return false;
            d3 = await buildOneDay(2);
            setThreeDayPlan({
              days: [d1, d2, d3],
              totals: (() => {
                const t: any = {
                  kcal: (d1?.totals?.kcal || 0) + (d2?.totals?.kcal || 0) + (d3?.totals?.kcal || 0),
                  p: (d1?.totals?.p || 0) + (d2?.totals?.p || 0) + (d3?.totals?.p || 0),
                  f: (d1?.totals?.f || 0) + (d2?.totals?.f || 0) + (d3?.totals?.f || 0),
                  c: (d1?.totals?.c || 0) + (d2?.totals?.c || 0) + (d3?.totals?.c || 0),
                  fiber: (d1?.totals?.fiber || 0) + (d2?.totals?.fiber || 0) + (d3?.totals?.fiber || 0),
                };
                // §8.143 п. 10.7: тот же гейт, что у `sumDayTotals` — «не знаем» = поля нет.
                const _na = sumNaOf([d1, d2, d3], (d: any) => d?.totals);
                if (_na > 0) t.na = _na;
                return t;
              })(),
            });
          }
          if (days >= 7) {
            // FIX train-bind: месяц смещает offset на weekIndex*7 — плавающий график (eod/pattern)
            // продолжается через границу недель (раньше каждый месяц-week рестартовал паттерн,
            // давая две тренировки подряд на стыке недель).
            const _weekBase = weekIndex !== undefined ? weekIndex * 7 : 0;
            const _weekAcc: any[] = [];
            varietyLedgerRef.current.weekFamilies = [];
            _pushedFamOffsets.clear();
            for (let _i = 0; _i < 7; _i++) {
              await maybeYield();
              if (_genSeqRef.current !== _mySeq) return false;
              _weekAcc.push(await buildOneDay(_weekBase + _i));
            }
            if (_genSeqRef.current !== _mySeq) return false;
            weekDays = _weekAcc;
            d1 = weekDays[dayIdx] ?? weekDays[0] ?? null;
            d2 = weekDays[1] ?? null;
            d3 = weekDays[2] ?? null;
            if (weekIndex === undefined || weekIndex === 0) {
              if (d1) setDayPlan(d1);
              if (d1 && d2 && d3) {
                setThreeDayPlan({
                  days: [d1, d2, d3],
                  totals: (() => {
                    const t: any = {
                      kcal: (d1?.totals?.kcal || 0) + (d2?.totals?.kcal || 0) + (d3?.totals?.kcal || 0),
                      p: (d1?.totals?.p || 0) + (d2?.totals?.p || 0) + (d3?.totals?.p || 0),
                      f: (d1?.totals?.f || 0) + (d2?.totals?.f || 0) + (d3?.totals?.f || 0),
                      c: (d1?.totals?.c || 0) + (d2?.totals?.c || 0) + (d3?.totals?.c || 0),
                      fiber: (d1?.totals?.fiber || 0) + (d2?.totals?.fiber || 0) + (d3?.totals?.fiber || 0),
                    };
                    const _na = sumNaOf([d1, d2, d3], (d: any) => d?.totals);
                    if (_na > 0) t.na = _na;
                    return t;
                  })(),
                });
              }
            }
            weekData = {
              days: weekDays,
              totals: (() => {
                const t: any = {
                  kcal: weekDays.reduce((s: any, d: any) => s + (d?.totals?.kcal || 0), 0),
                  p: weekDays.reduce((s: any, d: any) => s + (d?.totals?.p || 0), 0),
                  f: weekDays.reduce((s: any, d: any) => s + (d?.totals?.f || 0), 0),
                  c: weekDays.reduce((s: any, d: any) => s + (d?.totals?.c || 0), 0),
                };
                // §8.143 п. 10.7: недельный итог держит натрий дней (гейт `> 0`).
                const _na = sumNaOf(weekDays, (d: any) => d?.totals);
                if (_na > 0) t.na = _na;
                return t;
              })(),
            };
            if (weekIndex !== undefined) {
              // FIX button-audit: месяц пишем и в ref синхронно. Раньше «🔄 Перегенерировать
              // неделю N» сразу вызывал loadMonthWeekIntoPlan, который читает monthPlanRef —
              // а тот обновлялся только в useEffect после коммита setMonthPlan, поэтому
              // загружалась СТАРАЯ неделя (вкладка показывает новые ккал, тело — старые).
              const _nextMonth = [...monthPlanRef.current];
              while (_nextMonth.length <= weekIndex) _nextMonth.push(null);
              _nextMonth[weekIndex] = weekData;
              monthPlanRef.current = _nextMonth as any[];
              setMonthPlan(_nextMonth as any);
            } else setWeekPlan(weekData);
          }
          // Shopping list — use already-generated plan data (not regenerate!)
          // F: единая агрегация (в т.ч. после замены приёмов рецептами) вынесена в planner-recipe-mode
          let allDayPlans: any[];
          if (days >= 7 && weekDays.length > 0) {
            allDayPlans = weekDays;
          } else if (days >= 3 && d2 && d3) {
            allDayPlans = [d1, d2, d3];
          } else {
            allDayPlans = [d1];
          }
          const shoppingArr = buildShoppingFromPlans(allDayPlans);
          setShoppingList(shoppingArr);
          // Water
          const safeInjections = Array.isArray(injections) ? injections : [];
          const hasPharma = safeInjections.length > 0 || (courseEntries?.length || 0) > 0;
          const aasCount = safeInjections.filter((i) => i.type === 'ААС').length;
          const pharmaHeavy =
            aasCount +
            safeInjections.filter((i) => i.type === 'инсулин').length +
            safeInjections.filter((i) => i.type === 'ГР').length;
          // FIX button-audit: ОДНА цель воды на день. Раньше карточка считала 40 мл/кг + бонусы,
          // а таймлайн — 35 мл/кг + пот, и «+Тренировка» добавлялась даже в день отдыха.
          const _todayTrain = isTrainDay(0);
          const _trainDurMin = toMin(trainEnd) - toMin(trainStart);
          const trainBonusL = _todayTrain
            ? Math.round(
                (sweatMlPerHour((trainIntensity as any) || 'medium') * (Math.max(20, _trainDurMin || 60) / 60)) / 100,
              ) / 10
            : 0;
          const fiberBonusL = 0.1;
          const pharmaBonusL = hasPharma ? 0.5 : 0;
          const baseWaterMl = weight * 35;
          const totalWaterL = Math.max(
            1.5,
            Math.round((baseWaterMl / 1000 + trainBonusL + fiberBonusL + pharmaBonusL) * 10) / 10,
          );
          setWaterCalc({
            baseWater: Math.round(baseWaterMl / 10) / 10,
            pharmaBaseMl: 35,
            trainBonus: trainBonusL,
            fiberFactor: fiberBonusL,
            pharmaBonus: pharmaBonusL,
            total: totalWaterL,
            hasPharma,
            // FIX button-audit: Na — одна цель дня (уважает оверрайд пик-недели), K/Mg справочно.
            electrolytes: {
              // FIX (аудит DATA-05): та же цель Na, что у покрытия/движка (тренировочный день).
              sodiumMg: sodiumTargetMg(undefined, { weightKg: weight, isTrainingDay: isTrainDay(0) }),
              potassiumMg: 3500,
              magnesiumMg: 400,
              note: 'Na — цель дня; K/Mg справочно',
            },
          });
          setGenerated(true);
          try {
            setPlanTab('plan');
          } catch {}
          try {
            generateRecommendations();
          } catch (e: any) {
            try {
              console.warn('[Planner] recommendations failed:', e);
            } catch {}
          }
          // P2-audit fix: guard scrollIntoView (jsdom/старые браузеры без API — uncaught TypeError).
          setTimeout(() => {
            try {
              if (resultsRef.current && typeof resultsRef.current.scrollIntoView === 'function')
                resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } catch {}
          }, 100);
          // P5-audit fix: planBusy сбрасывался только в классическом пути — в pro-пути «⏳ Генерация…» зависала навсегда.
          try {
            setPlanBusy(false);
          } catch {}
          if (_recipeFallback) {
            try {
              (window as any).showToast?.('Подходящих рецептов не нашлось — дни собраны из продуктов', 'warning');
            } catch {}
          }
          return true; // Bug-2 fix: Pro успешно — НЕ проваливаемся в классический путь (иначе classic перетирал Pro-план, и юзер всегда видел классический результат).
        } catch (v2Err: any) {
          // v6: classic удалён — фоллбэк больше не классический, а ошибка с подсказкой.
          const errMsg = (v2Err && (v2Err.message || String(v2Err))) || 'Unknown error';
          try {
            console.warn('[IndividualPlan] V2 engine failed:', errMsg, v2Err);
          } catch {}
          try {
            setErrorMsg('Не удалось собрать план: ' + errMsg + ' Попробуйте упростить исключения/фильтры.');
          } catch {}
          // FIX (аудит PLN-23): ошибка генерации больше НЕ стирает текущий план
          // (раньше setDayPlan(null) + эффекты удаляли he_day_plan/three/week —
          // пользователь терял рабочий рацион из-за неудачной попытки).
          _restoreUi();
          try {
            setPlanBusy(false);
          } catch {}
          return false;
        }
      // v6: classic-движок удалён (buildDay ~700 строк). simple/minimal — пресеты pro.
      // classic fully removed (v6)
    } catch (e: any) {
      const message = e?.message || String(e) || 'Ошибка генерации плана. Проверьте введённые данные.';
      console.error('[PlanGen] Error:', e);
      try {
        localStorage.setItem('he_planner_last_error', JSON.stringify({ message, at: new Date().toISOString() }));
      } catch {}
      setErrorMsg(message);
      // FIX (аудит PLN-23, ревью): outer-catch раньше не снимал planBusy —
      // «⏳ Генерация…» могла зависнуть, а planDays оставался новым.
      try {
        _restoreUi();
      } catch {}
      try {
        setPlanBusy(false);
      } catch {}
      return false;
    }
    if (isAsync) setPlanBusy(false);
    return true;
  };

  const generatePlanRef = useRef(generatePlan);
  generatePlanRef.current = generatePlan;
  const generatedRef = useRef(generated);
  generatedRef.current = generated;
  const planDaysRef = useRef(planDays);
  planDaysRef.current = planDays;
  const selectedDayIndexRef = useRef(selectedDayIndex);
  selectedDayIndexRef.current = selectedDayIndex;
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applySync = (rawDetail?: any) => {
      const next = rawDetail && typeof rawDetail === 'object' ? rawDetail : readPeakVisualSync();
      peakVisualSyncRef.current = next;
      setPeakVisualSync(next);
      if ((bbPrepPlanRef.current || bbPrepConfigRef.current) && generatedRef.current) {
        try {
          void generatePlanRef.current(
            planDaysRef.current as 1 | 3 | 7,
            undefined,
            selectedDayIndexRef.current,
            { skipUndo: true },
          );
        } catch {}
      }
    };
    const onVisualSync = (e: Event) => applySync((e as CustomEvent)?.detail);
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'he_peak_visual_sync_v1') applySync();
    };
    window.addEventListener('he-peak-visual-sync', onVisualSync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('he-peak-visual-sync', onVisualSync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [planTab, setPlanTab] = useState<string>(() => {
    try {
      return localStorage.getItem('he_plan_active_tab') || 'settings';
    } catch {
      return 'settings';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_plan_active_tab', planTab);
    } catch {}
  }, [planTab]);

  // Хвост-1 (god-component рефактор): спец-приёмы/спец-планы/рекомендации вынесены
  // в под-хук (planner-special-meal-state.ts). Возвращает те же имена — в PlanCtx ниже.
  const {
    specialMealMode,
    setSpecialMealMode,
    specialMealGoal,
    setSpecialMealGoal,
    specialMealProteinG,
    setSpecialMealProteinG,
    specialMealFatG,
    setSpecialMealFatG,
    specialMealCarbsG,
    setSpecialMealCarbsG,
    specialMealTiming,
    setSpecialMealTiming,
    specialMealReplaceMode,
    setSpecialMealReplaceMode,
    specialMealReplaceTarget,
    setSpecialMealReplaceTarget,
    cheatMealPlan,
    setCheatMealPlan,
    carbloadPlan,
    setCarbloadPlan,
    butchPlan,
    setButchPlan,
    cravingPlan,
    setCravingPlan,
    lazyDayPlan,
    setLazyDayPlan,
    recommendations,
    setRecommendations,
    generateCheatMeal,
    generateCarbload,
    generateBUTCH,
    generateCravingPlan,
    generateLazyDayPlan,
    generateRecommendations,
  } = usePlannerSpecialMealState({
    isTrainDay,
    allergens,
    dietPrefs,
    excludedFoods,
    excludedCategories,
    healthIssues,
    plannerModeRef,
    goal,
    phase,
    weight,
    effectiveKcal,
    effectiveP,
    effectiveF,
    effectiveC,
    cravingDays,
    lazyDayDays,
    injections,
    linkToTraining,
    trainStart,
    trainEnd,
    sex,
    bodyFatPct,
    trainType,
    v2Phase,
    v2Pharma: v2Pharma && typeof v2Pharma === 'object' ? v2Pharma : {},
    v2Labs: v2Labs && typeof v2Labs === 'object' ? v2Labs : {},
    histamineSensitive,
    generated,
    planDays,
    dayPlan,
    threeDayPlan,
    weekPlan,
    carbPeriodization,
  });

  // E7: модалка имени плана (замена window.prompt)
  const [savePlanPrompt, setSavePlanPrompt] = useState<{ open: boolean; value: string } | null>(null);
  // FIX train-bind: тренировочные дни как производный 7-дневный массив — нужен и отчётам
  // (generateFullNutritionReport), поэтому остаётся в провайдере.
  const _trainDaysArr = Array.from({ length: 7 }, (_, i) => isTrainDay(i));

  const saveCurrentPlan = () => {
    // FIX (P3): имя сохраняемого плана — из редактируемого дня, а не из dayPlan-зеркала.
    const _dayForName =
      weekEditDay !== null && weekPlan?.days?.[weekEditDay]
        ? weekPlan.days[weekEditDay]
        : threeEditDay !== null && threeDayPlan?.days?.[threeEditDay]
          ? threeDayPlan.days[threeEditDay]
          : dayPlan;
    // E7: prompt() → модалка (мобильный UX, нативный prompt блокировался в Telegram WebApp)
    setSavePlanPrompt({
      open: true,
      value: `${new Date().toLocaleDateString('ru-RU')} · ${Math.round(_dayForName?.totals?.kcal || 0)} ккал`,
    });
  };
  const confirmSavePlan = () => {
    const name = (savePlanPrompt?.value || '').trim() || `План ${new Date().toLocaleDateString('ru-RU')}`;
    setSavePlanPrompt(null);
    // FIX (аудит PLN-18): сохраняем РЕДАКТИРУЕМЫЙ день, а не устаревший
    // dayPlan, если открыт день недели/3-дневки.
    const _dayToSave =
      weekEditDay !== null && weekPlan?.days?.[weekEditDay]
        ? weekPlan.days[weekEditDay]
        : threeEditDay !== null && threeDayPlan?.days?.[threeEditDay]
          ? threeDayPlan.days[threeEditDay]
          : dayPlan;
    const plan: SavedPlan = {
      id: Date.now(),
      date: localIsoDate(new Date()),
      name,
      dayPlan: _dayToSave,
      threeDayPlan,
      weekPlan,
      shoppingList,
      waterCalc,
    };
    const updated = [plan, ...savedPlans.filter((p) => p.id !== plan.id)].slice(0, 10);
    setSavedPlans(updated);
    // P1-fix: показываем ошибку пользователю при неудаче сохранения (раньше только console.warn)
    if (!safeWriteJSON('he_saved_nutrition_plans', updated)) {
      try {
        console.warn('[Planner] saved plans not saved (quota?)');
      } catch {}
      setErrorMsg('⚠️ Не удалось сохранить план: превышен лимит localStorage. Удалите старые планы или отчёты.');
    } else {
      setErrorMsg(null);
      // Активный план + архив предыдущего: новый план становится главным,
      // старый не теряется в общем списке, а уезжает в «Архив планов».
      // Фолбэк на savedPlans[0] — для сохранений, сделанных до появления
      // активного плана: первый повторный сейв не оставит два «главных».
      try {
        rotateActivePlan(plan, readActivePlan() || savedPlans[0] || null);
      } catch {}
      // Сохранение плана подставляет ЕГО фактические КБЖУ в шапку Питания
      // и дневник (а не только effective-цели из настроек).
      publishPlanTargetsFor(plan);
      if (typeof (window as any).showToast === 'function')
        (window as any).showToast(`💾 План «${name}» сохранён`, 'success');
    }
  };

  const autoCorrectPlan = () => {
    // B6 (Эпик B): автокоррекция через ЕДИНЫЙ корректор correctDayToTargets.
    // Было: плоская ratio-подгонка только недобора (перебор max(0,…)=0 резал все приёмы
    // ×0.3), ломала консистентность kcal=4Б+9Ж+4У, не работала для 3/7-дневных планов.
    // Теперь: корректор движка (полы порций, ядро рецепта, Atwater), день ± цели, плюс
    // синхронная правка выбранного дня 3/7-дневного плана и закупок.
    // FIX (аудит PLN-03): цель — ДНЯ (dayTargets), а не базовая: иначе автокоррекция
    // отменяла карб-циклирование/тяжёлый день/дефицит категории.
    const _dayT = (dayPlan as any)?.dayTargets;
    const targets = _dayT
      ? { kcal: Number(_dayT.kcal) || 0, p: Number(_dayT.p) || 0, f: Number(_dayT.f) || 0, c: Number(_dayT.c) || 0 }
      : { kcal: effectiveKcal, p: effectiveP, f: effectiveF, c: effectiveC };
    if (!targets.kcal && !targets.p) return;
    saveUndo();
    // FIX (аудит PLN-05): корректор получает ТОТ ЖЕ набор ограничений, что и генерация:
    // health-исключения, авто-исключения органов, категории, аллергены/диеты, интолерантности.
    // Раньше он знал только excludedFoods+allergens и мог вернуть молоко/рыбу/высокий FODMAP.
    const _corrExcluded = new Set<string>(excludedFoods || []);
    (healthIssues || []).forEach((hid) => {
      const issue = HEALTH_ISSUES.find((h) => h.id === hid);
      issue?.foodIds?.forEach((fid) => {
        if (FOOD_DB.some((f) => f.id === fid)) _corrExcluded.add(fid);
      });
    });
    getAutoExcludedFoodIds(FOOD_DB, healthIssues || []).forEach((fid) => _corrExcluded.add(fid));
    for (const f of FOOD_DB) {
      if ((excludedCategories || []).includes(String(f.category || ''))) _corrExcluded.add(f.id);
    }
    for (const fid of resolveAllExcludedFoodIds(FOOD_DB, allergens || [], dietPrefs || [])) _corrExcluded.add(fid);
    for (const fid of resolveDietTypeExclusions(FOOD_DB as any, dietPrefs || [])) _corrExcluded.add(fid);
    if (intolerances) {
      for (const f of FOOD_DB) if (!filterByIntolerance(f as any, intolerances)) _corrExcluded.add(f.id);
    }
    const applyTo = (plan: any): any => {
      if (!plan?.meals || !Array.isArray(plan.meals) || plan.meals.length === 0) return null;
      // Персональные цели КАЖДОГО дня (для 3/7-дневного плана день 0 != день 3 по циклу/тяжёлому дню/пику),
      // иначе корректор подгонял чужие дни под цели 0-го дня.
      const _pt = (plan as any)?.dayTargets;
      const _t = _pt
        ? {
            kcal: Number(_pt.kcal) || targets.kcal,
            p: Number(_pt.p) || targets.p,
            f: Number(_pt.f) || targets.f,
            c: Number(_pt.c) || targets.c,
          }
        : targets;
      // P1-фикс: кнопка «Автокоррекция» вызывала корректор БЕЗ исключений/аллергенов —
      // при недоборе жиров он молчa подкладывал орехи/молоко аллергику (движок
      // generatePlan те же фильтры передаёт — три вызова с разным контрактом).
      const res = correctDayToTargets(plan.meals, _t, {
        weightKg: weight,
        maxIter: 60,
        excludedIds: _corrExcluded,
        allergenTags: selectedAllergenTags(allergens || [], dietPrefs || []),
        intolerances,
        fiberCapG: typeof _pt?.fiberCapG === 'number' ? _pt.fiberCapG : undefined,
      });
      // §8.143 п. 10: корректор только что посчитал `na` приёмов (`recalcMealTotals`),
      // а прежний `applyTo` собирал тоталы с нуля и выбрасывал поле — «Автокоррекция»
      // гасила натрий сразу после того, как он был посчитан.
      const meals = res.meals.map((m: any) => {
        const next: any = {
          ...m,
          totals: {
            kcal: m.totals?.kcal || 0,
            p: m.totals?.p || 0,
            f: m.totals?.f || 0,
            c: m.totals?.c || 0,
            fiber: m.totals?.fiber || 0,
          },
        };
        if (typeof m.totals?.na === 'number') next.totals.na = m.totals.na;
        return next;
      });
      const totals: any = meals.reduce(
        (acc: any, m: any) => ({
          kcal: acc.kcal + m.totals.kcal,
          p: acc.p + m.totals.p,
          f: acc.f + m.totals.f,
          c: acc.c + m.totals.c,
          fiber: (acc.fiber || 0) + m.totals.fiber,
        }),
        { kcal: 0, p: 0, f: 0, c: 0, fiber: 0 },
      );
      const naSum = sumKnownNa(meals, (m: any) => m?.totals);
      if (naSum > 0) totals.na = naSum;
      return { ...plan, meals, totals };
    };
    const correctedDay = applyTo(dayPlan);
    if (correctedDay) setDayPlan(correctedDay);
    // FIX (аудит PLN-06): при редактировании дня недели/3-дневки planDays===1, и старые
    // ветки `>=7`/`===3` не срабатывали — правка оставалась только в копии dayPlan.
    // Теперь correctedDay записывается в родительский план по индексу редактирования.
    const _sumTotals = (days: any[]) =>
      days.reduce(
        (a: any, d: any) => ({
          kcal: a.kcal + (d?.totals?.kcal || 0),
          p: a.p + (d?.totals?.p || 0),
          f: a.f + (d?.totals?.f || 0),
          c: a.c + (d?.totals?.c || 0),
        }),
        { kcal: 0, p: 0, f: 0, c: 0 },
      );
    const _idx = weekEditDay ?? selectedDayIndex ?? 0;
    if (correctedDay && planDays === 1 && weekEditDay != null && weekPlan?.days?.length) {
      const i = Math.min(weekEditDay, weekPlan.days.length - 1);
      setWeekPlan((prev: any) => {
        if (!prev?.days?.length) return prev;
        const days = [...prev.days];
        days[i] = correctedDay;
        return { ...prev, days, totals: _sumTotals(days) };
      });
    }
    if (correctedDay && planDays === 1 && threeEditDay != null && threeDayPlan?.days?.length) {
      const i = Math.min(threeEditDay, threeDayPlan.days.length - 1);
      setThreeDayPlan((prev: any) => {
        if (!prev?.days?.length) return prev;
        const days = [...prev.days];
        days[i] = correctedDay;
        return { ...prev, days, totals: _sumTotals(days) };
      });
    }
    let _correctedWeekDay: { i: number; day: any } | null = null;
    let _correctedThreeDay: { i: number; day: any } | null = null;
    // B6: мультидневность — правим выбранный день 3/7-дневного плана (если виден).
    if (planDays >= 7 && weekPlan?.days?.length) {
      const i = Math.min(_idx, weekPlan.days.length - 1);
      const corrected = applyTo(weekPlan.days[i]);
      if (corrected) {
        _correctedWeekDay = { i, day: corrected };
        setWeekPlan((prev: any) => {
          const days = [...prev.days];
          days[i] = corrected;
          return { ...prev, days, totals: _sumTotals(days) };
        });
      }
    }
    if (planDays === 3 && threeDayPlan?.days?.length) {
      const i = Math.min(_idx, threeDayPlan.days.length - 1);
      const corrected = applyTo(threeDayPlan.days[i]);
      if (corrected) {
        _correctedThreeDay = { i, day: corrected };
        setThreeDayPlan((prev: any) => {
          const days = [...prev.days];
          days[i] = corrected;
          return { ...prev, days, totals: _sumTotals(days) };
        });
      }
    }
    // Синк закупок из фактических планов без дублирования дня 0 (объём = 1× каждого активного дня).
    try {
      let allPlans: any[] = [];
      if (planDays >= 7 && weekPlan?.days) {
        allPlans = weekPlan.days.map((d: any, i: number) => (_correctedWeekDay && i === _correctedWeekDay.i ? _correctedWeekDay.day : d));
      } else if (planDays === 3 && threeDayPlan?.days) {
        allPlans = threeDayPlan.days.map((d: any, i: number) => (_correctedThreeDay && i === _correctedThreeDay.i ? _correctedThreeDay.day : d));
      } else if (planDays === 1 && weekEditDay != null && weekPlan?.days) {
        allPlans = weekPlan.days.map((d: any, i: number) => (i === weekEditDay ? correctedDay || d : d));
      } else if (planDays === 1 && threeEditDay != null && threeDayPlan?.days) {
        allPlans = threeDayPlan.days.map((d: any, i: number) => (i === threeEditDay ? correctedDay || d : d));
      } else if (correctedDay) {
        allPlans = [correctedDay];
      }
      if (allPlans.length > 0) setShoppingList(buildShoppingFromPlans(allPlans));
    } catch {}
    try {
      if (typeof (window as any).showToast === 'function')
        (window as any).showToast('📊 Рацион скорректирован к целям КБЖУ', 'success');
    } catch {}
  };

  const [mealPrepPlan, setMealPrepPlan] = useState<{
    steps: MealPrepStep[];
    totalTime: number;
    containers: number;
  } | null>(null);
  const [mealPrepDays, setMealPrepDays] = useState<1 | 3 | 7>(1);

  // ─── Пери-синк: кнопка «Взять из плана тренировок» ───────────────────────
  /** true, если план тренировок перегенерили после синка (подпись не совпала). */
  const periSyncStale = (() => {
    if (!periSyncState?.signature) return false;
    const cur = planSignature();
    return !!cur && cur !== periSyncState.signature;
  })();
  /**
   * Синхронизация ПО КНОПКЕ: тоннаж/длительность из `he_pl_runtime` → `he_peri_sync`
   * → перегенерация ТЕКУЩЕГО дня (неделю целиком не перебираем — это отдельное действие).
   * Возвращает false, если плана тренировок нет (тогда карточка предложит взять сессию).
   */
  const syncPeriFromPlan = (): boolean => {
    const planned = readPlannedSession();
    if (!planned) return false;
    const st = writePeriSync({
      source: planned.source,
      tonnageKg: planned.tonnageKg,
      durationMin: planned.durationMin,
      intensity: planned.intensity,
      sets: planned.sets,
      dayLabel: planned.dayLabel,
      signature: planned.signature,
    });
    // P2-fix: запись могла провалиться (квота) — не рапортуем синк, которого нет.
    if (!st) return false;
    setPeriSyncState(st);
    setPeriSync(true);
    periSyncRef.current = true;
    try {
      // P1-fix: пересобираем ТЕКУЩУЮ длину плана. Раньше стоял generatePlan(1) —
      // 7-дневный план молча схлопывался в один день.
      void generatePlan(planDays as 1 | 3 | 7, undefined, selectedDayIndex);
    } catch {}
    return true;
  };
  /**
   * Кнопка в карточке «Пери-воркаут» пишет `he_peri_sync` сама (карточка живёт и без
   * планировщика), а пересборку рациона просит событием: иначе окна в приёмах оставались
   * бы от прошлой генерации, и блок «В рационе сейчас» честно показывал ⚠.
   * Ref — чтобы подписка была одна, а генератор всегда был свежий.
   */
  const periApplyRef = useRef<() => void>(() => {});
  periApplyRef.current = () => {
    setPeriSync(true);
    periSyncRef.current = true;
    const st = readPeriSync();
    if (st) setPeriSyncState(st);
    try {
      void generatePlan(planDays as 1 | 3 | 7, undefined, selectedDayIndex);
    } catch {}
  };
  useEffect(() => subscribePeriApply(() => periApplyRef.current()), []);
  /** Сброс синка (карточка снова считает от последней сессии). */
  const resetPeriSync = () => {
    clearPeriSync();
    setPeriSyncState(null);
  };

  const generateMealPrep = () => {
    // 🍳 Режим «по рецептам»: если в плане есть выбранные рецепты — карточка «Процесс
    // готовки» строится из ИНСТРУКЦИЙ этих рецептов (а не из generic-фаз mealprep).
    try {
      const applied = (() => {
        if (mealPrepDays === 1) return collectAppliedRecipes(dayPlan);
        if (mealPrepDays === 3) return (threeDayPlan?.days || []).flatMap((d: any) => collectAppliedRecipes(d));
        return (weekPlan?.days || []).flatMap((d: any) => collectAppliedRecipes(d));
      })();
      if (applied.length > 0) {
        const rp = buildRecipeCookingPlan(applied, mealPrepDays);
        if (rp) {
          setMealPrepPlan(rp as any);
          recipeCookingActiveRef.current = true;
          return;
        }
      }
    } catch {}
    recipeCookingActiveRef.current = false;
    const _r = buildMealPrep({ mealPrepDays, dayPlan, threeDayPlan, weekPlan, batchCooking });
    if (!_r) {
      generatePlan(mealPrepDays as 1 | 3 | 7);
      return;
    }
    setMealPrepPlan(_r);
  };

  /** A4: тихая пересборка открытой рецептурной карточки готовки из обновлённых планов. */
  const refreshRecipeCookingCardIfActive = (dayP: any, threeP: any, weekP: any) => {
    if (!recipeCookingActiveRef.current) return;
    try {
      const applied = (() => {
        if (mealPrepDays === 1) return collectAppliedRecipes(dayP);
        if (mealPrepDays === 3) return (threeP?.days || []).flatMap((d: any) => collectAppliedRecipes(d));
        return (weekP?.days || []).flatMap((d: any) => collectAppliedRecipes(d));
      })();
      if (applied.length === 0) {
        recipeCookingActiveRef.current = false;
        return;
      }
      const rp = buildRecipeCookingPlan(applied, mealPrepDays);
      if (rp) setMealPrepPlan(rp as any);
    } catch {}
  };

  // G2: единый конвергер производных карточек (закупки/готовка/рекомендации) —
  // любая правка плана (граммы/замена/удаление/рецепты/время/дубль) сходится без кнопок.
  // Явные setShoppingList-вызовы остаются немедленным путём (то же чистое значение).
  usePlannerDerivedSync(
    { planDays, dayPlan, threeDayPlan, weekPlan, selectedDayIndex, weekEditDay, mealPrepDays, generated },
    {
      setShoppingList,
      refreshRecipeCookingCardIfActive,
      recipeCookingActive: () => recipeCookingActiveRef.current,
      setMealPrepPlan: (v: any) => setMealPrepPlan(v),
      getMealPrepPlan: () => mealPrepPlan,
      generateRecommendations,
    },
  );

  // FatSecret-уровень: 1-клик в дневник — берёт видимый план (1 день / выбранный день 3/7) и пишет в nutrition_diary_v2
  // При planDays===7/3 добавляет ВСЮ неделю/3 дня на последовательные даты (FatSecret-замена: недельный план разом)
  // FIX B3 (аудит 2026-10): запись сделана ИДЕМПОТЕНТНОЙ. Раньше это был голый
  // `push` в массив приёма, поэтому повторное нажатие (или двойной клик) удваивало
  // каждый продукт, а вместе с ним калории/БЖУ за день — дневник, компенсация
  // следующего дня и вся отчётность считались по мусору. Теперь каждая запись
  // помечается стабильным `planTag`, и повторная вставка того же продукта в тот же
  // приём на ту же дату пропускается.
  const addPlanToDiary = useCallback(
    (
      dateISO?: string,
      opts?: { onlyCurrentDay?: boolean; targetDateISO?: string },
    ): { ok: boolean; added: number; skipped: number } => {
      try {
        // E7: локальная дата (UTC-сдвиг уезжал на завтра вечером в UTC+3..+12)
        const _now = new Date();
        const fallbackToday = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`;
        const baseDate = opts?.targetDateISO || dateISO || fallbackToday;
        const data = readDiaryV2();
        const addDay = (src: any, dateStr: string) => {
          // B3: идемпотентное слияние — стабильный planTag, повтор не плодит дубли.
          const r = mergePlanDayIntoDiary(data, src, dateStr);
          return r;
        };
        let totalAdded = 0,
          totalSkipped = 0;
        if (!opts?.onlyCurrentDay && planDays === 7 && weekPlan?.days) {
          weekPlan.days.forEach((d: any, i: number) => {
            const iso = stepLocalIsoDate(baseDate, i);
            const r = addDay(d, iso);
            totalAdded += r.added;
            totalSkipped += r.skipped;
          });
        } else if (!opts?.onlyCurrentDay && planDays === 3 && threeDayPlan?.days) {
          threeDayPlan.days.forEach((d: any, i: number) => {
            const iso = stepLocalIsoDate(baseDate, i);
            const r = addDay(d, iso);
            totalAdded += r.added;
            totalSkipped += r.skipped;
          });
        } else {
          let source: any = null;
          if (opts?.onlyCurrentDay)
            source =
              dayPlan ||
              (planDays === 3
                ? threeDayPlan?.days?.[selectedDayIndex]
                : planDays === 7
                  ? weekPlan?.days?.[selectedDayIndex]
                  : null);
          else if (planDays === 1) source = dayPlan;
          else if (planDays === 3) source = threeDayPlan?.days?.[selectedDayIndex] || dayPlan;
          else if (planDays === 7) source = weekPlan?.days?.[selectedDayIndex] || dayPlan;
          else source = dayPlan;
          if (!source?.meals || !Array.isArray(source.meals) || source.meals.length === 0) {
            setErrorMsg('Нет сгенерированного плана для добавления в дневник');
            return { ok: false, added: 0, skipped: 0 };
          }
          const r = addDay(source, baseDate);
          totalAdded += r.added;
          totalSkipped += r.skipped;
        }
        if (totalAdded === 0 && totalSkipped === 0) {
          setErrorMsg('Нет сгенерированного плана для добавления в дневник');
          return { ok: false, added: 0, skipped: 0 };
        }
        if (totalAdded > 0) {
          writeDiaryV2(data); // без изменений не перезаписываем дневник
          try {
            if (typeof window !== 'undefined') window.dispatchEvent(new Event('he-diary-updated'));
          } catch {}
        }
        setErrorMsg(null);
        return { ok: true, added: totalAdded, skipped: totalSkipped };
      } catch (e: any) {
        setErrorMsg('Не удалось добавить в дневник: ' + (e?.message || String(e)));
        return { ok: false, added: 0, skipped: 0 };
      }
    },
    [dayPlan, planDays, selectedDayIndex, threeDayPlan, weekPlan],
  );

  // Хвост-1 (god-component рефактор): состояние отчётов + генераторы вынесены в под-хук
  // (planner-report-state.ts). Возвращает те же имена — раскладываются в PlanCtx ниже.
  const {
    activeReports,
    setActiveReports,
    allergenReport,
    setAllergenReport,
    nutrientReport,
    setNutrientReport,
    qualityReport,
    setQualityReport,
    riskReport,
    setRiskReport,
    drugCompatReport,
    setDrugCompatReport,
    nutritionReport,
    setNutritionReport,
    generateAllergenReport,
    generateNutrientReport,
    generateQualityReport,
    generateRiskReport,
    generateDrugCompatReport,
    generateFullNutritionReport,
  } = usePlannerReportState({
    dayPlan,
    allergens,
    budget,
    weight,
    injections,
    v2Pharma: v2Pharma && typeof v2Pharma === 'object' ? v2Pharma : {},
    phase,
    takenSupplements: Array.isArray(takenSupplements) ? takenSupplements : [],
    planTargets,
    planType,
    variety,
    healthIssues,
    waterCalc,
    userTDEE: calcTargets.tdee > 0 ? calcTargets.tdee : profileTargets.tdee,
    sex,
    goal,
    isTrainingDay: (() => {
      try {
        return linkToTraining && isTrainDay(selectedDayIndex);
      } catch {
        return false;
      }
    })(),
    linkToTraining,
    trainStart,
    carbPeriodization,
  });

  // P1-7: renderMealList вынесен в MealListRender.tsx (267 строк → 1 строка)
  // E22: список добавок ИЗ КАЛЬКУЛЯТОРА ПОДДЕРЖКИ (mirror `nutrition.supplementStack`) —
  // приоритет над планерским takenSupplements; фолбэк — takenSupplements → каталог.
  const supportStack = useMemo(() => {
    try {
      const subs = (s as any)?.nutrition?.supplementStack?.subs;
      if (Array.isArray(subs) && subs.length > 0) {
        return subs
          .filter((x: any) => x && (x.id || x.name))
          .map((x: any) => ({ id: String(x.id || x.name), name: String(x.name || x.id), dose: String(x.dose || '') }));
      }
    } catch {}
    return takenSupplements.map((id) => {
      const a = ALL_SUBSTANCES.find((x) => x.id === id);
      return a ? { id: a.id, name: (a as any).nameRu || a.name, dose: a.dosage || '' } : { id, name: id, dose: '' };
    });
  }, [s, takenSupplements]);
  // Слот приёма → добавки, которые принимаются вместе с ним (для строки «💊 К приёму» в списке).
  const supplementsForMeal = (mealType: string): { name: string; dose: string }[] => {
    const slot = suppSlotForMealType(mealType);
    return supportStack.filter((x) => suppSlotFor(x.id, x.name) === slot).map((x) => ({ name: x.name, dose: x.dose }));
  };

  // ─── §4.2: дневные моды генерации для «показано = сгенерируется» ───
  // Карточка периодизации и «Неделя vs план» раньше знали только периодизацию
  // углеводов и тяжёлый день — женская фаза цикла, дефицит категории бодибилдинга
  // и дневниковая компенсация в ожидание недели не входили (расхождение ±8%:
  // женщина, лютеиновая фаза). Callback считает ровно ту же арифметику, что
  // buildOneDay (ниже): _mp.kcalMod × _defMod и компенсация diaryComp с тем же
  // анти-осцилляционным демпфированием. Возвращает ДОБАВОЧНЫЕ моды (периодизацию и
  // спец-дни применяет вызывающая сторона — тем же порядком, что в генераторе).
  const dayModsByOffset = useCallback(
    (offset: number, isTraining: boolean): { kcalMod: number; carbMod: number; kcalDelta: number } => {
      let kcalMod = 1,
        carbMod = 1,
        kcalDelta = 0;
      try {
        // Полный мод дня (периодизация + тяжёлый + добавочные) — нужен только для
        // демпфирования компенсации; спец-дни он тоже учитывает (refeed «затирает»).
        const _baseK = Math.max(1200, effectiveKcal || weight * 30 || 2500);
        let _fullMod = applyCarbPeriodizationMods(carbPeriodization, offset, !!isTraining).dayKcalMod;
        if (isHeavyDayForOffset(heavyTrainDay, offset, DAY_LABELS)) _fullMod *= 1.05;
        if (sex === 'female') {
          const _ph: MenstrualPhase =
            (cyclePhase as MenstrualPhase) && (cyclePhase as MenstrualPhase) !== 'none'
              ? (cyclePhase as MenstrualPhase)
              : autoCyclePhase().phase;
          const _mp = _ph
            ? getMenstrualPhaseNutrition(_ph, { irregularCycleOrOcp: plannerMode === 'pro' ? irregularCycleOrOcp : false })
            : null;
          if (_mp) {
            kcalMod *= _mp.kcalMod;
            carbMod *= _mp.carbMod;
            _fullMod *= _mp.kcalMod;
          }
        }
        const _bbCat = getBBCategory(bbCategory, sex);
        if (_bbCat) {
          const _defMod = getCombinedDeficitMod(
            bodyFatPct,
            _bbCat.targetBodyFatPct,
            goal === 'cutting' || goal === 'fat_loss',
          );
          kcalMod *= _defMod;
          _fullMod *= _defMod;
        }
        // Спец-дни по расписанию — те же моды, что в buildOneDay (refeed затирает).
        try {
          const _sm = JSON.parse(localStorage.getItem('he_special_meals') || '[]');
          if (Array.isArray(_sm)) {
            const _today = _sm.filter((m: any) => m && m.date === isoAddDays(isoToday(), offset));
            const _isRefeed = _today.some((m: any) => m.type === 'refeed');
            const _isCheat = _today.some((m: any) => m.type === 'cheat_meal');
            const _isFast = _today.some((m: any) => m.type === 'fast');
            if (_isRefeed) _fullMod = 1.12;
            else if (_isCheat) _fullMod = Math.max(_fullMod, 1.12);
            else if (_isFast) _fullMod = Math.min(_fullMod, 0.75);
          }
        } catch {
          /* storage — best-effort */
        }
        if (diaryAdaptation) {
          const _comp = computeRollingCompensation(
            {
              kcal: _baseK,
              p: Math.max(80, effectiveP || weight * 2 || 160),
              f: Math.max(30, effectiveF || weight * 0.8 || 70),
              c: Math.max(50, effectiveC || weight * 3.5 || 300),
            },
            7,
            isoAddDays(isoToday(), offset),
          );
          if (_comp && _comp.applied && _comp.delta.kcal) {
            const _dir = _fullMod - 1;
            const _damp =
              Math.sign(_dir) === Math.sign(_comp.delta.kcal) && _dir !== 0 ? Math.max(0, 1 - Math.abs(_dir)) : 1;
            kcalDelta = Math.round(_comp.delta.kcal * _damp);
          }
        }
      } catch {
        /* best-effort: без модов показываем базовую цель */
      }
      return { kcalMod, carbMod, kcalDelta };
    },
    [
      sex,
      cyclePhase,
      sportMode,
      gutTrainingWeeks,
      sweatRateLPerHr,
      twoADay,
      glp1Mode,
      irregularCycleOrOcp,
      contestPrepPeakOverride,
      bbCategory,
      bodyFatPct,
      goal,
      diaryAdaptation,
      effectiveKcal,
      effectiveP,
      effectiveF,
      effectiveC,
      weight,
      carbPeriodization,
      heavyTrainDay,
    ],
  );

  const ctx = useMemo<Omit<PlanCtx, 'renderMealList'>>(
    () => ({
      profile,
      s,
      courseEntries,
      annualPhase,
      combatNutrition,
      dayModsByOffset,
      weight,
      setWeight,
      height,
      setHeight,
      age,
      setAge,
      sex,
      setSex,
      dailySteps,
      setDailySteps,
      cookTimeMin,
      setCookTimeMin,
      cookingSkill,
      setCookingSkill,
      cookingFrequency,
      setCookingFrequency,
      batchCooking,
      setBatchCooking,
      calorieBankEventDay,
      setCalorieBankEventDay,
      buildDayPlanAsync,
      cravingMode,
      setCravingMode,
      cravingDays,
      setCravingDays,
      lazyDayMode,
      setLazyDayMode,
      lazyDayDays,
      setLazyDayDays,
      trainType,
      setTrainType,
      trainIntensity,
      setTrainIntensity,
      intraWorkoutEnabled,
      setIntraWorkoutEnabled,
      householdActivity,
      setHouseholdActivity,
      bodyFatPct,
      setBodyFatPct,
      sleepHours,
      setSleepHours,
      sleepQuality,
      setSleepQuality,
      stressLevel,
      setStressLevel,
      cyclePhase,
      setCyclePhase,
      weightAdaptMode,
      setWeightAdaptMode,
      weightLogWeek,
      setWeightLogWeek,
      expectedLossKgWeek,
      setExpectedLossKgWeek,
      showWeightAdaptModal,
      setShowWeightAdaptModal,
      weightLogEntries,
      setWeightLogEntries,
      weightLogPeriod,
      setWeightLogPeriod,
      metabolicAdaptEnabled,
      setMetabolicAdaptEnabled,
      metabolicAdaptPct,
      setMetabolicAdaptPct,
      manualGPerKg,
      setManualGPerKg,
      monthPlanMode,
      setMonthPlanMode,
      monthPlan,
      setMonthPlan,
      loadMonthWeekIntoPlan,
      selectedWeek,
      setSelectedWeek,
      goal,
      setGoal,
      phase,
      setPhase,
      autoGoal,
      goalUserSet,
      setGoalUserSet,
      injections,
      setInjections,
      injName,
      setInjName,
      injTime,
      setInjTime,
      injDose,
      setInjDose,
      injUnit,
      setInjUnit,
      injType,
      setInjType,
      injEster,
      setInjEster,
      trainStart,
      setTrainStart,
      trainEnd,
      setTrainEnd,
      linkToTraining,
      setLinkToTraining,
      trainScheduleType,
      setTrainScheduleType,
      trainPattern,
      setTrainPattern,
      isTrainDay,
      injectDrugTypes,
      calcTargets,
      profileTargets,
      effectiveKcal,
      effectiveP,
      effectiveF,
      effectiveC,
      dayTargetsBreakdown,
      carbCapClipped,
      carbCapGPerKg,
      rawCarbsForCap: _rawCForCap,
      kbjuMode,
      setKbjuMode,
      switchKbjuMode,
      manualKcal,
      setManualKcal,
      manualP,
      setManualP,
      manualF,
      setManualF,
      manualC,
      setManualC,
      resultsRef,
      budget,
      setBudget,
      proteinPreset,
      setProteinPreset,
      variety,
      setVariety,
      diaryAdaptation,
      setDiaryAdaptation,
      varietyStrictness,
      setVarietyStrictness,
      varietyLevel,
      setVarietyLevel,
      hvStyle,
      setHvStyle,
      carbCapOverride,
      setCarbCapOverride,
      bbCategory,
      setBBCategory,
      bbPrepConfig,
      setBBPrepConfig,
      bbPrepPlan,
      applyBBPeakToPlan,
      applyKcalAdjust,
      adaptiveKcalOffset,
      setAdaptiveKcalOffset,
      supportStackSupplements: supportStack,
      supplementsForMeal,
      applyCombatNutrition,
      lifeStage,
      setLifeStage,
      sportMode,
      setSportMode,
      gutTrainingWeeks,
      setGutTrainingWeeks,
      sweatRateLPerHr,
      setSweatRateLPerHr,
      twoADay,
      setTwoADay,
      glp1Mode,
      setGlp1Mode,
      irregularCycleOrOcp,
      setIrregularCycleOrOcp,
      contestPrepPeakOverride,
      setContestPrepPeakOverride,
      wakeTime,
      setWakeTime,
      bedTime,
      setBedTime,
      lunchTime,
      setLunchTime,
      dinnerTime,
      setDinnerTime,
      mealsCount,
      workFood,
      setWorkFood,
      allergens,
      setAllergens,
      healthIssues,
      setHealthIssues,
      morningTrainLoad,
      setMorningTrainLoad,
      eveningLowCarb,
      setEveningLowCarb,
      nightCarbs: nightCarbs,
      setNightCarbs: setNightCarbsPersist,
      planType,
      setPlanType,
      addMilkToBreakfast,
      setAddMilkToBreakfast,
      breakfastStyle,
      setBreakfastStyle,
      breakfastTemplate,
      setBreakfastTemplate,
      periSync,
      setPeriSync,
      periSyncState,
      periSyncStale,
      syncPeriFromPlan,
      resetPeriSync,
      proteinSourceMode,
      setProteinSourceMode,
      proteinAnchors,
      setProteinAnchors,
      preferredFoods,
      setPreferredFoods,
      favoritesOnly,
      setFavoritesOnly,
      strictFlesh,
      setStrictFlesh,
      preferredByMeal,
      setPreferredByMeal,
      intolerances,
      setIntolerances,
      tasteProfile,
      setTasteProfile,
      excludedCategories,
      setExcludedCategories,
      excludedFoods,
      setExcludedFoods,
      allergenExcludedCount,
      setAllergenExcludedCount,
      planTargets,
      setPlanTargets,
      carbPeriodization,
      setCarbPeriodization,
      heavyTrainDay,
      setHeavyTrainDay,
      workScheduleEnabled,
      setWorkScheduleEnabled,
      workStartTime,
      setWorkStartTime,
      workEndTime,
      setWorkEndTime,
      workDays,
      setWorkDays,
      workScheduleType,
      setWorkScheduleType,
      trainingDays,
      setTrainingDays,
      DAY_LABELS,
      generated,
      setGenerated,
      planDays,
      setPlanDays,
      selectedDayIndex,
      setSelectedDayIndex,
      planBusy,
      planView,
      setPlanView,
      dayPlan,
      setDayPlan,
      threeDayPlan,
      setThreeDayPlan,
      weekPlan,
      setWeekPlan,
      shoppingList,
      setShoppingList,
      waterCalc,
      setWaterCalc,
      savedPlans,
      setSavedPlans,
      expandedSavedId,
      setExpandedSavedId,
      lockedFoodIds,
      toggleLockFood,
      editItem,
      setEditItem,
      editAmount,
      setEditAmount,
      recipePickerMeal,
      setRecipePickerMeal,
      dayPlanNotes,
      setDayPlanNotes,
      draggedItem,
      setDraggedItem,
      dropTarget,
      setDropTarget,
      undoStack,
      setUndoStack,
      canUndo,
      redoStack,
      canRedo,
      userRecipes,
      setUserRecipes,
      showRecipeCreator,
      setShowRecipeCreator,
      showAddDrug,
      setShowAddDrug,
      showDrugTypePicker,
      setShowDrugTypePicker,
      takenSupplements,
      setTakenSupplements,
      showSuppPicker,
      setShowSuppPicker,
      suppSearch,
      setSuppSearch,
      newRecipe,
      setNewRecipe,
      saveUndo,
      moveFoodItem,
      findSimilarFoods,
      replaceFoodItem,
      quickAddMealIdx,
      setQuickAddMealIdx,
      quickAddSearch,
      setQuickAddSearch,
      updateItemAmount,
      removeFoodItem,
      replaceMealWithRecipe,
      addSecondRecipeToMeal,
      secondRecipeConflict,
      setSecondRecipeConflict,
      addSecondRecipeWithSnackRoom,
      rescaleSecondRecipeInMeal,
      removeSecondRecipeFromMeal,
      // Контракт контекста — Promise<boolean>; ранний выход генерации (ошибка
      // валидации) раньше давал undefined и ронял type-check всего приложения.
      generatePlan: async (...args: Parameters<typeof generatePlan>) => (await generatePlan(...args)) ?? false,
      generationMode,
      setGenerationMode,
      weightMode,
      setWeightMode,
      favoriteRecipes,
      toggleFavoriteRecipe,
      isFavoriteRecipe,
      pickRecipeOption,
      moreRecipeOptions,
      refreshRecipeSuggestions,
      removeMealRebalanced,
      applyMealTargetNow,
      updateMealTime,
      duplicateMeal,
      weekEditDay,
      threeEditDay,
      openWeekDayForEdit,
      openThreeDayForEdit,
      switchPlanDays,
      addFoodToMeal,
      addSnackComboToMeal,
      undoLast,
      redoLast,
      toggleAllergen,
      toggleHealthIssue,
      loadSavedPlan,
      autofillFromProfile,
      saveToProfile,
      generateCheatMeal,
      generateCarbload,
      generateBUTCH,
      generateCravingPlan,
      generateLazyDayPlan,
      generateRecommendations,
      autoCorrectPlan,
      saveCurrentPlan,
      addPlanToDiary,
      generateMealPrep,
      mealPrepPlan,
      setMealPrepPlan,
      mealPrepDays,
      setMealPrepDays,
      specialMealMode,
      setSpecialMealMode,
      specialMealGoal,
      setSpecialMealGoal,
      specialMealProteinG,
      setSpecialMealProteinG,
      specialMealFatG,
      setSpecialMealFatG,
      specialMealCarbsG,
      setSpecialMealCarbsG,
      specialMealTiming,
      setSpecialMealTiming,
      specialMealReplaceMode,
      setSpecialMealReplaceMode,
      specialMealReplaceTarget,
      setSpecialMealReplaceTarget,
      cheatMealPlan,
      setCheatMealPlan,
      carbloadPlan,
      setCarbloadPlan,
      butchPlan,
      setButchPlan,
      cravingPlan,
      setCravingPlan,
      lazyDayPlan,
      setLazyDayPlan,
      surplusPct,
      setSurplusPct,
      recommendations,
      setRecommendations,
      activeReports,
      setActiveReports,
      allergenReport,
      setAllergenReport,
      nutrientReport,
      setNutrientReport,
      qualityReport,
      setQualityReport,
      riskReport,
      setRiskReport,
      drugCompatReport,
      setDrugCompatReport,
      nutritionReport,
      setNutritionReport,
      generateAllergenReport,
      generateNutrientReport,
      generateQualityReport,
      generateRiskReport,
      generateDrugCompatReport,
      generateFullNutritionReport,
      customNotes,
      setCustomNotes,
      dietPrefs,
      setDietPrefs,
      v2Phase,
      setV2Phase,
      v2Labs,
      setV2Labs,
      v2Pharma,
      setV2Pharma,
      histamineSensitive,
      setHistamineSensitive: setHistamineSynced,
      plannerMode,
      setPlannerMode,
      labAnalysis,
      errorMsg,
      setErrorMsg,
      planTab,
      setPlanTab,
      labs,
    }),
    [
      addPlanToDiary,
      weight,
      height,
      age,
      sex,
      dailySteps,
      cookTimeMin,
      combatNutrition,
      _rawCForCap,
      applyCombatNutrition,
      cookingSkill,
      cookingFrequency,
      batchCooking,
      calorieBankEventDay,
      cravingMode,
      cravingDays,
      lazyDayMode,
      lazyDayDays,
      surplusPct,
      trainType,
      trainIntensity,
      householdActivity,
      bodyFatPct,
      sleepHours,
      sleepQuality,
      stressLevel,
      cyclePhase,
      sportMode,
      gutTrainingWeeks,
      sweatRateLPerHr,
      twoADay,
      glp1Mode,
      irregularCycleOrOcp,
      contestPrepPeakOverride,
      weightAdaptMode,
      weightLogWeek,
      expectedLossKgWeek,
      showWeightAdaptModal,
      weightLogEntries,
      weightLogPeriod,
      metabolicAdaptEnabled,
      metabolicAdaptPct,
      manualGPerKg,
      monthPlanMode,
      monthPlan,
      selectedWeek,
      goal,
      phase,
      goalUserSet,
      injections,
      injName,
      injTime,
      injDose,
      injUnit,
      injType,
      injEster,
      trainStart,
      trainEnd,
      linkToTraining,
      trainScheduleType,
      trainPattern,
      manualKcal,
      manualP,
      manualF,
      manualC,
      kbjuMode,
      budget,
      proteinPreset,
      variety,
      varietyLevel,
      wakeTime,
      bedTime,
      lunchTime,
      dinnerTime,
      workFood,
      morningTrainLoad,
      mealsCount,
      allergens,
      healthIssues,
      eveningLowCarb,
      nightCarbs,
      addMilkToBreakfast,
      breakfastStyle,
      breakfastTemplate,
      periSync,
      periSyncState,
      proteinSourceMode,
      proteinAnchors,
      planType,
      preferredFoods,
      quickAddMealIdx,
      quickAddSearch,
      customNotes,
      excludedFoods,
      dietPrefs,
      allergenExcludedCount,
      planTargets,
      carbPeriodization,
      heavyTrainDay,
      workScheduleEnabled,
      workStartTime,
      workEndTime,
      workDays,
      workScheduleType,
      trainingDays,
      generated,
      planDays,
      selectedDayIndex,
      planView,
      dayPlan,
      threeDayPlan,
      weekPlan,
      shoppingList,
      waterCalc,
      savedPlans,
      lockedFoodIds,
      expandedSavedId,
      editItem,
      editAmount,
      recipePickerMeal,
      dayPlanNotes,
      draggedItem,
      dropTarget,
      undoStack,
      redoStack,
      userRecipes,
      showRecipeCreator,
      showAddDrug,
      showDrugTypePicker,
      takenSupplements,
      showSuppPicker,
      suppSearch,
      newRecipe,
      v2Phase,
      v2Labs,
      v2Pharma,
      histamineSensitive,
      errorMsg,
      planTab,
      specialMealMode,
      specialMealGoal,
      specialMealProteinG,
      specialMealFatG,
      specialMealCarbsG,
      specialMealTiming,
      specialMealReplaceMode,
      specialMealReplaceTarget,
      cheatMealPlan,
      carbloadPlan,
      butchPlan,
      cravingPlan,
      lazyDayPlan,
      recommendations,
      mealPrepPlan,
      mealPrepDays,
      activeReports,
      allergenReport,
      nutrientReport,
      qualityReport,
      riskReport,
      drugCompatReport,
      nutritionReport,
      profile,
      s,
      courseEntries,
      labAnalysis,
      labs,
      bbPrepConfig,
      bbPrepPlan,
      applyKcalAdjust,
      adaptiveKcalOffset,
      setAdaptiveKcalOffset,
      supportStack,
      autoGoal,
      injectDrugTypes,
      calcTargets,
      profileTargets,
      effectiveKcal,
      effectiveP,
      effectiveF,
      effectiveC,
      allergenExcludedCount,
      diaryAdaptation,
      bbCategory,
      dayModsByOffset,
    ],
  );

  const renderMealList = useRenderMealList({ ...ctx, plannerMode });
  const finalCtx = useMemo<PlanCtx>(
    () => ({
      ...ctx,
      plannerMode,
      setPlannerMode,
      generationMode,
      setGenerationMode,
      weightMode,
      setWeightMode,
      favoriteRecipes,
      toggleFavoriteRecipe,
      isFavoriteRecipe,
      pickRecipeOption,
      moreRecipeOptions,
      refreshRecipeSuggestions,
      removeMealRebalanced,
      updateMealTime,
      duplicateMeal,
      renderMealList,
      annualPhase,
      bbPrepPlan,
    }),
    [
      ctx,
      plannerMode,
      generationMode,
      weightMode,
      favoriteRecipes,
      pickRecipeOption,
      moreRecipeOptions,
      refreshRecipeSuggestions,
      removeMealRebalanced,
      updateMealTime,
      duplicateMeal,
      renderMealList,
      annualPhase,
      bbPrepPlan,
    ],
  );
  return (
    <PlanContext.Provider value={finalCtx}>
      {children}
      {savePlanPrompt?.open && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 400,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.7)',
            backdropFilter: 'blur(6px)',
            padding: 16,
          }}
          onClick={() => setSavePlanPrompt(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 360,
              padding: 18,
              borderRadius: 16,
              background: 'linear-gradient(135deg,#1a1c26,#18181b)',
              border: '1px solid rgba(139,92,246,0.25)',
              boxShadow: '0 16px 40px rgba(0,0,0,0.5)',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: '#a78bfa', marginBottom: 4 }}>💾 Сохранить план</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', marginBottom: 10 }}>Название плана</div>
            <input
              value={savePlanPrompt.value}
              onChange={(e) => setSavePlanPrompt({ open: true, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmSavePlan();
              }}
              autoFocus
              maxLength={60}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px 12px',
                borderRadius: 10,
                background: '#202023',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#fff',
                fontSize: 14,
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                onClick={() => setSavePlanPrompt(null)}
                style={{
                  flex: 1,
                  padding: 10,
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.7)',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Отмена
              </button>
              <button
                onClick={confirmSavePlan}
                style={{
                  flex: 1,
                  padding: 10,
                  borderRadius: 10,
                  border: 'none',
                  background: 'linear-gradient(135deg,#8b5cf6,#a78bfa)',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
    </PlanContext.Provider>
  );
};
