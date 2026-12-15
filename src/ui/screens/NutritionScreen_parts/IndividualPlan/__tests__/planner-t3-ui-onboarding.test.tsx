import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { QuickStartOnboardingCard } from '../QuickStartOnboardingCard';
import { IndividualPlan } from '../index';

describe('Wave T3-B: QuickStartOnboardingCard, Smart Grocery, A11y & Calorie Banking UI', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });

  it('renders QuickStartOnboardingCard 3-step flow and triggers generation + dismiss + Pro switch', () => {
    const setGoal = vi.fn();
    const setWeight = vi.fn();
    const setBudget = vi.fn();
    const onGenerate = vi.fn();
    const onSwitchToPro = vi.fn();
    const onDismiss = vi.fn();

    render(
      <QuickStartOnboardingCard
        goal="cutting"
        setGoal={setGoal}
        weight={85}
        setWeight={setWeight}
        mealsCount={4}
        budget="medium"
        setBudget={setBudget}
        excludedFoods={['peanut']}
        onGenerate={onGenerate}
        onSwitchToPro={onSwitchToPro}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText(/Быстрый старт за 60 секунд/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Набор массы/i }));
    expect(setGoal).toHaveBeenCalledWith('mass');

    fireEvent.click(screen.getByRole('button', { name: /Далее: параметры/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Макс' }));
    expect(setBudget).toHaveBeenCalledWith('max');

    fireEvent.click(screen.getByRole('button', { name: /Далее: проверка/i }));
    fireEvent.click(screen.getByRole('button', { name: /Сгенерировать план/i }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Все настройки \(Pro\)/i }));
    expect(onSwitchToPro).toHaveBeenCalledTimes(1);
  });

  it('renders accessible meal buttons and shopping checkboxes + smart grocery + calorie banking in IndividualPlan', async () => {
    const profile: any = {
      name: 'Test Athlete',
      sex: 'male',
      age: 30,
      weight: 85,
      height: 180,
      goal: 'maintenance',
    };

    const { container } = render(<IndividualPlan profile={profile} />);
    const genBtn = screen.getAllByRole('button', { name: /Сгенерировать план питания/i })[0];
    fireEvent.click(genBtn);

    // Wait for meals & shopping list to appear
    const checkboxes = await screen.findAllByRole('checkbox', {}, { timeout: 15000 });
    expect(checkboxes.length).toBeGreaterThan(0);

    // Per-meal actions use semantic <button> elements with aria-labels
    const logMealButtons = screen.getAllByRole('button', { name: /Добавить приём в дневник/i });
    expect(logMealButtons.length).toBeGreaterThan(0);

    // Calorie banking control bar rendered
    expect(container.querySelector('[data-calorie-banking-bar="1"]')).toBeTruthy();
  });
});
