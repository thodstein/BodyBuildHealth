import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PLAN_DAY_SELECTED_EVENT,
  PLAN_DAY_SELECTION_KEY,
  clearPlanDaySelection,
  planDayWithSelection,
  readPlanDaySelection,
  selectedPlanDayFor,
  writePlanDaySelection,
} from '../plan-day-selection';

const ISO = '2026-11-28';

describe('plan-day-selection: выбор дня — один источник для плеера и виджетов', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('пишет и читает выбор на дату', () => {
    expect(writePlanDaySelection(ISO, 3, 1000)).toBe(3);
    expect(readPlanDaySelection()).toEqual({ date: ISO, dayIndex: 3, updatedAt: 1000 });
    expect(selectedPlanDayFor(ISO, 12)).toBe(3);
  });

  it('выбор другой даты не переезжает на сегодня', () => {
    writePlanDaySelection('2026-11-27', 2);
    expect(selectedPlanDayFor(ISO, 12)).toBeNull();
  });

  it('индекс вне плана не применяется: план мог укоротиться', () => {
    writePlanDaySelection(ISO, 9);
    expect(selectedPlanDayFor(ISO, 6)).toBeNull();
    // Сырой выбор не теряем — план может вернуться к прежней длине.
    expect(readPlanDaySelection()?.dayIndex).toBe(9);
  });

  it('битая запись/не-дата → null, а не «день 0»', () => {
    localStorage.setItem(PLAN_DAY_SELECTION_KEY, '{"date":"2026-13-99","dayIndex":1}');
    expect(readPlanDaySelection()).toBeNull();
    expect(selectedPlanDayFor(ISO, 12)).toBeNull();
    localStorage.setItem(PLAN_DAY_SELECTION_KEY, 'not-json');
    expect(readPlanDaySelection()).toBeNull();
  });

  it('отрицательный/дробный индекс нормализуется или отклоняется честно', () => {
    expect(writePlanDaySelection(ISO, -1)).toBeNull();
    expect(writePlanDaySelection(ISO, Number.NaN)).toBeNull();
    expect(writePlanDaySelection(ISO, 2.7)).toBe(2);
  });

  it('при недоступном хранилище возвращает null, а не врёт об успехе', () => {
    const real = globalThis.localStorage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(writePlanDaySelection(ISO, 1)).toBeNull();
      expect(readPlanDaySelection()).toBeNull();
    } finally {
      spy.mockRestore();
      expect(real).toBeTruthy();
    }
  });

  it('шлёт событие: открытый плеер/пульт перерисовываются без перезапуска', () => {
    const seen: string[] = [];
    const on = () => seen.push('selected');
    window.addEventListener(PLAN_DAY_SELECTED_EVENT, on);
    try {
      writePlanDaySelection(ISO, 1);
      clearPlanDaySelection();
      expect(seen).toHaveLength(2);
    } finally {
      window.removeEventListener(PLAN_DAY_SELECTED_EVENT, on);
    }
  });

  it('planDayWithSelection: выбор человека важнее расчёта, фолбэк клампится', () => {
    expect(planDayWithSelection(ISO, 8, 5)).toBe(5);
    writePlanDaySelection(ISO, 2);
    expect(planDayWithSelection(ISO, 8, 5)).toBe(2);
    expect(planDayWithSelection('2026-11-29', 8, 99)).toBe(7);
    expect(planDayWithSelection('2026-11-29', 8, -4)).toBe(0);
    expect(planDayWithSelection('2026-11-29', 0, 5)).toBe(0);
  });
});
