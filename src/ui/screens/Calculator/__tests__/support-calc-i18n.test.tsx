/**
 * support-calc-i18n.test.tsx — H9: RU/EN для хаба «Точечные расчёты»,
 * карточки сценариев и переключателя режимов; RU — дефолт, переключение живое.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { SupportCalcToolsHub } from '../../SupportScreen_parts/SupportCalcToolsHub';
import { MedicalDisclaimer } from '../../SupportScreen_parts/MedicalDisclaimer';
import { CalcScenariosCard } from '../CalcScenariosCard';
import { CalcViewModeSwitch } from '../CalcViewModeSwitch';
import { setLocale, trCalc, trCalcT } from '../../support-calc-i18n';
import { DEFAULT_STATE, normalizeCalculatorState } from '../Calc.types';
import { SUPPORT_SCENARIOS_KEY } from '../../../../engines/support-plan/scenarios';

describe('support-calc-i18n', () => {
  beforeEach(() => {
    localStorage.clear();
    setLocale('ru');
  });
  afterEach(() => {
    cleanup();
    act(() => setLocale('ru'));
  });

  it('trCalc: RU по умолчанию, EN из словаря, неизвестная строка → RU-fallback', () => {
    expect(trCalc('ru', 'Точечные расчёты')).toBe('Точечные расчёты');
    expect(trCalc('en', 'Точечные расчёты')).toBe('Point calculators');
    expect(trCalc('en', 'Неизвестная строка')).toBe('Неизвестная строка');
    expect(trCalcT('en', 'Лимит {n} сценариев', { n: 5 })).toBe('Limit of 5 scenarios');
  });

  it('хаб «Точечные расчёты» переключает язык без перемонтирования', () => {
    const { container } = render(<SupportCalcToolsHub s={{}} />);
    expect(container.textContent).toContain('Точечные расчёты');
    expect(container.textContent).toContain('6 инструментов');
    expect(container.querySelector('[data-main-calc-handoff="1"]')?.textContent).toContain('Калькулятор поддержки');

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Point calculators');
    expect(container.textContent).toContain('6 tools · helper, not a second calculator');
    expect(container.querySelector('[data-main-calc-handoff="1"]')?.textContent).toContain('Support calculator');
    expect(container.textContent).toContain('Bioavailability');
    expect(container.textContent).toContain('Point helper: one question — one answer');

    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Точечные расчёты');
  });

  it('EN: MedicalDisclaimer и вложенный инструмент «Расчёт дозы» переводятся', () => {
    const disc = render(<MedicalDisclaimer compact />);
    expect(disc.container.textContent).toContain('Не назначение.');
    act(() => setLocale('en'));
    expect(disc.container.textContent).toContain('Not a prescription.');
    expect(disc.container.textContent).toContain('Reference calculation, not medical advice');

    const hub = render(<SupportCalcToolsHub s={{}} initialMode="dose" />);
    expect(hub.container.textContent).toContain('Focused dose calculator');
    expect(hub.container.textContent).toContain('Not a prescription.');
    const input = hub.container.querySelector('.sup-effdose input') as HTMLInputElement | null;
    if (input) expect(input.getAttribute('placeholder')).toBe('Search supplements by name or id');
  });

  it('EN: другие режимы хаба (тайминг, аналоги, паспорт) показывают английский chrome', () => {
    act(() => setLocale('en'));
    const timing = render(<SupportCalcToolsHub s={{}} initialMode="timing" />);
    expect(timing.container.textContent).toContain('Supplement timing planner');
    expect(timing.container.querySelector('[data-aas="zone"]')?.textContent).toContain('AAS timing (separate');
    cleanup();
    const passport = render(<SupportCalcToolsHub s={{}} initialMode="passport" />);
    expect(passport.container.textContent).toContain('Substance passport');
    const pInput = passport.container.querySelector('input') as HTMLInputElement | null;
    expect(pInput?.getAttribute('placeholder')).toBe('Enter a name (magnesium, creatine, NAC...)');
  });

  it('карточка сценариев и режимы отображения локализуются', () => {
    localStorage.setItem(
      SUPPORT_SCENARIOS_KEY,
      JSON.stringify([
        {
          id: 'sc_a',
          name: 'Курс · 80 кг',
          savedAt: 1_700_000_000_000,
          state: { ...DEFAULT_STATE },
        },
      ]),
    );
    const state = normalizeCalculatorState({ ...DEFAULT_STATE });
    const { container } = render(
      <div>
        <CalcViewModeSwitch mode="normal" onChange={() => {}} />
        <CalcScenariosCard state={state} courseWeek={12} onLoadState={() => {}} />
      </div>,
    );
    expect(container.textContent).toContain('Режим отображения');
    expect(container.textContent).toContain('Сценарии расчёта');
    expect(container.textContent).toContain('Сохранить текущий расчёт');
    expect(container.textContent).toContain('Загрузить');

    act(() => setLocale('en'));
    expect(container.textContent).toContain('View mode');
    expect(container.textContent).toContain('Quick');
    expect(container.textContent).toContain('Normal');
    expect(container.textContent).toContain('Pro');
    expect(container.textContent).toContain('Scenarios');
    expect(container.textContent).toContain('Save current calculation');
    expect(container.textContent).toContain('Load');
    expect(container.textContent).toContain('To favorites');
  });
});
