/**
 * scenario-favorites.test.ts — H6: сценарий → избранное с мини-calcResult,
 * ссылкой scenarioId/scenarioName и полным снимком state.
 */
import { describe, expect, it } from 'vitest';
import {
  listScenarioFavoriteIds,
  saveScenarioToFavorites,
  SUPPORT_FAVORITES_KEY,
  type ScenarioFavoriteRecord,
} from '../scenario-favorites';
import { saveSupportScenario, summarizeSupportState, type ScenarioStorage } from '../scenarios';
import type { CalculatorState } from '../types';
import { DEFAULT_STATE } from '../../../ui/screens/Calculator/Calc.types';

function memoryStorage(): ScenarioStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

const state = (): CalculatorState =>
  ({
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, weight: 82 },
    pharma: {
      ...DEFAULT_STATE.pharma,
      phase: 'course',
      aas: [{ id: 'test_enan', doseMgWeek: 500, weeks: 12 }],
    },
  }) as CalculatorState;

describe('saveScenarioToFavorites', () => {
  it('пишет запись избранного с calcResult, scenarioId/Name и полным state', () => {
    const storage = memoryStorage();
    const s = state();
    const saved = saveSupportScenario({ state: s, courseWeek: 12, name: 'Курс · 82 кг', now: 1_000 }, storage);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const summary = summarizeSupportState(s, 12);
    const res = saveScenarioToFavorites(saved.scenario.id, storage, 2_000);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.updated).toBe(false);
    expect(res.record.scenarioId).toBe(saved.scenario.id);
    expect(res.record.scenarioName).toBe('Курс · 82 кг');
    expect(res.record.calcResult.riskBeforeSupport).toBe(summary.riskBefore);
    expect(res.record.calcResult.riskAfterSupport).toBe(summary.riskAfter);
    expect(res.record.calcResult.supportScore).toBe(Math.round(100 - summary.riskAfter));
    expect(res.record.calcResult.riskStatus).toBe(summary.riskStatus);
    expect(res.record.subs).toEqual(summary.items.map((i) => i.id));
    expect((res.record.state.profile as { weight: number }).weight).toBe(82);
    const stored = JSON.parse(storage.data.get(SUPPORT_FAVORITES_KEY) || '[]') as ScenarioFavoriteRecord[];
    expect(stored).toHaveLength(1);
    expect(stored[0].scenarioId).toBe(saved.scenario.id);
    expect(listScenarioFavoriteIds(storage)).toEqual([saved.scenario.id]);
  });

  it('повторное сохранение того же сценария обновляет запись, а не дублирует', () => {
    const storage = memoryStorage();
    const saved = saveSupportScenario({ state: state(), courseWeek: 12, name: 'A', now: 1_000 }, storage);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    saveScenarioToFavorites(saved.scenario.id, storage, 2_000);
    const again = saveScenarioToFavorites(saved.scenario.id, storage, 3_000);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.updated).toBe(true);
    const stored = JSON.parse(storage.data.get(SUPPORT_FAVORITES_KEY) || '[]') as ScenarioFavoriteRecord[];
    expect(stored).toHaveLength(1);
    expect(stored[0].timestamp).toBe(3_000);
  });

  it('неизвестный сценарий → not_found, недоступное хранилище → storage', () => {
    const storage = memoryStorage();
    expect(saveScenarioToFavorites('нет-такого', storage)).toEqual({ ok: false, reason: 'not_found' });
    expect(saveScenarioToFavorites('x', null)).toEqual({ ok: false, reason: 'storage' });
    const broken: ScenarioStorage = {
      getItem: () => JSON.stringify(JSON.parse(storage.data.get('he_support_scenarios_v1') || '[]')),
      setItem: () => {
        throw new Error('quota');
      },
    };
    const saved = saveSupportScenario({ state: state(), now: 1_000 }, storage);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    broken.getItem = (k) => (k === 'he_support_scenarios_v1' ? storage.getItem('he_support_scenarios_v1') : null);
    expect(saveScenarioToFavorites(saved.scenario.id, broken)).toEqual({ ok: false, reason: 'storage' });
  });
});
