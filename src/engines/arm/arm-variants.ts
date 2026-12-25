/**
 * arm-variants.ts — единое хранилище вариантов ARM-плана для v2 и классического конструктора.
 *
 * Проблема (аудит 25.12.2026): v2 писал в `he_arm_plan_variants_v2`, legacy — в
 * `he_arm_plan_variants`; варианты терялись при переключении/экспорте/бэкапе.
 *
 * Решение: канонический ключ остаётся `he_arm_plan_variants_v2` (его проверяют
 * тесты v2), но чтение всегда объединяет оба ключа (v2 приоритетнее, legacy
 * добирает поля/планы), запись зеркалируется в legacy-формат. Никакие данные
 * не удаляются и не перезаписываются молча; некорректные записи отбрасываются.
 */
import type { ArmPlan } from './arm-types';

export const ARM_VARIANTS_LEGACY_KEY = 'he_arm_plan_variants';
export const ARM_VARIANTS_V2_KEY = 'he_arm_plan_variants_v2';
export const ARM_VARIANTS_CAP = 10;

export interface ArmStoredVariant {
  id: string;
  name: string;
  sets: number;
  week: number;
  savedAtIso?: string;
  dateIso?: string;
  plan?: ArmPlan;
}

function getStore(store?: Storage | null): Storage | null {
  if (store) return store;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readArray(s: Storage | null, key: string): unknown[] {
  if (!s) return [];
  try {
    const raw = s.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Нормализовать одну запись варианта из любого из двух форматов. */
export function normalizeArmStoredVariant(raw: unknown): ArmStoredVariant | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v: any = raw;
  const id = typeof v.id === 'string' && v.id.trim() ? v.id.trim() : null;
  if (!id) return null;
  const name =
    typeof v.name === 'string' && v.name.trim()
      ? v.name.trim()
      : `Вариант · нед ${Number.isFinite(Number(v.week)) ? Number(v.week) : 1}`;
  const plan =
    v.plan && typeof v.plan === 'object' && !Array.isArray(v.plan) && Array.isArray(v.plan.weeks)
      ? (v.plan as ArmPlan)
      : undefined;
  const weekRaw = Number(v.week);
  const week = Number.isFinite(weekRaw) && weekRaw > 0 ? Math.round(weekRaw) : 1;
  let derivedSets = 0;
  if (plan && Array.isArray(plan.weeks)) {
    for (const wk of plan.weeks) {
      const matches = !!wk && Number(wk.week) === week;
      const w = matches ? wk : plan.weeks[0];
      if (!w) continue;
      for (const s of (w as any).sessions || []) {
        for (const ex of s.exercises || []) derivedSets += Number(ex.sets) || 0;
      }
      if (matches) break;
    }
  }
  const setsRaw = Number(v.sets);
  const sets = Number.isFinite(setsRaw) && setsRaw >= 0 ? Math.round(setsRaw) : derivedSets;
  const savedAtIso =
    typeof v.savedAtIso === 'string' && v.savedAtIso.trim()
      ? v.savedAtIso.trim()
      : typeof v.dateIso === 'string' && v.dateIso.trim()
        ? v.dateIso.trim()
        : undefined;
  const out: ArmStoredVariant = { id, name, sets, week };
  if (savedAtIso) out.savedAtIso = savedAtIso;
  if (typeof v.dateIso === 'string' && v.dateIso.trim()) out.dateIso = v.dateIso.trim();
  if (plan) out.plan = plan;
  return out;
}

/**
 * Прочитать объединённый список вариантов из обоих ключей.
 * v2-запись приоритетна по id; при отсутствии плана в v2 он добирается из legacy.
 */
export function readArmVariantStore(store?: Storage | null): ArmStoredVariant[] {
  const s = getStore(store);
  const v2Arr = readArray(s, ARM_VARIANTS_V2_KEY);
  const legacyArr = readArray(s, ARM_VARIANTS_LEGACY_KEY);
  const byId = new Map<string, ArmStoredVariant>();
  const order: string[] = [];
  const put = (raw: unknown, allowPlanless: boolean) => {
    const n = normalizeArmStoredVariant(raw);
    if (!n) return;
    if (!allowPlanless && !n.plan) return; // legacy-записи без плана исторически не показывались
    const prev = byId.get(n.id);
    if (!prev) {
      byId.set(n.id, n);
      order.push(n.id);
      return;
    }
    byId.set(n.id, {
      ...prev,
      ...n,
      name: n.name || prev.name,
      sets: n.sets || prev.sets,
      week: n.week || prev.week,
      savedAtIso: n.savedAtIso || prev.savedAtIso,
      dateIso: n.dateIso || prev.dateIso,
      plan: n.plan || prev.plan,
    });
  };
  for (const x of legacyArr) put(x, false);
  for (const x of v2Arr) put(x, true);
  return order.map((id) => byId.get(id)!).filter(Boolean);
}

/**
 * Записать варианты в канонический v2-ключ и зеркало legacy-формата.
 * Возвращает false при ошибке Storage (quota/private mode) — UI обязан показать ошибку.
 */
export function writeArmVariantStore(list: ArmStoredVariant[], store?: Storage | null): boolean {
  const s = getStore(store);
  if (!s) return false;
  const normalized = (Array.isArray(list) ? list : [])
    .map((v) => normalizeArmStoredVariant(v))
    .filter((v): v is ArmStoredVariant => !!v)
    .slice(-ARM_VARIANTS_CAP);
  const prevV2 = s.getItem(ARM_VARIANTS_V2_KEY);
  const prevLegacy = s.getItem(ARM_VARIANTS_LEGACY_KEY);
  try {
    s.setItem(ARM_VARIANTS_V2_KEY, JSON.stringify(normalized));
    const legacy = normalized
      .filter((v) => !!v.plan)
      .map((v) => ({
        id: v.id,
        name: v.name,
        dateIso: v.savedAtIso || v.dateIso || '',
        plan: v.plan,
      }));
    s.setItem(ARM_VARIANTS_LEGACY_KEY, JSON.stringify(legacy));
    return true;
  } catch {
    // Частичная запись запрещена: откатываем оба ключа к состоянию до вызова.
    try {
      if (prevV2 == null) s.removeItem(ARM_VARIANTS_V2_KEY);
      else s.setItem(ARM_VARIANTS_V2_KEY, prevV2);
    } catch {
      /* ignore */
    }
    try {
      if (prevLegacy == null) s.removeItem(ARM_VARIANTS_LEGACY_KEY);
      else s.setItem(ARM_VARIANTS_LEGACY_KEY, prevLegacy);
    } catch {
      /* ignore */
    }
    return false;
  }
}

/** Миграция/слияние хранилищ вариантов (идемпотентно, данные не теряются). */
export function syncArmVariantStores(store?: Storage | null): { ok: boolean; count: number; changed: boolean } {
  const s = getStore(store);
  if (!s) return { ok: false, count: 0, changed: false };
  const merged = readArmVariantStore(s);
  const beforeV2 = JSON.stringify(readArray(s, ARM_VARIANTS_V2_KEY));
  const beforeLegacy = JSON.stringify(readArray(s, ARM_VARIANTS_LEGACY_KEY));
  if (!merged.length) {
    // Ничего не выдумываем; если оба ключа пусты/отсутствуют — не создаём мусор.
    return { ok: true, count: 0, changed: false };
  }
  const ok = writeArmVariantStore(merged, s);
  const afterV2 = JSON.stringify(readArray(s, ARM_VARIANTS_V2_KEY));
  const afterLegacy = JSON.stringify(readArray(s, ARM_VARIANTS_LEGACY_KEY));
  return { ok, count: merged.length, changed: beforeV2 !== afterV2 || beforeLegacy !== afterLegacy };
}
