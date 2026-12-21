/**
 * calc-scenarios-h6-export.test.tsx — H6-остаток: Δ «Врачу»/PDF и сохранение
 * сценария в избранное (со ссылкой scenarioId и полным снимком state).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { CalcScenariosCard } from '../CalcScenariosCard';
import { AutoCalculator } from '../AutoCalculator';
import { DEFAULT_STATE, normalizeCalculatorState } from '../Calc.types';
import {
  clearSupportSummaryCache,
  getSupportSummaryCacheStats,
  SUPPORT_SCENARIOS_KEY,
  PENDING_SCENARIO_LOAD_KEY,
  writePendingScenarioLoad,
} from '../../../../engines/support-plan/scenarios';
import {
  SUPPORT_FAVORITES_KEY,
  type ScenarioFavoriteRecord,
} from '../../../../engines/support-plan/scenario-favorites';
import { saveSupportScenario } from '../../../../engines/support-plan/scenarios';

const currentState = normalizeCalculatorState({ ...DEFAULT_STATE });

function seedScenario(weight = 93, phase: 'pct' | 'course' = 'pct', name = 'Старый сценарий') {
  localStorage.setItem(
    SUPPORT_SCENARIOS_KEY,
    JSON.stringify([
      {
        id: 'sc_old',
        name,
        savedAt: 1_700_000_000_000,
        courseWeek: 8,
        state: {
          ...DEFAULT_STATE,
          profile: { ...DEFAULT_STATE.profile, weight },
          pharma: { ...DEFAULT_STATE.pharma, phase },
        },
      },
    ]),
  );
}

describe('H6: экспорт Δ «Врачу»/PDF и избранное', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('«📄 Врачу» копирует отчёт с шапкой, а «🖨 PDF» открывает печатное окно', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const fakeWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      focus: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakeWin as any);
    seedScenario();
    const { container } = render(<CalcScenariosCard state={currentState} courseWeek={12} onLoadState={() => {}} />);
    fireEvent.click(container.querySelector('[data-scenario-action="compare"]')!);
    await waitFor(() => expect(container.querySelector('[data-scenario-diff]')).toBeTruthy());

    fireEvent.click(container.querySelector('[data-scenario-action="doctor-diff"]')!);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain('ОТЧЁТ ДЛЯ ВРАЧА — СРАВНЕНИЕ СЦЕНАРИЕВ РАСЧЁТА ПОДДЕРЖКИ');
    expect(copied).toContain('Δ «Старый сценарий» → «текущий расчёт»');
    expect(copied).toContain('не медицинская рекомендация');

    fireEvent.click(container.querySelector('[data-scenario-action="pdf-diff"]')!);
    expect(openSpy).toHaveBeenCalledTimes(1);
    const html = fakeWin.document.write.mock.calls[0][0] as string;
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Сравнение сценариев расчёта поддержки');
    expect(html).toContain('Δ «Старый сценарий» → «текущий расчёт»');
    await waitFor(() => expect(fakeWin.print).toHaveBeenCalledTimes(1), { timeout: 1500 });
  });

  it('заблокированное окно печати → честное сообщение, без падения', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    seedScenario();
    const { container } = render(<CalcScenariosCard state={currentState} courseWeek={12} onLoadState={() => {}} />);
    fireEvent.click(container.querySelector('[data-scenario-action="compare"]')!);
    await waitFor(() => expect(container.querySelector('[data-scenario-diff]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-scenario-action="pdf-diff"]')!);
    expect(await screen.findByText(/разрешите всплывающие окна/i)).toBeTruthy();
  });

  it('«💾 В избранное» пишет calcResult + scenarioId + state и помечает кнопку', async () => {
    seedScenario(93, 'pct', 'ПКТ · 93 кг');
    const { container } = render(<CalcScenariosCard state={currentState} courseWeek={12} onLoadState={() => {}} />);
    const favBtn = container.querySelector(
      '[data-scenario-id="sc_old"] [data-scenario-action="save-favorite"]',
    ) as HTMLElement;
    expect(favBtn).toBeTruthy();
    expect(favBtn.getAttribute('data-scenario-favorite')).toBe('0');
    fireEvent.click(favBtn);
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(SUPPORT_FAVORITES_KEY) || '[]') as ScenarioFavoriteRecord[];
      expect(stored).toHaveLength(1);
      expect(stored[0].scenarioId).toBe('sc_old');
      expect(stored[0].scenarioName).toBe('ПКТ · 93 кг');
      expect(stored[0].calcResult.riskAfterSupport).toBeGreaterThanOrEqual(0);
      expect(stored[0].calcResult.supportScore).toBe(Math.round(100 - stored[0].calcResult.riskAfterSupport));
      expect((stored[0].state.profile as { weight: number }).weight).toBe(93);
      expect(stored[0].subs.length).toBeGreaterThan(0);
    });
    await waitFor(() =>
      expect(
        container
          .querySelector('[data-scenario-id="sc_old"] [data-scenario-action="save-favorite"]')
          ?.getAttribute('data-scenario-favorite'),
      ).toBe('1'),
    );
    expect(await screen.findByText('Сценарий сохранён в избранное')).toBeTruthy();
  });
});

describe('H12: прогрев кэша Δ в простое (CalcScenariosCard)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearSupportSummaryCache();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('в простое прогревает текущий и сохранённый сценарий — Δ Сравнить попадает в кэш', async () => {
    seedScenario(93, 'pct', 'ПКТ · 93 кг');
    const { container } = render(<CalcScenariosCard state={currentState} courseWeek={12} onLoadState={() => {}} />);
    await waitFor(
      () => {
        const st = getSupportSummaryCacheStats();
        expect(st.size).toBeGreaterThanOrEqual(2);
        expect(st.misses).toBeGreaterThanOrEqual(2);
      },
      { timeout: 2500 },
    );
    const before = getSupportSummaryCacheStats();
    fireEvent.click(container.querySelector('[data-scenario-action="compare"]')!);
    await waitFor(() => expect(container.querySelector('[data-scenario-diff]')).toBeTruthy());
    const after = getSupportSummaryCacheStats();
    // Δ взял обе сводки из кэша — новых miss нет
    expect(after.misses).toBe(before.misses);
    expect(after.hits).toBeGreaterThanOrEqual(before.hits + 2);
  });
});

describe('H6: загрузка сценария из избранного в AutoCalculator', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('очередь из избранного (pending snapshot) восстанавливает вес/фазу при монтировании', async () => {
    const storage = {
      data: new Map<string, string>(),
      getItem(k: string) {
        return this.data.has(k) ? this.data.get(k)! : null;
      },
      setItem(k: string, v: string) {
        this.data.set(k, v);
      },
    };
    const saved = saveSupportScenario(
      {
        state: {
          ...DEFAULT_STATE,
          profile: { ...DEFAULT_STATE.profile, weight: 97 },
          pharma: { ...DEFAULT_STATE.pharma, phase: 'pct' },
        },
        courseWeek: 8,
        name: 'Из избранного',
        now: 1_700_000_000_000,
      },
      storage as any,
    );
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const ok = writePendingScenarioLoad({
      state: saved.scenario.state,
      courseWeek: saved.scenario.courseWeek,
      name: saved.scenario.name,
    });
    expect(ok).toBe(true);
    expect(localStorage.getItem(PENDING_SCENARIO_LOAD_KEY)).toBeTruthy();

    const { container } = render(
      React.createElement(AutoCalculator, { embedded: true, courseWeek: 8, onApply: () => {} }),
    );
    expect(localStorage.getItem(PENDING_SCENARIO_LOAD_KEY)).toBeFalsy();
    // сохраняем текущий сценарий — в снимке должен быть вес/фаза из очереди
    fireEvent.click(container.querySelector('[data-scenario-action="save"]') as HTMLElement);
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(SUPPORT_SCENARIOS_KEY) || '[]');
      const mine = stored.find((s: any) => s.name.startsWith('ПКТ'));
      expect(mine).toBeTruthy();
      expect((mine.state.profile as { weight: number }).weight).toBe(97);
      expect((mine.state.pharma as { phase: string }).phase).toBe('pct');
    });
  });
});
