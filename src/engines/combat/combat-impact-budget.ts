/**
 * combat-impact-budget.ts — G17: ЛИЧНЫЙ потолок ударной нагрузки.
 *
 * Валидированной кумулятивной метрики ударной нагрузки для единоборств в
 * репозитории нет (см. docs/COMBAT-GYM-PLANNING-GAPS-2026-12.md §5). Поэтому:
 *  • здесь НЕТ дефолтного порога, «нормы», процентов и медицинских выводов;
 *  • бюджет задаёт сам пользователь и он сравнивается только с уже честной
 *    сводкой `plan.impactLoad.perWeek` (плио-сеты за неделю);
 *  • UI обязан подписывать число как «личный ориентир, не норма».
 *
 * Ключ пространственно-локальный (не device-level): у каждого атлета свой.
 */
import type { CombatPlan } from './combat.types';

export const COMBAT_IMPACT_BUDGET_KEY = 'he_combat_impact_budget_v1';

export interface CombatImpactBudget {
  /** Личный потолок плио-сетов в неделю; null/undefined = не задан. */
  plyoPerWeek: number | null;
}

export interface CombatImpactBudgetWeek {
  week: number;
  /** Фактические плио-сеты недели из `impactLoad.perWeek`. */
  value: number;
  over: boolean;
}

export interface CombatImpactBudgetStatus {
  budget: number;
  weeks: CombatImpactBudgetWeek[];
  /** Недели сверх личного потолка (факт, не диагноз). */
  overWeeks: number[];
  /** Честная подпись для UI: это не норматив. */
  label: string;
}

const clampBudget = (v: unknown): number | null => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.max(1, Math.min(200, Math.round(n)));
};

const parse = (raw: unknown): CombatImpactBudget => {
  if (!raw || typeof raw !== 'object') return { plyoPerWeek: null };
  return { plyoPerWeek: clampBudget((raw as any).plyoPerWeek) };
};

function storageOrNull(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readCombatImpactBudget(storage: Storage | null = storageOrNull()): CombatImpactBudget {
  if (!storage) return { plyoPerWeek: null };
  try {
    return parse(JSON.parse(storage.getItem(COMBAT_IMPACT_BUDGET_KEY) || 'null'));
  } catch {
    return { plyoPerWeek: null };
  }
}

export function saveCombatImpactBudget(
  budget: CombatImpactBudget,
  storage: Storage | null = storageOrNull(),
): CombatImpactBudget | null {
  if (!storage) return null;
  const clean = parse(budget);
  try {
    if (clean.plyoPerWeek == null) storage.removeItem(COMBAT_IMPACT_BUDGET_KEY);
    else storage.setItem(COMBAT_IMPACT_BUDGET_KEY, JSON.stringify(clean));
    return clean;
  } catch {
    return null;
  }
}

export function clearCombatImpactBudget(storage: Storage | null = storageOrNull()): void {
  if (!storage) return;
  try {
    storage.removeItem(COMBAT_IMPACT_BUDGET_KEY);
  } catch {
    /* noop */
  }
}

/**
 * Сравнение личного бюджета с фактом недель. Без бюджета — null (UI показывает
 * прежнюю строку «без порога»). Никаких оценок «много/мало»: только over/under.
 */
export function combatImpactBudgetStatus(
  plan: CombatPlan | null | undefined,
  budget: CombatImpactBudget | null | undefined,
): CombatImpactBudgetStatus | null {
  const limit = clampBudget(budget?.plyoPerWeek);
  const perWeek = plan?.impactLoad?.perWeek;
  if (limit == null || !Array.isArray(perWeek) || perWeek.length === 0) return null;
  const weeks: CombatImpactBudgetWeek[] = perWeek.map((raw, i) => {
    const value = Number.isFinite(Number(raw)) ? Math.max(0, Number(raw)) : 0;
    return { week: (plan?.weeksData?.[i]?.week ?? i + 1) as number, value, over: value > limit };
  });
  return {
    budget: limit,
    weeks,
    overWeeks: weeks.filter((w) => w.over).map((w) => w.week),
    label: `личный ориентир: ${limit} плио-сетов/нед (задан вами, не медицинская норма)`,
  };
}
