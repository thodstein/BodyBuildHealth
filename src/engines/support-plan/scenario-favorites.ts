/**
 * support-plan/scenario-favorites.ts — H6: связка сценария с избранным.
 *
 * Сценарий (`he_support_scenarios_v1`) уже хранит полный снимок входа. Здесь —
 * чистые операции записи сценария в «Избранное» (`he_saved_calc_results`) в
 * формате, который читает `SupportFavoritesView`/`SupportManualPicker`:
 * мини-`calcResult` (риск/статус/покрытие) + `scenarioId`/`scenarioName` +
 * полный `state`, чтобы из избранного можно было загрузить сценарий целиком.
 *
 * Повторное сохранение того же сценария обновляет запись (id стабильный), а не
 * плодит дубли. Числа берутся из `summarizeSupportState` (тот же движок).
 */
import {
  effectiveScenarioWeek,
  readSupportScenarios,
  summarizeSupportState,
  type ScenarioStorage,
  type SupportScenario,
  type SupportScenarioSummary,
} from './scenarios';
import type { CalculatorState } from './types';

export const SUPPORT_FAVORITES_KEY = 'he_saved_calc_results';

export interface ScenarioFavoriteRecord {
  id: string;
  type: 'calc';
  source: 'scenario';
  scenarioId: string;
  scenarioName: string;
  timestamp: number;
  courseWeek: number;
  subs: string[];
  enhancedSubs: string[];
  state: Record<string, unknown>;
  calcResult: {
    riskBeforeSupport: number;
    riskAfterSupport: number;
    supportScore: number;
    riskStatus?: string;
    protocolWarningsCount: number;
    timestamp: string;
  };
}

export type SaveScenarioFavoriteResult =
  | { ok: true; record: ScenarioFavoriteRecord; updated: boolean; favorites: ScenarioFavoriteRecord[] }
  | { ok: false; reason: 'not_found' | 'calc' | 'storage' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function readFavorites(storage: ScenarioStorage): unknown[] {
  try {
    const raw = storage.getItem(SUPPORT_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildRecord(scenario: SupportScenario, summary: SupportScenarioSummary, now: number): ScenarioFavoriteRecord {
  return {
    id: `calc_scenario_${scenario.id}`,
    type: 'calc',
    source: 'scenario',
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    timestamp: now,
    courseWeek: summary.courseWeek,
    subs: summary.items.map((i) => i.id),
    enhancedSubs: summary.items.map((i) => i.id),
    state: JSON.parse(JSON.stringify(scenario.state)) as Record<string, unknown>,
    calcResult: {
      riskBeforeSupport: summary.riskBefore,
      riskAfterSupport: summary.riskAfter,
      supportScore: Math.round(100 - summary.riskAfter),
      riskStatus: summary.riskStatus,
      protocolWarningsCount: summary.protocolWarningsCount,
      timestamp: new Date(now).toISOString(),
    },
  };
}

/**
 * Сохранить сценарий в избранное (по умолчанию — в global localStorage).
 * `storage` подменяется в тестах (общий объект с `getItem/setItem`).
 */
export function saveScenarioToFavorites(
  scenarioId: string,
  storage?: ScenarioStorage | null,
  now?: number,
): SaveScenarioFavoriteResult {
  const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
  if (!store) return { ok: false, reason: 'storage' };
  const scenario = readSupportScenarios(store).find((s) => s.id === scenarioId);
  if (!scenario) return { ok: false, reason: 'not_found' };
  const ts = typeof now === 'number' && Number.isFinite(now) ? Math.round(now) : Date.now();
  let summary: SupportScenarioSummary;
  try {
    const state = scenario.state as unknown as CalculatorState;
    const week =
      scenario.courseWeek ??
      effectiveScenarioWeek(
        scenario.state as { goals?: { cycleWeeks?: number }; pharma?: { aas?: Array<{ weeks?: number }> } },
      );
    summary = summarizeSupportState(state, week);
  } catch {
    return { ok: false, reason: 'calc' };
  }
  const record = buildRecord(scenario, summary, ts);
  const existing = readFavorites(store);
  const idx = existing.findIndex(
    (item) => isRecord(item) && (item.id === record.id || item.scenarioId === record.scenarioId),
  );
  const next = [...existing];
  let updated = false;
  if (idx >= 0) {
    next[idx] = record;
    updated = true;
  } else {
    next.push(record);
  }
  try {
    store.setItem(SUPPORT_FAVORITES_KEY, JSON.stringify(next));
  } catch {
    return { ok: false, reason: 'storage' };
  }
  const favorites = next.filter(isRecord) as unknown as ScenarioFavoriteRecord[];
  return { ok: true, record, updated, favorites };
}

/** id сценариев, уже сохранённых в избранное (для бейджа в карточке сценариев). */
export function listScenarioFavoriteIds(storage?: ScenarioStorage | null): string[] {
  const store = storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : storage;
  if (!store) return [];
  const ids: string[] = [];
  for (const item of readFavorites(store)) {
    if (!isRecord(item)) continue;
    const id = typeof item.scenarioId === 'string' && item.scenarioId.trim() ? item.scenarioId : '';
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
