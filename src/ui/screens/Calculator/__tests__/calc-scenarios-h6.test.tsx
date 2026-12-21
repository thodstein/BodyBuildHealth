/**
 * calc-scenarios-h6.test.tsx — H6: переименование сценария, сравнение двух
 * сохранённых сценариев A↔B и копирование Δ.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CalcScenariosCard } from '../CalcScenariosCard';
import { DEFAULT_STATE, normalizeCalculatorState } from '../Calc.types';
import { SUPPORT_SCENARIOS_KEY } from '../../../../engines/support-plan/scenarios';

const state = normalizeCalculatorState({ ...DEFAULT_STATE });

function seedTwo() {
  localStorage.setItem(
    SUPPORT_SCENARIOS_KEY,
    JSON.stringify([
      {
        id: 'sc_a',
        name: 'Сценарий A',
        savedAt: 1_700_000_000_000,
        courseWeek: 12,
        state: {
          ...DEFAULT_STATE,
          profile: { ...DEFAULT_STATE.profile, weight: 80 },
          pharma: { ...DEFAULT_STATE.pharma, phase: 'course' },
        },
      },
      {
        id: 'sc_b',
        name: 'Сценарий B',
        savedAt: 1_700_000_001_000,
        courseWeek: 12,
        state: {
          ...DEFAULT_STATE,
          profile: { ...DEFAULT_STATE.profile, weight: 93 },
          pharma: { ...DEFAULT_STATE.pharma, phase: 'pct' },
        },
      },
    ]),
  );
}

describe('CalcScenariosCard H6: rename / compare A↔B / copy Δ', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('переименовывает сценарий через inline-редактор и сохраняет в localStorage', async () => {
    seedTwo();
    const { container } = render(<CalcScenariosCard state={state} courseWeek={12} onLoadState={() => {}} />);
    fireEvent.click(container.querySelector('[data-scenario-id="sc_a"] [data-scenario-action="rename"]')!);
    const input = container.querySelector('[data-scenario-rename-input]') as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: 'Курс до анализов' } });
    fireEvent.click(container.querySelector('[data-scenario-action="rename-save"]')!);

    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem(SUPPORT_SCENARIOS_KEY) || '[]');
      expect(stored.find((s: any) => s.id === 'sc_a')?.name).toBe('Курс до анализов');
    });
    expect(container.textContent).toContain('Курс до анализов');
    expect(await screen.findByText('Имя сценария обновлено')).toBeTruthy();
  });

  it('режим A↔B сравнивает два сохранённых сценария и копирует Δ', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    seedTwo();
    const { container } = render(<CalcScenariosCard state={state} courseWeek={12} onLoadState={() => {}} />);
    fireEvent.click(container.querySelector('[data-scenario-action="toggle-pair-mode"]')!);
    expect(container.querySelector('[data-scenario-pair-hint]')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-scenario-id="sc_a"] [data-scenario-action="compare"]')!);
    fireEvent.click(container.querySelector('[data-scenario-id="sc_b"] [data-scenario-action="compare"]')!);

    const diff = await waitFor(() => {
      const el = container.querySelector('[data-scenario-diff]') as HTMLElement;
      expect(el).toBeTruthy();
      return el;
    });
    expect(diff.textContent).toContain('Δ «Сценарий A» → «Сценарий B»');
    expect(diff.textContent).toContain('Фаза: Курс → ПКТ');
    expect(diff.textContent).toContain('Вес: 80 → 93 кг');

    fireEvent.click(container.querySelector('[data-scenario-action="copy-diff"]')!);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain('Δ «Сценарий A» → «Сценарий B»');
    expect(copied).toContain('Вес: 80 → 93 кг');
    expect(copied).toContain('не медицинская рекомендация');
  });

  it('при одном сценарии A↔B не включается и честно просит второй', async () => {
    localStorage.setItem(
      SUPPORT_SCENARIOS_KEY,
      JSON.stringify([
        {
          id: 'sc_one',
          name: 'Один',
          savedAt: 1_700_000_000_000,
          state: { profile: { weight: 80 }, pharma: { phase: 'course' } },
        },
      ]),
    );
    const { container } = render(<CalcScenariosCard state={state} courseWeek={12} onLoadState={() => {}} />);
    fireEvent.click(container.querySelector('[data-scenario-action="toggle-pair-mode"]')!);
    expect(container.querySelector('[data-scenario-pair-hint]')).toBeNull();
    expect(await screen.findByText(/Сохраните два сценария/)).toBeTruthy();
  });
});
