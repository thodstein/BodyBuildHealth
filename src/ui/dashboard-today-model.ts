/**
 * dashboard-today-model.ts — чистые показания экрана «Сегодня» (волна 18 / UI-W2a).
 *
 * Модуль без React: только чтение localStorage и лёгких движков. Каждый источник
 * читается отдельно: недоступное хранилище или битый JSON НЕ превращаются молча в
 * «пусто» — источник попадает в `degraded` (UI показывает честный баннер «Часть
 * данных недоступна»), а остальные карточки продолжают работать. Если хранилище
 * недоступно целиком, все источники окажутся в `degraded`; `role="alert"` в UI —
 * защита от непредвиденного исключения `readDashboardToday` (кнопка «Повторить»).
 *
 * Никаких выдуманных нулей: нет записи — `null` (или `hasData/hasIntake=false`),
 * UI рисует пустое состояние и подсказку. Счётчики воды — реальные мл за сегодня
 * (0 = ещё не записывали). Приверженность показывается только при фактических
 * отметках приёма за 7 календарных дней (движок отдаёт 100% при нуле доз — это
 * не данные).
 *
 * Источники (сверено с кодом владельцев ключей):
 * - Чек-ин: `he_daily_metrics` (`profile-settings.engine`: getTodayMetric +
 *   подтяжка веса/сна/пульса из дневников, когда записи на сегодня нет).
 * - Тренировка: `he_workout_log_v2` (workout-logger.engine: loadSessions) и
 *   живая сессия `he_workout_active_v1` (loadActiveSession/summarizeActiveSession).
 * - Питание: канон `nutrition_diary_v2` (diary-storage-v2.ts), фолбэки для
 *   нетронутой миграции — `nutrition_diary` (тот же формат дня) и legacy
 *   `he_food_log` (массив `{date, kcal, protein, fat, carbs}`). Чтение строго
 *   read-only: миграцию дневника дашборд не запускает.
 * - Вода: `he_water_log` (`{date, amountMl}` — массив или одиночная запись).
 * - Цели: паритет с дневником питания — дневная цель активного плана
 *   (`readPlanForDiary` + `resolveDayTargetsForDate` с `goal/bodyFatPct/sex` для
 *   календарных рефидов) → плоская цель плана `he_plan_kbju_targets` →
 *   `custom_targets_v1` → профильный расчёт (`calcNutrition` + `derivePAL`, как в
 *   дневнике); вода — единый `resolveWaterTargetMl` (план → свои → профиль → фолбэк).
 * - Здоровье: `he_lab_diary`, `risk_history`/`he_risk_report_current`,
 *   `he_profile_v2` (фарма), `he_support_plan_result`/`he_general_plan` — через
 *   `readHealthHubReadings`; симптомы/приверженность — движки; взаимодействия —
 *   `he_drug_warnings`.
 *
 * Внутри одного вызова каждый JSON-ключ парсится не более одного раза (кэш
 * `ReadCache`); движки-владельцы ключей читают свои ключи сами (их контракт не
 * меняем), поэтому для проверки «битый ключ → degraded» допускается один
 * дополнительный разбор ключа-источника.
 */
import { localIsoDate, shiftIsoDate } from '../core/local-date';
import { derivePAL } from '../core/energy-pal';
import type { Locale } from '../data/interactions-labels';
import { readHealthHubReadings, type HealthHubReadings } from './health-hub-model';
import { resolveWaterTargetMl } from './screens/NutritionScreen_parts/water-target';
import {
  readPlanForDiary,
  resolveDayTargetsForDate,
} from './screens/NutritionScreen_parts/IndividualPlan/plan-day-targets';
import type { PlanKbjuTargets } from './screens/NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { calcNutrition } from '../engines/nutrition.engine';
import { getTodayMetric } from '../engines/profile-settings.engine';
import { getSymptomDiaryStats } from '../engines/symptom-diary.engine';
import { getActiveAssignments, getIntakeLog } from '../engines/symptom-adherence.engine';
import { loadActiveSession, loadSessions, summarizeActiveSession } from '../engines/workout-logger.engine';

/** События, после которых «Сегодня» перечитывает показания. */
export const DASHBOARD_TODAY_EVENTS = [
  'he-diary-updated',
  'he-water-updated',
  'he-workout-finished',
  'he-workout-close',
  'he-active-session-changed',
  'he-weight-updated',
  'he-symptom-updated',
  'he-coach-mode',
  'he-coach-planner',
  'he-coach-notes',
  'he:nutrition-plan-archive-changed',
  'nutrition-plan-targets-updated',
  'storage',
] as const;

export type DashboardDegradedSource = 'checkin' | 'training' | 'nutrition' | 'water' | 'health';

export interface DashboardCheckin {
  /** Есть ли хоть одно отображаемое значение за сегодня (сон/вес/шаги/энергия/стресс/крепатура). */
  hasData: boolean;
  /** В he_daily_metrics есть сохранённая запись на сегодня (даже если поля не отображаются). */
  savedToday: boolean;
  sleepHours: number | null;
  weightKg: number | null;
  steps: number | null;
  energy: number | null;
  stress: number | null;
  soreness: number | null;
}

export interface DashboardTraining {
  sessionsToday: number;
  /** Есть незавершённая живая сессия. */
  active: boolean;
  activeSetsDone: number | null;
  activeSetsPlanned: number | null;
  activeFocus: string | null;
  /** Дата последней завершённой сессии до сегодня (если сегодня ещё не тренировались). */
  lastSessionDate: string | null;
}

export interface DashboardNutrition {
  hasIntake: boolean;
  kcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
  mealsCount: number;
  kcalTarget: number | null;
  proteinTargetG: number | null;
  waterMl: number;
  waterTargetMl: number | null;
}

export interface DashboardHealth {
  activeSymptoms: number;
  stable: number;
  improving: number;
  worsening: number;
  resolved: number;
  todayScore: number | null;
  /** Приверженность за 7 дней по фактическим отметкам приёма; null — нет данных. */
  adherence7d: number | null;
  prescriptions: number;
  drugCount: number;
  drugHigh: number;
  warnings: string[];
  hub: HealthHubReadings;
}

export interface DashboardToday {
  date: string;
  degraded: DashboardDegradedSource[];
  checkin: DashboardCheckin;
  training: DashboardTraining;
  nutrition: DashboardNutrition;
  health: DashboardHealth;
}

export interface AdherenceSummary {
  prescriptions: number;
  adherence7d: number | null;
}

export interface HomeDayCounts {
  sessionsToday: number;
  kcal: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/* ── Чтение JSON с различением «ключа нет» и «ошибка» ────────────────────── */

interface JsonState {
  value: unknown;
  /** Ключ есть, но не читается/не парсится (или хранилище недоступно). */
  corrupt: boolean;
  /** Ключ есть (сырое значение не пустое). */
  present: boolean;
}

type ReadCache = Map<string, JsonState>;

function readJsonState(key: string, cache?: ReadCache): JsonState {
  const hit = cache?.get(key);
  if (hit) return hit;
  let state: JsonState;
  try {
    if (typeof localStorage === 'undefined') {
      state = { value: null, corrupt: false, present: false };
    } else {
      const raw = localStorage.getItem(key);
      if (!raw) {
        state = { value: null, corrupt: false, present: false };
      } else {
        try {
          state = { value: JSON.parse(raw) as unknown, corrupt: false, present: true };
        } catch {
          state = { value: null, corrupt: true, present: true };
        }
      }
    }
  } catch {
    // SecurityError/приватный режим: хранилище недоступно — это сбой, а не «пусто».
    state = { value: null, corrupt: true, present: false };
  }
  cache?.set(key, state);
  return state;
}

function readJson(key: string, cache?: ReadCache): unknown {
  return readJsonState(key, cache).value;
}

function anyKeyCorrupt(keys: readonly string[], cache?: ReadCache): boolean {
  return keys.some((k) => readJsonState(k, cache).corrupt);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Неотрицательное конечное число из JSON-поля; строки/NaN/минус — не данные. */
function positive(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Первая непустая строка (как `||`-цепочка дневника: пустая цель не затирает фолбэк). */
function firstNonEmptyString(...values: unknown[]): string | undefined {
  for (const v of values) {
    if (typeof v === 'string' && v.trim().length > 0) return v;
  }
  return undefined;
}

/* ── Чек-ин дня ─────────────────────────────────────────────────────────── */

const CHECKIN_DIARY_KEYS = ['he_weight_log', 'he_sleep_diary', 'he_bp_diary'] as const;

function hasAnyCheckinField(m: Record<string, unknown>): boolean {
  const nums = ['sleepHours', 'sleepQuality', 'restingHR', 'hrvMs', 'weightKg', 'waterLiters', 'steps'];
  const subs = ['subjectiveEnergy', 'subjectiveSoreness', 'subjectiveStress'];
  for (const k of nums) {
    if (positive(m[k]) !== null) return true;
  }
  for (const k of subs) {
    if (positive(m[k]) !== null) return true;
  }
  return typeof m.notes === 'string' && m.notes.trim().length > 0;
}

function readCheckin(today: string, degraded: DashboardDegradedSource[], cache: ReadCache): DashboardCheckin {
  const metricsState = readJsonState('he_daily_metrics', cache);
  if (metricsState.corrupt) degraded.push('checkin');
  // Сохранённую запись дня ищем в распарсенном значении (движок loadMetrics
  // остался бы вторым разбором ключа без пользы).
  const list = Array.isArray(metricsState.value) ? metricsState.value : [];
  const savedRow = list.find((m): m is Record<string, unknown> => {
    const rec = asRecord(m);
    return !!rec && rec.date === today;
  });
  const savedToday = !!savedRow && hasAnyCheckinField(savedRow);
  // Дневники профиля читает getTodayMetric ТОЛЬКО когда записи на сегодня нет:
  // битый дневник при целой записи дня — не повод помечать чек-ин недоступным.
  if (!savedRow && anyKeyCorrupt(CHECKIN_DIARY_KEYS, cache)) degraded.push('checkin');
  const metric = getTodayMetric();
  const sleepHours = positive(metric.sleepHours);
  const weightKg = positive(metric.weightKg);
  const steps = positive(metric.steps);
  const energy = positive(metric.subjectiveEnergy);
  const stress = positive(metric.subjectiveStress);
  const soreness = positive(metric.subjectiveSoreness);
  // hasData — только поля, которые экран реально показывает (иначе «Сохранён» с пустой карточкой).
  const hasData =
    sleepHours !== null ||
    weightKg !== null ||
    steps !== null ||
    energy !== null ||
    stress !== null ||
    soreness !== null;
  return {
    hasData,
    savedToday,
    sleepHours: sleepHours !== null ? round1(sleepHours) : null,
    weightKg: weightKg !== null ? round1(weightKg) : null,
    steps: steps !== null ? Math.round(steps) : null,
    energy: energy !== null ? Math.min(5, Math.max(1, Math.round(energy))) : null,
    stress: stress !== null ? Math.min(5, Math.max(1, Math.round(stress))) : null,
    soreness: soreness !== null ? Math.min(5, Math.max(1, Math.round(soreness))) : null,
  };
}

/* ── Тренировка ─────────────────────────────────────────────────────────── */

function readTraining(today: string, degraded: DashboardDegradedSource[], cache: ReadCache): DashboardTraining {
  if (anyKeyCorrupt(['he_workout_log_v2', 'he_workout_active_v1'], cache)) degraded.push('training');
  const all = loadSessions();
  let sessionsToday = 0;
  let lastSessionDate: string | null = null;
  for (const s of all) {
    const d = typeof s?.date === 'string' ? s.date : '';
    if (!ISO_DATE_RE.test(d)) continue;
    if (d === today) sessionsToday += 1;
    else if (d < today && (!lastSessionDate || d > lastSessionDate)) lastSessionDate = d;
  }
  const activeRaw = loadActiveSession();
  const summary = activeRaw ? summarizeActiveSession(activeRaw) : null;
  return {
    sessionsToday,
    active: !!summary,
    activeSetsDone: summary ? summary.setsDone : null,
    activeSetsPlanned: summary && summary.setsPlanned > 0 ? summary.setsPlanned : null,
    activeFocus: summary && summary.focus ? summary.focus : null,
    lastSessionDate: sessionsToday > 0 ? null : lastSessionDate,
  };
}

/* ── Питание и вода ─────────────────────────────────────────────────────── */

interface IntakeTotals {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  count: number;
}

function addItem(totals: IntakeTotals, kcal: unknown, protein: unknown, fat: unknown, carbs: unknown): void {
  const k = typeof kcal === 'number' && Number.isFinite(kcal) && kcal > 0 ? Math.min(20000, kcal) : 0;
  const p = typeof protein === 'number' && Number.isFinite(protein) && protein > 0 ? protein : 0;
  const f = typeof fat === 'number' && Number.isFinite(fat) && fat > 0 ? fat : 0;
  const c = typeof carbs === 'number' && Number.isFinite(carbs) && carbs > 0 ? carbs : 0;
  totals.kcal += k;
  totals.protein += p;
  totals.fat += f;
  totals.carbs += c;
  totals.count += 1;
}

/** День дневника v2 (или legacy `nutrition_diary` с тем же форматом): `{ meals: { breakfast: [...] } }`. */
function collectDiaryDay(day: Record<string, unknown> | null, totals: IntakeTotals): void {
  const meals = day ? asRecord(day.meals) : null;
  if (!meals) return;
  for (const items of Object.values(meals)) {
    if (!Array.isArray(items)) continue;
    for (const raw of items) {
      const item = asRecord(raw);
      if (!item) continue;
      addItem(totals, item.kcal, item.p, item.f, item.c);
    }
  }
}

function collectLegacyFoodLog(parsed: unknown, today: string, totals: IntakeTotals): void {
  if (!Array.isArray(parsed)) return;
  for (const raw of parsed) {
    const entry = asRecord(raw);
    if (!entry || entry.date !== today) continue;
    addItem(totals, entry.kcal, entry.protein, entry.fat, entry.carbs);
  }
}

/**
 * Строго read-only сводка питания за сегодня. Канон — `nutrition_diary_v2`;
 * если ключа ещё нет (миграция не запускалась), читаем те же форматы без записи:
 * legacy `nutrition_diary` и `he_food_log`. Битый JSON любого из источников —
 * `degraded` («питание»), а не тихое «пусто».
 */
function readIntake(today: string, degraded: DashboardDegradedSource[], cache: ReadCache): IntakeTotals {
  const totals: IntakeTotals = { kcal: 0, protein: 0, fat: 0, carbs: 0, count: 0 };
  const v2 = readJsonState('nutrition_diary_v2', cache);
  if (v2.corrupt) degraded.push('nutrition');
  const v2Rec = asRecord(v2.value);
  if (v2Rec) {
    collectDiaryDay(asRecord(v2Rec[today]), totals);
    if (totals.count > 0) return totals;
  }
  const legacy = readJsonState('nutrition_diary', cache);
  if (legacy.corrupt) degraded.push('nutrition');
  const legacyRec = asRecord(legacy.value);
  if (legacyRec) collectDiaryDay(asRecord(legacyRec[today]), totals);
  if (totals.count > 0) return totals;
  const food = readJsonState('he_food_log', cache);
  if (food.corrupt) degraded.push('nutrition');
  collectLegacyFoodLog(food.value, today, totals);
  return totals;
}

/** Вода за сегодня из `he_water_log` (массив дней или одиночная legacy-запись). */
function readWaterMl(today: string, degraded: DashboardDegradedSource[], cache: ReadCache): number {
  const state = readJsonState('he_water_log', cache);
  if (state.corrupt) degraded.push('water');
  const parsed = state.value;
  if (Array.isArray(parsed)) {
    for (const raw of parsed) {
      const row = asRecord(raw);
      if (!row || row.date !== today) continue;
      const ml = Number(row.amountMl);
      if (Number.isFinite(ml) && ml > 0) return Math.min(10000, Math.round(ml));
    }
    return 0;
  }
  const single = asRecord(parsed);
  if (single && single.date === today) {
    const ml = Number(single.amountMl);
    if (Number.isFinite(ml) && ml > 0) return Math.min(10000, Math.round(ml));
  }
  return 0;
}

interface TargetReadings {
  kcalTarget: number | null;
  proteinTargetG: number | null;
  waterTargetMl: number;
}

/** Профильный расчёт цели (последний фолбэк дневника) — та же формула, что в NutritionScreen. */
function calcProfileTargets(settings: Record<string, unknown> | null): PlanKbjuTargets | null {
  if (!settings) return null;
  const personal = asRecord(settings.personal);
  const training = asRecord(settings.training);
  const lifestyle = asRecord(settings.lifestyle);
  const goals = asRecord(settings.goals);
  const weight = positive(personal?.weight);
  if (weight === null) return null;
  const height = positive(personal?.height) ?? 175;
  const age = positive(personal?.age) ?? 30;
  const sex: 'male' | 'female' = personal?.sex === 'female' ? 'female' : 'male';
  const daysPerWeek = typeof training?.daysPerWeek === 'number' ? training.daysPerWeek : undefined;
  const minutesPerSession = typeof training?.minutesPerSession === 'number' ? training.minutesPerSession : undefined;
  const steps = Number(lifestyle?.dailySteps ?? training?.dailySteps) || 0;
  const pal = Math.min(
    1.9,
    derivePAL(daysPerWeek, minutesPerSession) + (steps >= 12000 ? 0.08 : steps >= 8000 ? 0.04 : 0),
  );
  const goal = firstNonEmptyString(goals?.primaryGoal, lifestyle?.goal, training?.primaryGoal) ?? 'maintenance';
  try {
    const t = calcNutrition({ weightKg: weight, heightCm: height, age, sex, pal, goal });
    return {
      kcal: Math.round(t.kcal),
      protein: Math.round(t.protein),
      fats: Math.round(t.fats),
      carbs: Math.round(t.carbs),
    };
  } catch {
    return null;
  }
}

/**
 * Цели дня — в паритете с дневником питания: дневная цель активного плана (вкл.
 * календарные рефиды по goal/bodyFatPct/sex) → плоская `he_plan_kbju_targets` →
 * `custom_targets_v1` → профильный расчёт (`calcNutrition` + `derivePAL`).
 */
function readTargets(today: string, cache: ReadCache): TargetReadings {
  const plan = readPlanForDiary();
  const flatRaw = readJson('he_plan_kbju_targets', cache);
  const flatTargets = asRecord(flatRaw) ? (flatRaw as unknown as PlanKbjuTargets) : null;
  const customRaw = readJson('custom_targets_v1', cache);
  const custom = asRecord(customRaw);
  const profile = asRecord(readJson('he_profile_v2', cache));
  const settings = profile ? asRecord(profile.settings) : null;
  const personal = settings ? asRecord(settings.personal) : null;
  const training = settings ? asRecord(settings.training) : null;
  const lifestyle = settings ? asRecord(settings.lifestyle) : null;
  const goals = settings ? asRecord(settings.goals) : null;
  const weightKg = positive(personal?.weight) ?? (settings ? positive(settings.weight) : null);
  const customWater = positive(custom?.water);

  const profileTargets = calcProfileTargets(settings);
  const goal = firstNonEmptyString(goals?.primaryGoal, lifestyle?.goal, training?.primaryGoal) ?? 'maintenance';
  const bfRaw = Number(personal?.bodyFatPct ?? personal?.bodyFat);
  const bodyFatPct = Number.isFinite(bfRaw) && bfRaw > 0 ? bfRaw : null;
  const sexRaw = personal?.sex;
  const sex = sexRaw === 'female' ? 'female' : sexRaw === 'male' ? 'male' : undefined;

  const resolved = resolveDayTargetsForDate({
    date: today,
    plan,
    flatTargets,
    customTargets: custom
      ? (custom as unknown as {
          kcal: number;
          protein?: number;
          fats?: number;
          fat?: number;
          carbs?: number;
        })
      : null,
    profileTargets,
    goal,
    bodyFatPct,
    sex,
  });
  const kcalTarget = resolved && resolved.targets.kcal > 0 ? Math.round(resolved.targets.kcal) : null;
  const proteinTargetG = resolved && resolved.targets.protein > 0 ? Math.round(resolved.targets.protein) : null;
  const waterTargetMl = resolveWaterTargetMl({
    plan,
    profile: settings ?? undefined,
    customWaterMl: customWater ?? undefined,
    weightKg: weightKg ?? undefined,
  }).ml;
  return {
    kcalTarget: kcalTarget !== null && kcalTarget > 0 ? kcalTarget : null,
    proteinTargetG: proteinTargetG !== null && proteinTargetG > 0 ? proteinTargetG : null,
    waterTargetMl,
  };
}

function readNutrition(today: string, degraded: DashboardDegradedSource[], cache: ReadCache): DashboardNutrition {
  let intake: IntakeTotals = { kcal: 0, protein: 0, fat: 0, carbs: 0, count: 0 };
  let waterMl = 0;
  let targets: TargetReadings = { kcalTarget: null, proteinTargetG: null, waterTargetMl: 0 };
  try {
    intake = readIntake(today, degraded, cache);
  } catch {
    degraded.push('nutrition');
  }
  try {
    waterMl = readWaterMl(today, degraded, cache);
  } catch {
    degraded.push('water');
  }
  try {
    targets = readTargets(today, cache);
  } catch {
    // Цели — необязательный слой: при сбое показываем показания без цели.
    targets = { kcalTarget: null, proteinTargetG: null, waterTargetMl: 0 };
  }
  const hasIntake = intake.count > 0;
  return {
    hasIntake,
    kcal: hasIntake ? Math.round(intake.kcal) : null,
    proteinG: hasIntake ? Math.round(intake.protein) : null,
    fatG: hasIntake ? Math.round(intake.fat) : null,
    carbsG: hasIntake ? Math.round(intake.carbs) : null,
    mealsCount: intake.count,
    kcalTarget: targets.kcalTarget,
    proteinTargetG: targets.proteinTargetG,
    waterMl,
    waterTargetMl: targets.waterTargetMl > 0 ? targets.waterTargetMl : null,
  };
}

/** Лёгкие счётчики дня для APK-лендинга (без чтения здоровья/хаба/целей). */
export function readHomeDayCounts(todayIso: string = localIsoDate()): HomeDayCounts {
  const today = ISO_DATE_RE.test(todayIso) ? todayIso : localIsoDate();
  const cache: ReadCache = new Map();
  let sessionsToday = 0;
  try {
    sessionsToday = readTraining(today, [], cache).sessionsToday;
  } catch {
    sessionsToday = 0;
  }
  let kcal = 0;
  try {
    const intake = readIntake(today, [], cache);
    kcal = intake.count > 0 ? Math.round(intake.kcal) : 0;
  } catch {
    kcal = 0;
  }
  return { sessionsToday, kcal };
}

/* ── Здоровье ───────────────────────────────────────────────────────────── */

const HEALTH_KEYS = [
  'he_lab_diary',
  'risk_history',
  'he_risk_report_current',
  'he_profile_v2',
  'he_support_plan_result',
  'he_general_plan',
  'he_drug_warnings',
  'he_symptom_diary',
  'he_symptom_assignments',
  'he_symptom_intake_log',
] as const;

/**
 * Приверженность за 7 календарных дней (сегодня и 6 предыдущих) по ФАКТИЧЕСКИМ
 * отметкам приёма активных назначений. `getAdherenceStats()` отдаёт 100% при нуле
 * доз — это не данные: без отметок возвращаем `adherence7d: null` (UI не
 * показывает процент).
 */
export function readAdherenceSummary(todayIso: string = localIsoDate()): AdherenceSummary {
  const today = ISO_DATE_RE.test(todayIso) ? todayIso : localIsoDate();
  const active = getActiveAssignments();
  const activeIds = new Set(active.map((a) => a.id));
  if (activeIds.size === 0) return { prescriptions: 0, adherence7d: null };
  const weekAgo = shiftIsoDate(today, -6);
  const logs = getIntakeLog().filter(
    (l) =>
      l &&
      typeof l.assignmentId === 'string' &&
      activeIds.has(l.assignmentId) &&
      ISO_DATE_RE.test(l.date) &&
      l.date >= weekAgo &&
      l.date <= today,
  );
  if (logs.length === 0) return { prescriptions: activeIds.size, adherence7d: null };
  const taken = logs.filter((l) => l.taken === true).length;
  return {
    prescriptions: activeIds.size,
    adherence7d: Math.max(0, Math.min(100, Math.round((taken / logs.length) * 100))),
  };
}

function readHealth(
  locale: Locale,
  today: string,
  degraded: DashboardDegradedSource[],
  cache: ReadCache,
): DashboardHealth {
  if (anyKeyCorrupt(HEALTH_KEYS, cache)) degraded.push('health');
  let hub: HealthHubReadings;
  try {
    hub = readHealthHubReadings(locale);
  } catch {
    hub = {
      labs: { value: '', hint: '', empty: true },
      risks: { value: '', hint: '', empty: true },
      pharma: { value: '', hint: '', empty: true },
      support: { value: '', hint: '', empty: true },
      labsBadge: '',
      supportBadge: '',
    };
    degraded.push('health');
  }

  let activeSymptoms = 0;
  let stable = 0;
  let improving = 0;
  let worsening = 0;
  let resolved = 0;
  let todayScore: number | null = null;
  try {
    const s = getSymptomDiaryStats();
    activeSymptoms = Math.max(0, Math.round(s.activeSymptoms || 0));
    stable = Math.max(0, Math.round(s.stable || 0));
    improving = Math.max(0, Math.round(s.improving || 0));
    worsening = Math.max(0, Math.round(s.worsening || 0));
    resolved = Math.max(0, Math.round(s.resolved || 0));
    todayScore = activeSymptoms > 0 && s.todayScore > 0 ? Math.min(10, Math.round(s.todayScore)) : null;
  } catch {
    // Симптомы — отдельный источник: его сбой не гасит остальные карточки здоровья,
    // но честно помечается в degraded (UI покажет «часть данных недоступна»).
    degraded.push('health');
  }

  let adherence7d: number | null = null;
  let prescriptions = 0;
  try {
    const a = readAdherenceSummary(today);
    prescriptions = a.prescriptions;
    adherence7d = a.adherence7d;
  } catch {
    degraded.push('health');
  }

  let drugCount = 0;
  let drugHigh = 0;
  let warnings: string[] = [];
  try {
    const record = asRecord(readJson('he_drug_warnings', cache));
    if (record) {
      const count = Number(record.count);
      const high = Number(record.highCount);
      drugCount = Number.isFinite(count) && count > 0 ? Math.round(count) : 0;
      drugHigh = Number.isFinite(high) && high > 0 ? Math.round(high) : 0;
      if (Array.isArray(record.warnings)) {
        warnings = record.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0);
      }
    }
  } catch {
    degraded.push('health');
  }

  return {
    activeSymptoms,
    stable,
    improving,
    worsening,
    resolved,
    todayScore,
    adherence7d,
    prescriptions,
    drugCount,
    drugHigh,
    warnings,
    hub,
  };
}

/* ── Сборка ─────────────────────────────────────────────────────────────── */

/**
 * Собрать показания «Сегодня». `todayIso` — для тестов (по умолчанию локальная
 * дата); дата применяется к секциям чек-ина/тренировок/питания/воды/целей и
 * приверженности; движки симптомов и подтяжка веса/сна из дневников всегда
 * смотрят на реальную локальную дату (в проде значения совпадают).
 * Каждый раздел ловит свои ошибки отдельно и помечает источник в `degraded`.
 */
export function readDashboardToday(locale: Locale, todayIso: string = localIsoDate()): DashboardToday {
  const today = ISO_DATE_RE.test(todayIso) ? todayIso : localIsoDate();
  const degraded: DashboardDegradedSource[] = [];
  const cache: ReadCache = new Map();

  let checkin: DashboardCheckin = {
    hasData: false,
    savedToday: false,
    sleepHours: null,
    weightKg: null,
    steps: null,
    energy: null,
    stress: null,
    soreness: null,
  };
  try {
    checkin = readCheckin(today, degraded, cache);
  } catch {
    degraded.push('checkin');
  }

  let training: DashboardTraining = {
    sessionsToday: 0,
    active: false,
    activeSetsDone: null,
    activeSetsPlanned: null,
    activeFocus: null,
    lastSessionDate: null,
  };
  try {
    training = readTraining(today, degraded, cache);
  } catch {
    degraded.push('training');
  }

  const nutrition = readNutrition(today, degraded, cache);
  const health = readHealth(locale, today, degraded, cache);

  return { date: today, degraded: [...new Set(degraded)], checkin, training, nutrition, health };
}
