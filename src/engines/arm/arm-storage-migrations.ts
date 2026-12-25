/**
 * arm-storage-migrations.ts — ARM-R22: безопасные миграции сохранённых ARM-планов.
 * Не удаляет пользовательские данные; добавляет inputVersion/mode, нормализует
 * inputSnapshot и фиксирует версию миграции. Работает с переданным Storage (для тестов).
 */
export const ARM_MIGRATIONS_KEY = 'he_arm_migrations_v1';
export const ARM_PLAN_STORAGE_KEYS = [
  'he_arm_last_plan',
  'he_arm_plan_saved',
  'he_arm_plan_variants',
  'he_arm_plan_variants_v2',
] as const;

import { syncArmVariantStores } from './arm-variants';

export interface ArmMigrationSummary {
  fromVersion: number;
  toVersion: number;
  migratedKeys: string[];
  plansUpdated: number;
  errors: string[];
}

const CURRENT_VERSION = 2;

function getStorage(store?: Storage): Storage | null {
  if (store) return store;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function normalizePlan(plan: any): { plan: any; changed: boolean } {
  if (!plan || typeof plan !== 'object') return { plan, changed: false };
  let changed = false;
  const next = { ...plan };
  if (next.inputVersion !== CURRENT_VERSION) {
    next.inputVersion = CURRENT_VERSION;
    changed = true;
  }
  if (next.inputSnapshot && typeof next.inputSnapshot === 'object') {
    const snap = { ...next.inputSnapshot };
    if (snap.inputVersion !== CURRENT_VERSION) {
      snap.inputVersion = CURRENT_VERSION;
      changed = true;
    }
    if (!snap.mode) {
      snap.mode = 'standard';
      changed = true;
    }
    next.inputSnapshot = snap;
  }
  if (!Array.isArray(next.explanations) && Array.isArray(next.weeks)) {
    // Объяснения генерируются лениво при открытии; не подменяем пустым массивом,
    // чтобы не потерять признак «ещё не построены». Оставляем как есть.
  }
  return { plan: next, changed };
}

/** Миграция всех ARM-планов в Storage. Идемпотентна. */
export function migrateArmStorage(store?: Storage): ArmMigrationSummary {
  const s = getStorage(store);
  const summary: ArmMigrationSummary = {
    fromVersion: 1,
    toVersion: CURRENT_VERSION,
    migratedKeys: [],
    plansUpdated: 0,
    errors: [],
  };
  if (!s) return summary;
  let version = 1;
  try {
    const rawV = s.getItem(ARM_MIGRATIONS_KEY);
    if (rawV) {
      const parsed = JSON.parse(rawV);
      if (parsed && Number.isFinite(Number(parsed.version))) version = Number(parsed.version);
    }
  } catch {
    version = 1;
  }
  summary.fromVersion = version;
  // Тяжёлую нормализацию планов делаем только при реальной миграции версии;
  // синхронизация вариантов v2↔legacy идёт всегда (идемпотентно, дёшево).
  if (version < CURRENT_VERSION) {
    for (const key of ARM_PLAN_STORAGE_KEYS) {
      try {
        const raw = s.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if ((key === 'he_arm_plan_variants' || key === 'he_arm_plan_variants_v2') && Array.isArray(parsed)) {
          let changedAny = false;
          const next = parsed.map((item: any) => {
            const base = item && item.plan ? item.plan : item;
            const { plan, changed } = normalizePlan(base);
            if (changed) {
              changedAny = true;
              summary.plansUpdated++;
            }
            return item && item.plan ? { ...item, plan } : plan;
          });
          if (changedAny) {
            s.setItem(key, JSON.stringify(next));
            summary.migratedKeys.push(key);
          }
        } else {
          const { plan, changed } = normalizePlan(parsed);
          if (changed) {
            s.setItem(key, JSON.stringify(plan));
            summary.migratedKeys.push(key);
            summary.plansUpdated++;
          }
        }
      } catch (e: any) {
        summary.errors.push(`${key}: ${String(e?.message || e)}`);
      }
    }
  }
  try {
    const bridge = syncArmVariantStores(s);
    if (!bridge.ok) summary.errors.push('he_arm_plan_variants: не удалось синхронизировать v2/legacy варианты');
    else if (bridge.changed) summary.migratedKeys.push('he_arm_plan_variants_v2');
  } catch (e: any) {
    summary.errors.push(`he_arm_plan_variants_v2: ${String(e?.message || e)}`);
  }
  try {
    if (summary.errors.length === 0) {
      s.setItem(ARM_MIGRATIONS_KEY, JSON.stringify({ version: CURRENT_VERSION, migratedAt: null }));
    }
  } catch (e: any) {
    summary.errors.push(`${ARM_MIGRATIONS_KEY}: ${String(e?.message || e)}`);
  }
  return summary;
}

/** Сброс отметки миграции (для тестов/диагностики). */
export function resetArmMigrationMarker(store?: Storage): void {
  const s = getStorage(store);
  try {
    s?.removeItem(ARM_MIGRATIONS_KEY);
  } catch {
    /* ignore */
  }
}
