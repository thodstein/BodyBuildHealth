import { describe, expect, it } from 'vitest';
import {
  clearSupportScenarios,
  compareSupportScenarios,
  deleteSupportScenario,
  effectiveScenarioWeek,
  MAX_SUPPORT_SCENARIOS,
  readSupportScenarios,
  renameSupportScenario,
  saveSupportScenario,
  SUPPORT_SCENARIOS_KEY,
  summarizeSupportState,
  type ScenarioStorage,
  type SupportScenarioSummary,
} from '../scenarios';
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

function stateWithAas(ids: string[], weight = 80) {
  return {
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, weight },
    pharma: {
      ...DEFAULT_STATE.pharma,
      phase: 'course' as const,
      aas: ids.map((id) => ({ id, doseMgWeek: 500, weeks: 12 })),
    },
  } as CalculatorState;
}

const summary = (over: Partial<SupportScenarioSummary> = {}): SupportScenarioSummary => ({
  phase: 'course',
  courseWeek: 12,
  weight: 80,
  age: 30,
  sex: 'male',
  riskBefore: 50,
  riskAfter: 30,
  riskStatus: 'ok',
  items: [
    { id: 'a', name: 'A', dose: '100 мг' },
    { id: 'b', name: 'B', dose: '200 мг' },
  ],
  labDate: '2026-01-01',
  protocolWarningsCount: 0,
  ...over,
});

describe('support scenarios storage', () => {
  it('читает пустое/битое хранилище как [] и не падает', () => {
    expect(readSupportScenarios(memoryStorage())).toEqual([]);
    const broken = memoryStorage();
    broken.data.set(SUPPORT_SCENARIOS_KEY, '{not json');
    expect(readSupportScenarios(broken)).toEqual([]);
    broken.data.set(SUPPORT_SCENARIOS_KEY, JSON.stringify({ not: 'array' }));
    expect(readSupportScenarios(broken)).toEqual([]);
  });

  it('сохраняет снимок состояния, клонирует его и не мутирует при последующих изменениях', () => {
    const storage = memoryStorage();
    const inputState = stateWithAas(['test_enan']);
    const res = saveSupportScenario({ state: inputState, courseWeek: 12, name: 'Курс', now: 1_000 }, storage);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.scenario.name).toBe('Курс');
    expect(res.scenario.savedAt).toBe(1_000);
    expect(readSupportScenarios(storage)).toHaveLength(1);
    // изменение исходного объекта после сохранения не должно менять снимок
    (inputState.profile as { weight: number }).weight = 120;
    const stored = readSupportScenarios(storage)[0];
    expect((stored.state.profile as { weight: number }).weight).toBe(80);
    // снимок пригоден для пересчёта
    const summaryOut = summarizeSupportState(stored.state as unknown as CalculatorState, stored.courseWeek);
    expect(summaryOut.items.length).toBeGreaterThan(0);
  });

  it(`лимит ${MAX_SUPPORT_SCENARIOS}: не вытесняет старые молча`, () => {
    const storage = memoryStorage();
    for (let i = 0; i < MAX_SUPPORT_SCENARIOS; i++) {
      const res = saveSupportScenario({ state: stateWithAas([]), now: 1_000 + i }, storage);
      expect(res.ok).toBe(true);
    }
    const sixth = saveSupportScenario({ state: stateWithAas([]), now: 9_000 }, storage);
    expect(sixth.ok).toBe(false);
    if (!sixth.ok) expect(sixth.reason).toBe('limit');
    expect(readSupportScenarios(storage)).toHaveLength(MAX_SUPPORT_SCENARIOS);
  });

  it('удаляет, переименовывает и очищает сценарии', () => {
    const storage = memoryStorage();
    const res = saveSupportScenario({ state: stateWithAas([]), now: 2_000, name: 'Первый' }, storage);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const renamed = renameSupportScenario(res.scenario.id, '  Новое имя  ', storage);
    expect(renamed[0].name).toBe('Новое имя');
    expect(deleteSupportScenario('нет-такого', storage)).toHaveLength(1);
    expect(deleteSupportScenario(res.scenario.id, storage)).toHaveLength(0);
    saveSupportScenario({ state: stateWithAas([]), now: 3_000 }, storage);
    expect(clearSupportScenarios(storage)).toEqual([]);
    expect(readSupportScenarios(storage)).toEqual([]);
  });

  it('отклоняет не-объект состояния и битое хранилище', () => {
    const storage = memoryStorage();
    expect(saveSupportScenario({ state: 'oops', now: 1 }, storage).ok).toBe(false);
    expect(saveSupportScenario({ state: 42, now: 1 }, storage).ok).toBe(false);
    const throwing: ScenarioStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    const res = saveSupportScenario({ state: stateWithAas([]), now: 1 }, throwing);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('storage');
  });
});

describe('support scenarios summarize + diff', () => {
  it('effectiveScenarioWeek повторяет правило AutoCalculator', () => {
    expect(effectiveScenarioWeek(stateWithAas([]))).toBe(6);
    const twelve = stateWithAas(['test_enan']);
    expect(effectiveScenarioWeek(twelve)).toBe(12);
    expect(effectiveScenarioWeek({ ...twelve, goals: { ...twelve.goals, cycleWeeks: 10 } })).toBe(10);
  });

  it('summarizeSupportState берёт риск/состав/дозы из runSupportUnified', () => {
    const state = stateWithAas(['test_enan']);
    const out = summarizeSupportState(state, 12);
    expect(out.phase).toBe('course');
    expect(out.courseWeek).toBe(12);
    expect(out.weight).toBe(80);
    expect(out.riskBefore).toBeGreaterThanOrEqual(0);
    expect(out.riskAfter).toBeGreaterThanOrEqual(0);
    expect(out.items.some((i) => i.id === 'magnesium')).toBe(true);
    expect(out.items.every((i) => i.id && i.name)).toBe(true);
  });

  it('compareSupportScenarios показывает добавленные, убранные, дозы, риск и входы', () => {
    const base = summary();
    const next = summary({
      phase: 'pct',
      weight: 90,
      riskBefore: 40,
      riskAfter: 20,
      items: [
        { id: 'a', name: 'A', dose: '150 мг' },
        { id: 'c', name: 'C', dose: '50 мг' },
      ],
      labDate: '2026-02-01',
    });
    const diff = compareSupportScenarios(base, next);
    expect(diff.added.map((i) => i.id)).toEqual(['c']);
    expect(diff.removed.map((i) => i.id)).toEqual(['b']);
    expect(diff.doseChanges).toEqual([{ id: 'a', name: 'A', from: '100 мг', to: '150 мг' }]);
    expect(diff.riskBeforeDelta).toBe(-10);
    expect(diff.riskAfterDelta).toBe(-10);
    expect(diff.baseCount).toBe(2);
    expect(diff.nextCount).toBe(2);
    expect(diff.phaseChanged).toBe(true);
    expect(diff.weightChanged).toBe(true);
    expect(diff.labDateChanged).toBe(true);
    expect(diff.identical).toBe(false);
  });

  it('compareSupportScenarios: одинаковые сценарии дают identical=true', () => {
    const diff = compareSupportScenarios(summary(), summary());
    expect(diff.identical).toBe(true);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.doseChanges).toEqual([]);
    expect(diff.riskBeforeDelta).toBe(0);
    expect(diff.riskAfterDelta).toBe(0);
  });

  it('реальный diff: смена веса меняет дозу магния, смена фазы видна', () => {
    const a = summarizeSupportState(stateWithAas(['test_enan'], 80), 12);
    const b = summarizeSupportState(stateWithAas(['test_enan'], 100), 12);
    const diff = compareSupportScenarios(a, b);
    expect(diff.weightChanged).toBe(true);
    expect(diff.doseChanges.some((c) => c.id === 'magnesium')).toBe(true);
    const pct = summarizeSupportState(
      { ...stateWithAas(['test_enan'], 80), pharma: { ...stateWithAas(['test_enan']).pharma, phase: 'pct' } },
      12,
    );
    expect(compareSupportScenarios(a, pct).phaseChanged).toBe(true);
  });
});
