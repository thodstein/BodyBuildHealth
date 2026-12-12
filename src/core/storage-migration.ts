/**
 * storage-migration.ts — безопасные миграции ключей localStorage.
 * Запускается один раз на старте (bootstrap), в try/catch: любая ошибка
 * не должна ронять приложение. Идемпотентна: версия хранится в
 * `he_storage_migration_version`.
 */

import { canonicalFoodId } from './food-id-aliases';

const MIGRATION_VERSION = 2;
const VERSION_KEY = 'he_storage_migration_version';

const FOOD_ID_KEYS = [
  'nutrition_diary_v2',
  'he_food_log',
  'he_food_favs',
  'he_food_favs_meta',
  'he_locked_foods',
  'he_preferred_foods',
  'he_excluded_foods',
  'he_preferred_by_meal',
  'he_plan_month',
  'he_active_plan_day_v1',
  'he_day_plan',
  'he_daily_plan',
  'he_food_replace_history',
  'he_mix_saved_plans',
  'he_widget_fallback_queue',
  'he_food_patterns',
  'he_food_triggers',
  'he_shopping_checked',
  'he_user_recipes',
  'he_nutrition_supps',
  'he_special_meals',
] as const;

/** Рекурсивно заменяет легаси food-id в сохранённом JSON (строки/массивы/объекты). */
function mapFoodIdsDeep(value: unknown): unknown {
  if (typeof value === 'string') return canonicalFoodId(value);
  if (Array.isArray(value)) return value.map(mapFoodIdsDeep);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[canonicalFoodId(k)] = mapFoodIdsDeep(v);
    }
    return out;
  }
  return value;
}

function safeGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function runStorageMigrations(): void {
  try {
    const raw = safeGet(VERSION_KEY);
    const current = raw ? Number(raw) || 0 : 0;
    if (current >= MIGRATION_VERSION) return;

    // v1: перенос legacy-ключа дневника тренировок (если есть) в v2-ключ.
    // Только если v2 пуст — чтобы не затереть свежие данные.
    try {
      const legacy = safeGet('he_workout_log');
      const modern = safeGet('he_workout_log_v2');
      if (legacy && !modern) {
        safeSet('he_workout_log_v2', legacy);
      }
    } catch {
      /* ignore */
    }

    // v1: перенос legacy-ключа живой сессии (если есть).
    try {
      const legacy = safeGet('he_workout_active');
      const modern = safeGet('he_workout_active_v1');
      if (legacy && !modern) {
        safeSet('he_workout_active_v1', legacy);
      }
    } catch {
      /* ignore */
    }

    // v2: смёрженный дубль «Сметана 10%» — переписать сохранённые food-id
    // (дневник, планы, избранное/исключения) на канонический sour_cream_10.
    try {
      for (const key of FOOD_ID_KEYS) {
        const raw = safeGet(key);
        if (!raw) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          continue;
        }
        const next = JSON.stringify(mapFoodIdsDeep(parsed));
        if (next !== raw) safeSet(key, next);
      }
    } catch {
      /* ignore */
    }

    safeSet(VERSION_KEY, String(MIGRATION_VERSION));
  } catch {
    /* миграции не критичны — приложение продолжает работу */
  }
}
