/**
 * hub-shell-handoff.test.tsx — оболочка точечного помощника (§0.1).
 *
 * Хаб не строит второй план и не обещает «6 в 1»: он даёт 6 независимых инструментов
 * и кнопку перехода в ГЛАВНЫЙ калькулятор поддержки.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { SupportCalcToolsHub } from '../SupportCalcToolsHub';

describe('SupportCalcToolsHub: оболочка точечного помощника', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });
  it('«6 инструментов», без обещания «6 в 1» и «один выбор на все расчёты»', () => {
    const { container } = render(<SupportCalcToolsHub s={{}} />);
    const text = container.textContent || '';
    expect(text).toMatch(/6 инструментов/);
    expect(text).not.toMatch(/6 в 1/);
    expect(text).not.toMatch(/один выбор препарата питает все расчёты/i);
  });

  it('кнопка перехода в главный калькулятор вызывает handoff', () => {
    const onOpen = vi.fn();
    const { container } = render(<SupportCalcToolsHub s={{}} onOpenMainCalculator={onOpen} />);
    const btn = container.querySelector('[data-main-calc-handoff="1"]');
    expect(btn).toBeTruthy();
    fireEvent.click(btn!);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('дисклеймер виден в шапке хаба', () => {
    const { container } = render(<SupportCalcToolsHub s={{}} />);
    expect(container.querySelector('[data-disclaimer="1"]')).toBeTruthy();
  });

  it('тач-цели оболочки ≥44px: handoff и пилюли 6 режимов', () => {
    const { container } = render(<SupportCalcToolsHub s={{}} />);
    const handoff = container.querySelector('[data-main-calc-handoff="1"]') as HTMLElement;
    expect(parseFloat(handoff.style.minHeight)).toBeGreaterThanOrEqual(44);
    const pills = Array.from(container.querySelectorAll('.support-pill')) as HTMLElement[];
    expect(pills.length).toBeGreaterThanOrEqual(6);
    for (const pill of pills) {
      expect(parseFloat(pill.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
  });

  it('режим «Расчёт дозы» получает labs и handoff (кнопка анализа есть)', () => {
    const { container } = render(
      <SupportCalcToolsHub
        s={{}}
        initialMode="dose"
        labs={[{ code: 'ALT', value: 95, unit: 'U/L' }]}
        onOpenMainCalculator={() => {}}
      />,
    );
    expect(container.querySelector('[data-lab-fill="1"]')).toBeTruthy();
    expect(container.querySelector('[data-others-toggle="1"]')).toBeTruthy();
  });
});
