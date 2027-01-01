/**
 * water-target.ts — единый водный ориентир из плана/профиля, а не локальная формула.
 *
 * Раньше дневник считал `Math.max(1500, weight * 35)` сам, квесты — ещё один раз
 * (`customT.water || weight * 35`), а отчёт — `weight * 40` на ААС в движке. Один
 * и тот же день мог показывать три разные «цели по воде».
 *
 * Приоритет (как просил пользователь — данные из профиля и плана, без калькуляторов):
 *   1) план: `waterCalc` активного плана (`total` в литрах или `targetMl` в мл);
 *   2) пользовательские цели (`custom_targets_v1.water`) — тот же контур «своих целей»,
 *      который для КБЖУ стоит между планом и профильным расчётом;
 *   3) профиль: `settings.lifestyle.dailyWaterLiters` (или `settings.nutrition.waterLiters`);
 *   4) фолбэк: `max(1500, weightKg * 35)` — только когда ничего из перечисленного нет.
 */

export type WaterTargetSource = 'plan' | 'profile' | 'custom' | 'fallback';

export interface WaterTargetResolution {
  ml: number;
  source: WaterTargetSource;
}

export interface ResolveWaterTargetInput {
  /** Объект плана (SavedPlan) или его `waterCalc`. */
  plan?: { waterCalc?: any } | any | null;
  /** `profile.settings` (или сам профиль — читаем безопасно оба варианта). */
  profile?: any;
  /** Пользовательский ориентир воды из `custom_targets_v1` (мл) — после профиля. */
  customWaterMl?: number | null;
  weightKg?: number | null;
}

function positiveFinite(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** мл из `plan.waterCalc`: явные мл-поля или `total` в литрах (2.8 → 2800). */
export function planWaterTargetMl(planOrWaterCalc: any): number | null {
  if (!planOrWaterCalc || typeof planOrWaterCalc !== 'object') return null;
  const wc =
    planOrWaterCalc.waterCalc && typeof planOrWaterCalc.waterCalc === 'object'
      ? planOrWaterCalc.waterCalc
      : planOrWaterCalc;
  if (!wc || typeof wc !== 'object') return null;

  const directMl = [wc.targetMl, wc.totalMl, wc.waterMl, wc.dailyMl, wc.ml];
  for (const raw of directMl) {
    const n = positiveFinite(raw);
    if (n !== null && n >= 500 && n <= 12000) return Math.round(n);
  }
  const rawTotal = positiveFinite(wc.total);
  if (rawTotal !== null) {
    if (rawTotal <= 20) return Math.round(rawTotal * 1000); // литры
    if (rawTotal >= 500 && rawTotal <= 12000) return Math.round(rawTotal); // мл
  }
  return null;
}

/** мл из профиля: `settings.lifestyle.dailyWaterLiters` или `settings.nutrition.waterLiters`. */
export function profileWaterTargetMl(profileSettings: any): number | null {
  if (!profileSettings || typeof profileSettings !== 'object') return null;
  const s =
    profileSettings.settings && typeof profileSettings.settings === 'object'
      ? profileSettings.settings
      : profileSettings;
  const raw = positiveFinite(s?.lifestyle?.dailyWaterLiters) ?? positiveFinite(s?.nutrition?.waterLiters);
  if (raw === null || raw > 20) return null;
  return Math.round(raw * 1000);
}

export function resolveWaterTargetMl(input: ResolveWaterTargetInput): WaterTargetResolution {
  const fromPlan = planWaterTargetMl(input.plan);
  if (fromPlan !== null) return { ml: fromPlan, source: 'plan' };
  const custom = positiveFinite(input.customWaterMl);
  if (custom !== null && custom >= 500 && custom <= 12000) return { ml: Math.round(custom), source: 'custom' };
  const fromProfile = profileWaterTargetMl(input.profile);
  if (fromProfile !== null) return { ml: fromProfile, source: 'profile' };
  const weight = positiveFinite(input.weightKg) ?? 80;
  return { ml: Math.round(Math.max(1500, weight * 35)), source: 'fallback' };
}

// Чистая логика воды (серия дней и интервальные напоминания) живёт в движке;
// реэкспорт — чтобы потребители водного ориентира видели её в одном импорте.
export {
  WATER_LOG_STORAGE_KEY,
  WATER_REMINDER_DEFAULT,
  WATER_REMINDER_MAX_HOURS,
  WATER_REMINDER_MAX_SLOTS,
  WATER_REMINDER_MIN_HOURS,
  computeWaterStreak,
  nextWaterReminder,
  normalizeWaterEveryHours,
  normalizeWaterReminderSettings,
  readWaterLogDays,
  waterReminderSlots,
} from '../../../engines/water-intake.engine';
export type {
  WaterIntakeDay,
  WaterLogEntry,
  WaterReminderSettings,
  WaterReminderSlot,
  WaterStreak,
  WaterStreakOptions,
} from '../../../engines/water-intake.engine';
