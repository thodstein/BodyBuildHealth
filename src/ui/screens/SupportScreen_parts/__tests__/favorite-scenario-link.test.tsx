/**
 * favorite-scenario-link.test.tsx — H6: сценарий из избранного показывает имя
 * сценария и кладёт полный снимок в одноразовую очередь загрузки для AutoCalculator.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { SupportFavoritesView } from '../SupportFavoritesView';
import { DEFAULT_STATE } from '../../Calculator/Calc.types';
import { PENDING_SCENARIO_LOAD_KEY } from '../../../../engines/support-plan/scenarios';

const noop = () => {};

function planMocks(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    catalogSubstances: [],
    favTab: 'calculator',
    setFavTab: noop,
    favSearch: '',
    setFavSearch: noop,
    favRefresh: 0,
    setFavRefresh: noop,
    SUPPORT_LEVELS: {},
    supportLevel: 'mid',
    calcSupport: noop,
    setPlanSaved: noop,
    planSubTab: 'active',
    setPlanSubTab: noop,
    archivedPlans: [],
    setArchivedPlans: noop,
    expandedArchiveId: null,
    setExpandedArchiveId: noop,
    cartItems: [],
    setCartItems: noop,
    setCalcResult: noop,
    setCalcDone: noop,
    setSupportLevel: noop,
    setCourseWeekState: noop,
    setBoostEnabled: noop,
    setJointMode: noop,
    setEnhancedSubs: noop,
    setMyPlansRefresh: noop,
    reportGenerated: false,
    setReportGenerated: noop,
    mixGoals: [],
    setMixGoals: noop,
    mixWorkoutType: 'moderate',
    setMixWorkoutType: noop,
    mixTimeOfDay: 'morning',
    setMixTimeOfDay: noop,
    setSection: noop,
    setTab: noop,
    setSupportView: noop,
    setCalcView: noop,
    setGenTab: noop,
    linked: {},
    jointMode: false,
    boostEnabled: false,
    setShowModal: noop,
    effectiveLevel: { subs: [], dosages: {} },
    enhancedSubs: [],
    showToast: noop,
    ...over,
  };
}

describe('favorite-scenario-link', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  it('сохранённый сценарий показывает «🗂 Сценарий», загрузка кладёт полный снимок в очередь', () => {
    const scenarioState = {
      ...DEFAULT_STATE,
      profile: { ...DEFAULT_STATE.profile, weight: 93 },
      pharma: { ...DEFAULT_STATE.pharma, phase: 'pct' },
    };
    localStorage.setItem(
      'he_saved_calc_results',
      JSON.stringify([
        {
          id: 'calc_scenario_sc_old',
          type: 'calc',
          source: 'scenario',
          scenarioId: 'sc_old',
          scenarioName: 'ПКТ · 93 кг',
          timestamp: 1_700_000_000_000,
          courseWeek: 8,
          subs: ['omega3'],
          enhancedSubs: ['omega3'],
          state: scenarioState,
          calcResult: {
            riskBeforeSupport: 48,
            riskAfterSupport: 31,
            supportScore: 69,
            riskStatus: 'partial',
            timestamp: '2026-12-21T00:00:00.000Z',
          },
        },
      ]),
    );
    const setSection = vi.fn();
    const setTab = vi.fn();
    const setGenTab = vi.fn();
    const setCalcView = vi.fn();
    const setSupportView = vi.fn();
    const setPlanSaved = vi.fn();
    const { container, getByText } = render(
      <SupportFavoritesView
        s={planMocks({ setSection, setTab, setGenTab, setCalcView, setSupportView, setPlanSaved })}
      />,
    );
    expect(container.querySelector('[data-favorite-scenario]')?.textContent).toContain('ПКТ · 93 кг');
    const loadBtn = container.querySelector('[data-favorite-load="scenario"]') as HTMLElement;
    expect(loadBtn).toBeTruthy();
    fireEvent.click(loadBtn);
    expect(setSection).toHaveBeenCalledWith('generator');
    expect(setTab).toHaveBeenCalledWith('calculator');
    expect(setGenTab).toHaveBeenCalledWith('calculator');
    expect(setCalcView).toHaveBeenCalledWith('calculator');
    expect(setSupportView).toHaveBeenCalledWith('calc');
    const pending = JSON.parse(localStorage.getItem(PENDING_SCENARIO_LOAD_KEY) || 'null');
    expect(pending?.name).toBe('ПКТ · 93 кг');
    expect(pending?.courseWeek).toBe(8);
    expect(pending?.state?.profile?.weight).toBe(93);
    expect(pending?.state?.pharma?.phase).toBe('pct');
    expect(setPlanSaved).toHaveBeenCalledWith('✅ Сценарий «ПКТ · 93 кг» загружается в калькулятор');
  });

  it('обычная запись калькулятора без сценария работает по-старому (очередь не пишется)', () => {
    localStorage.setItem(
      'he_saved_calc_results',
      JSON.stringify([
        {
          id: 'calc_1',
          type: 'calc',
          timestamp: 1_700_000_000_000,
          supportLevel: 'medium',
          subs: ['omega3'],
          calcResult: { riskBeforeSupport: 48, riskAfterSupport: 31, supportScore: 69, riskStatus: 'ok' },
        },
      ]),
    );
    const setPlanSaved = vi.fn();
    const { container } = render(<SupportFavoritesView s={planMocks({ setPlanSaved })} />);
    expect(container.querySelector('[data-favorite-scenario]')).toBeNull();
    fireEvent.click(container.querySelector('[data-favorite-load="calc"]')!);
    expect(localStorage.getItem(PENDING_SCENARIO_LOAD_KEY)).toBeNull();
    expect(setPlanSaved).toHaveBeenCalledWith('✅ Загружено 1 веществ — нажмите «Рассчитать поддержку»');
  });
});
