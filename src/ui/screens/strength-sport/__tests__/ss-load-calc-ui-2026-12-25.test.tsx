import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { StrengthLoadCalculatorCard } from '../StrengthLoadCalculatorCard';

const plan: any = {
  mode: 'weightlifting',
  level: 'intermediate',
  workMax: { snatch: 100, cleanJerk: 130, backSquat: 190, deadlift: 220, overheadPress: 80 },
  inputSnapshot: { sex: 'male' },
};

const byLabel = (container: HTMLElement, label: string): HTMLElement => {
  const el = container.querySelector(`[aria-label="${label}"]`);
  if (!el) throw new Error(`no element with aria-label="${label}"`);
  return el as HTMLElement;
};

describe('StrengthLoadCalculatorCard: разминка · блины · 1ПМ', () => {
  it('рисует разминку от рабочего веса плана (snatch 100 кг → 40/60/80) и блины на сторону', () => {
    const { container } = render(<StrengthLoadCalculatorCard plan={plan} defaultOpen />);
    expect(container.querySelector('[data-ss="load-calc"]')).toBeTruthy();
    const weight = container.querySelector('[data-ss="load-calc-weight"]') as HTMLInputElement;
    expect(weight.value).toBe('100');
    const steps = container.querySelectorAll('[data-ss="load-calc-warmup-step"]');
    expect(steps.length).toBe(3);
    expect(steps[0].textContent).toContain('40');
    expect(steps[2].textContent).toContain('80');
    expect(steps[0].textContent).toContain('5+2.5');
  });

  it('блины: переключение грифа/замков меняет раскладку и показывает остаток', () => {
    const { container } = render(<StrengthLoadCalculatorCard plan={plan} defaultOpen defaultTab="plates" />);
    expect(container.querySelector('[data-ss="load-calc-plates"]')?.textContent).toContain('25+10+2.5');
    fireEvent.click(byLabel(container, 'Замки 2×2.5 кг'));
    expect(container.querySelector('[data-ss="load-calc-plates"]')?.textContent).toContain('25+15');
    fireEvent.click(byLabel(container, 'Замки 2×2.5 кг'));
    fireEvent.click(byLabel(container, 'Гриф 15 кг'));
    expect(container.querySelector('[data-ss="load-calc-plates"]')?.textContent).toContain('25+15');
    const input = container.querySelector('[data-ss="load-calc-weight"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '97.5' } });
    expect(container.querySelector('[data-ss="load-calc-plates-remainder"]')?.textContent).toContain('0.5');
  });

  it('1ПМ: Epley/Brzycki, предупреждение >5 повторов, таблица процентов с блинами', () => {
    const { container } = render(<StrengthLoadCalculatorCard plan={plan} defaultOpen defaultTab="onerm" />);
    const weight = container.querySelector('[data-ss="load-calc-weight"]') as HTMLInputElement;
    const reps = container.querySelector('[data-ss="load-calc-reps"]') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    fireEvent.change(reps, { target: { value: '5' } });
    expect(container.querySelector('[data-ss="load-calc-onerm-result"]')?.textContent).toContain('116.5');
    fireEvent.click(byLabel(container, 'Формула Бжицки'));
    expect(container.querySelector('[data-ss="load-calc-onerm-result"]')?.textContent).toContain('112.5');
    fireEvent.change(reps, { target: { value: '8' } });
    expect(container.querySelector('[data-ss="load-calc-onerm"]')?.textContent).toContain('менее точна');
    expect(container.querySelectorAll('[data-ss="load-calc-percent-table"] > div').length).toBe(10);
    fireEvent.change(weight, { target: { value: '0' } });
    expect(container.querySelector('[data-ss="load-calc-onerm-result"]')).toBeNull();
  });

  it('плитки лифтов и гриф/замки — кнопки type=button с aria-label (APK-контракт)', () => {
    const { container } = render(<StrengthLoadCalculatorCard plan={plan} defaultOpen />);
    const root = container.querySelector('[data-ss="load-calc"]') as HTMLElement;
    const buttons = Array.from(root.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(5);
    for (const b of buttons) {
      expect(b.getAttribute('type')).toBe('button');
      expect((b.getAttribute('aria-label') || '').length).toBeGreaterThan(0);
    }
    expect(container.querySelectorAll('select, input[type="checkbox"]').length).toBe(0);
  });
});
