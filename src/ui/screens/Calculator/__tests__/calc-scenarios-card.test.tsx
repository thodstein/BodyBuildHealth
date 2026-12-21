/**
 * calc-scenarios-card.test.tsx — «🗂 Сценарии расчёта» главного калькулятора:
 * сохранение снимка, загрузка и Δ «было → стало» между сохранённым сценарием
 * и текущим расчётом.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { AutoCalculator } from '../AutoCalculator';
import { DEFAULT_STATE } from '../Calc.types';
import { SUPPORT_SCENARIOS_KEY } from '../../../../engines/support-plan/scenarios';

function seedScenario() {
  const savedState = {
    ...DEFAULT_STATE,
    profile: { ...DEFAULT_STATE.profile, weight: 93 },
    pharma: { ...DEFAULT_STATE.pharma, phase: 'pct' },
  };
  localStorage.setItem(
    SUPPORT_SCENARIOS_KEY,
    JSON.stringify([
      {
        id: 'sc_old',
        name: 'Старый сценарий',
        savedAt: 1_700_000_000_000,
        courseWeek: 8,
        state: savedState,
      },
    ]),
  );
}

describe('CalcScenariosCard в AutoCalculator', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('сохраняет сценарий и показывает его в списке со счётчиком', async () => {
    const { container } = render(
      React.createElement(AutoCalculator, { embedded: true, courseWeek: 6, onApply: () => {} }),
    );
    const save = container.querySelector('[data-scenario-action="save"]') as HTMLElement;
    expect(save).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(SUPPORT_SCENARIOS_KEY) || '[]');
      expect(stored).toHaveLength(1);
      expect(stored[0].state.profile.weight).toBe(80);
      expect(stored[0].name).toMatch(/Курс/);
    });
    expect(await screen.findByText(/Сохранено:/)).toBeTruthy();
    expect(container.querySelector('[data-scenario-count]')?.textContent).toContain('1 / 5');
    expect(container.querySelectorAll('[data-scenario-id]')).toHaveLength(1);
  });

  it('Δ с текущим показывает смену фазы и веса; загрузка восстанавливает снимок', async () => {
    seedScenario();
    const { container } = render(
      React.createElement(AutoCalculator, { embedded: true, courseWeek: 6, onApply: () => {} }),
    );
    const compareBtn = container.querySelector('[data-scenario-action="compare"]') as HTMLElement;
    expect(compareBtn).toBeTruthy();
    fireEvent.click(compareBtn);
    const diffBox = await waitFor(() => {
      const el = container.querySelector('[data-scenario-diff]') as HTMLElement;
      expect(el).toBeTruthy();
      return el;
    });
    expect(diffBox.textContent).toContain('Старый сценарий');
    expect(diffBox.textContent).toContain('Фаза: ПКТ → Курс');
    expect(diffBox.textContent).toContain('Вес: 93 → 80 кг');
    expect(diffBox.textContent).toContain('Риск до поддержки');

    const loadBtn = container.querySelector('[data-scenario-action="load"]') as HTMLElement;
    fireEvent.click(loadBtn);
    await waitFor(
      () => {
        const saved = JSON.parse(localStorage.getItem('he_autocalc_state') || '{}');
        expect(saved?.profile?.weight).toBe(93);
        expect(saved?.pharma?.phase).toBe('pct');
      },
      { timeout: 6000 },
    );
  });

  it('удаление сценария убирает его из списка и хранилища', async () => {
    seedScenario();
    const { container } = render(
      React.createElement(AutoCalculator, { embedded: true, courseWeek: 6, onApply: () => {} }),
    );
    const del = container.querySelector('[data-scenario-action="delete"]') as HTMLElement;
    expect(del).toBeTruthy();
    fireEvent.click(del);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(SUPPORT_SCENARIOS_KEY) || '[]')).toEqual([]);
    });
    expect(container.querySelectorAll('[data-scenario-id]')).toHaveLength(0);
  });
});
