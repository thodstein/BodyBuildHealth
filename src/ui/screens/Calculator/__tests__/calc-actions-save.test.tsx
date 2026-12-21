/**
 * calc-actions-save.test.tsx — H1: «Сохранить» в калькуляторе пишет не только
 * состав, но и мини-calcResult (риск до/после, статус, покрытие), который
 * читает избранное (`SupportFavoritesView` / `SupportManualPicker`).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { CalcMapperCard } from '../Calc.mapper';
import { DEFAULT_STATE, normalizeCalculatorState } from '../Calc.types';
import { runSupportUnified } from '../../../../engines/support-plan';

const state = normalizeCalculatorState({ ...DEFAULT_STATE });

function makePlanResult() {
  const base = runSupportUnified(state);
  return {
    ...base,
    overallRiskBefore: 48,
    overallRiskAfter: 31,
    mechanismCoverage: { covered: 7, total: 10, percent: 70 },
    riskStatus: 'partial' as const,
    unmodeledDrugs: ['unknown_drug_xyz'],
    derivedSupport: ['omega3'],
  };
}

describe('CalcActions «Сохранить» → he_saved_calc_results', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('пишет calcResult с риском/статусом/покрытием из planResult', () => {
    const { container } = render(
      React.createElement(CalcMapperCard, {
        state,
        planResult: makePlanResult() as never,
        onApply: () => {},
      } as never),
    );
    const saveBtn = container.querySelectorAll('[data-sup-io="calc-action"]')[0] as HTMLElement;
    expect(saveBtn).toBeTruthy();
    fireEvent.click(saveBtn);

    const stored = JSON.parse(localStorage.getItem('he_saved_calc_results') || '[]');
    expect(stored).toHaveLength(1);
    const record = stored[0];
    expect(record.type).toBe('calc');
    expect(record.supportLevel).toBeTruthy();
    expect(Array.isArray(record.subs)).toBe(true);
    expect(record.calcResult).toMatchObject({
      riskBeforeSupport: 48,
      riskAfterSupport: 31,
      supportScore: 69,
      mechanismCoverage: { covered: 7, total: 10, percent: 70 },
      riskStatus: 'partial',
      unmodeledDrugs: ['unknown_drug_xyz'],
      derivedSupport: ['omega3'],
    });
    expect(typeof record.calcResult.timestamp).toBe('string');
  });

  it('без planResult сохраняет состав как раньше и не падает', () => {
    const { container } = render(React.createElement(CalcMapperCard, { state, onApply: () => {} } as never));
    const saveBtn = container.querySelectorAll('[data-sup-io="calc-action"]')[0] as HTMLElement;
    fireEvent.click(saveBtn);
    const stored = JSON.parse(localStorage.getItem('he_saved_calc_results') || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].calcResult).toBeUndefined();
    expect(Array.isArray(stored[0].subs)).toBe(true);
  });
});
