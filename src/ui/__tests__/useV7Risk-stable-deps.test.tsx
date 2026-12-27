/**
 * useV7Risk-stable-deps.test.tsx — guard P2: getNoLabsSystems() возвращает
 * новый массив каждый вызов, и он стоял в useMemo-deps → весь V7-расчёт
 * (включая Монте-Карло) пересчитывался на каждый рендер. Теперь зависимости
 * держат стабильный ключ/мемоизированный массив.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { useV7Risk, noLabSystemsStableKey } from '../hooks/useV7Risk';

const mockState = vi.hoisted(() => {
  const linked = {
    profile: {
      id: 'p1',
      settings: { nutrition: { currentSupplements: [] }, system: {}, personal: {} },
    },
    labs: [],
    course: [],
    supportCoverage: {},
    activeDrugs: {},
  };
  return {
    linked,
    systems: ['hepatic', 'cardio'] as string[],
    runCalls: 0,
  };
});

vi.mock('../../core/data-link', () => ({
  useDataLink: () => mockState.linked,
}));

vi.mock('../screens/LabsScreen', () => ({
  getGlobalNoLabs: () => false,
  // Каждый вызов — свежий массив (как в реальном getNoLabsSystems).
  getNoLabsSystems: () => [...mockState.systems],
}));

vi.mock('../../engines/risk-engine-v7', () => ({
  runV7Simulation: (input: unknown) => {
    mockState.runCalls++;
    return { legacyResult: null, input };
  },
}));

afterEach(() => {
  cleanup();
  mockState.runCalls = 0;
  mockState.systems = ['hepatic', 'cardio'];
});

describe('useV7Risk: стабильные зависимости useMemo', () => {
  it('noLabSystemsStableKey не зависит от порядка и различает состав', () => {
    expect(noLabSystemsStableKey(['hepatic', 'cardio'])).toBe(noLabSystemsStableKey(['cardio', 'hepatic']));
    expect(noLabSystemsStableKey(['hepatic'])).not.toBe(noLabSystemsStableKey(['cardio']));
    expect(noLabSystemsStableKey(null)).toBe('');
  });

  it('повторный рендер с тем же составом систем не пересчитывает V7', () => {
    const { rerender } = renderHook(() => useV7Risk());
    expect(mockState.runCalls).toBe(1);
    rerender();
    rerender();
    expect(mockState.runCalls).toBe(1);
  });

  it('изменение состава систем пересчитывает V7', () => {
    const { rerender } = renderHook(() => useV7Risk());
    expect(mockState.runCalls).toBe(1);
    mockState.systems = ['renal'];
    rerender();
    expect(mockState.runCalls).toBe(2);
  });
});
