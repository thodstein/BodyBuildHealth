/**
 * support-scenarios-wave-d.test.ts — H12: кэш сводок сценариев Δ и H6-связка
 * одноразовой загрузки сценария из избранного.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildSupportSummaryCacheKey,
  clearSupportSummaryCache,
  consumePendingScenarioLoad,
  getSupportSummaryCacheStats,
  PENDING_SCENARIO_LOAD_KEY,
  summarizeSupportState,
  SUPPORT_SUMMARY_CACHE_MAX,
  warmSupportSummary,
  writePendingScenarioLoad,
  type ScenarioStorage,
} from '../scenarios';
import type { CalculatorState } from '../types';
import { DEFAULT_STATE } from '../../../ui/screens/Calculator/Calc.types';

function memoryStorage(): ScenarioStorage & { data: Map<string, string>; removeItem(k: string): void } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

function stateWith(over: Record<string, unknown> = {}): CalculatorState {
  return {
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, weight: 80 },
    pharma: {
      ...DEFAULT_STATE.pharma,
      phase: 'course',
      aas: [{ id: 'test_enan', doseMgWeek: 500, weeks: 12 }],
    },
    ...over,
  } as CalculatorState;
}

describe('H12: кэш summarizeSupportState по хэшу состояния + контекста', () => {
  beforeEach(() => {
    localStorage.clear();
    clearSupportSummaryCache();
  });

  it('повторная сводка того же состояния берётся из кэша, меняется состояние — новый расчёт', () => {
    const s1 = stateWith();
    const a = summarizeSupportState(s1, 12);
    expect(getSupportSummaryCacheStats().misses).toBe(1);
    const b = summarizeSupportState(stateWith(), 12);
    expect(getSupportSummaryCacheStats().hits).toBe(1);
    expect(b).toEqual(a);

    const s2 = stateWith({ profile: { ...DEFAULT_STATE.profile, weight: 95 } });
    summarizeSupportState(s2, 12);
    expect(getSupportSummaryCacheStats().misses).toBe(2);
    expect(getSupportSummaryCacheStats().size).toBe(2);
  });

  it('неделя курса входит в ключ кэша', () => {
    const s = stateWith();
    const k4 = buildSupportSummaryCacheKey(s, 4);
    const k12 = buildSupportSummaryCacheKey(s, 12);
    expect(k4).not.toBe(k12);
    summarizeSupportState(s, 4);
    summarizeSupportState(s, 12);
    expect(getSupportSummaryCacheStats().misses).toBe(2);
  });

  it('смена профиля в localStorage (препараты) сбрасывает ключ — нет stale', () => {
    const s = stateWith();
    summarizeSupportState(s, 12);
    expect(getSupportSummaryCacheStats().misses).toBe(1);
    summarizeSupportState(s, 12);
    expect(getSupportSummaryCacheStats().hits).toBe(1);
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ nutrition: { currentMedications: [{ id: 'warfarin', name: 'Варфарин' }] } }),
    );
    summarizeSupportState(s, 12);
    expect(getSupportSummaryCacheStats().misses).toBe(2);
  });

  it('размер кэша ограничен (LRU), повторное использование не растёт бесконечно', () => {
    for (let i = 0; i < SUPPORT_SUMMARY_CACHE_MAX + 4; i++) {
      summarizeSupportState(stateWith({ profile: { ...DEFAULT_STATE.profile, weight: 70 + i } }), 12);
    }
    const stats = getSupportSummaryCacheStats();
    expect(stats.size).toBeLessThanOrEqual(SUPPORT_SUMMARY_CACHE_MAX);
    expect(stats.misses).toBe(SUPPORT_SUMMARY_CACHE_MAX + 4);
  });

  it('кэшированный ответ быстрый (< 50 мс), первый расчёт — эталон движка', () => {
    const s = stateWith();
    summarizeSupportState(s, 12); // прогрев
    const t0 = performance.now();
    const out = summarizeSupportState(s, 12);
    const ms = performance.now() - t0;
    expect(out.items.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(50);
  });

  it('warmSupportSummary прогревает кэш для UI-idle и не бросает', () => {
    const s = stateWith();
    expect(warmSupportSummary(s, 12)).toBe(true);
    expect(getSupportSummaryCacheStats().misses).toBe(1);
    summarizeSupportState(s, 12);
    expect(getSupportSummaryCacheStats().hits).toBe(1);
    expect(warmSupportSummary(null as unknown as CalculatorState, 12)).toBe(false);
  });
});

describe('H6: одноразовая загрузка сценария из избранного', () => {
  it('записывает полный снимок и забирает его один раз', () => {
    const storage = memoryStorage();
    const state = stateWith({ profile: { ...DEFAULT_STATE.profile, weight: 93 } });
    expect(
      writePendingScenarioLoad({ state, courseWeek: 8, name: 'ПКТ · 93 кг', now: 1_700_000_000_000 }, storage),
    ).toBe(true);
    expect(storage.data.has(PENDING_SCENARIO_LOAD_KEY)).toBe(true);
    const first = consumePendingScenarioLoad(storage);
    expect(first?.name).toBe('ПКТ · 93 кг');
    expect(first?.courseWeek).toBe(8);
    expect((first?.state.profile as { weight: number }).weight).toBe(93);
    expect(consumePendingScenarioLoad(storage)).toBeNull();
  });

  it('битый JSON и отсутствие state → null, без падения', () => {
    const storage = memoryStorage();
    storage.setItem(PENDING_SCENARIO_LOAD_KEY, '{broken');
    expect(consumePendingScenarioLoad(storage)).toBeNull();
    storage.setItem(PENDING_SCENARIO_LOAD_KEY, JSON.stringify({ name: 'x' }));
    expect(consumePendingScenarioLoad(storage)).toBeNull();
    expect(writePendingScenarioLoad({ state: null }, storage)).toBe(false);
    expect(writePendingScenarioLoad({ state: { a: 1 } }, null)).toBe(false);
  });
});
