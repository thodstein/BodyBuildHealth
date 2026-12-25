import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { saveStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

const WM = { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 120, deadlift: 180, overheadPress: 70 };
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Продолжить сохранённый план', () => {
  it('при сохранённом плане показывает карточку continue-plan и открывает шаг «План» по клику', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: WM,
    } as any);
    expect(saveStrengthSportPlan(plan as any)).toBe(true);
    const { container } = render(<StrengthSportConstructor />);
    const card = container.querySelector('[data-ss="plan-continue-card"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain('Продолжить сохранённый план');
    const btn = container.querySelector<HTMLButtonElement>('[data-ss="continue-plan"]')!;
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    fireEvent.click(btn);
    expect(container.querySelector('[data-ss="week"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="plan-continue-card"]')).toBeNull();
  });
});
