import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, waitFor, cleanup } from '@testing-library/react';
import { serializeMealPlanInput, hydrateMealPlanInput, buildDayPlanAsync } from '../meal-plan-worker-client';
import { IndividualPlan } from '../index';

describe('Wave T4 addendum: Worker Set round-trip & Pro UI clinical/endurance controls', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  afterEach(() => {
    cleanup();
  });

  it('serializes and hydrates all MealPlanInput Set fields and preferredByMeal across structured clone boundaries', () => {
    const rawInput: any = {
      weightKg: 82,
      lbmKg: 70,
      bodyFatPct: 14,
      sex: 'male',
      goalKcal: 2600,
      goalProteinG: 180,
      goalFatG: 75,
      goalCarbsG: 301,
      mealsCount: 4,
      isTrainingDay: true,
      budget: 'medium',
      dayOffset: 0,
      excludedIds: new Set(['pork']),
      allergenTags: new Set(['peanut']),
      preferredIds: new Set(['chicken_breast']),
      favoriteIds: new Set(['oats']),
      favoriteRecipeNames: new Set(['Каша протеиновая']),
      deprioritizedIds: new Set(['tilapia']),
      lockedIds: new Set(['whey_isolate']),
      recentFoodIds: new Set(['rice_white']),
      recentStapleFamilies: new Set(['buckwheat']),
      hardRecentIds: new Set(['potato']),
      preferredByMeal: {
        Завтрак: new Set(['oats', 'egg_whole']),
      },
    };

    const wire = JSON.parse(JSON.stringify(serializeMealPlanInput(rawInput)));
    const hydrated: any = hydrateMealPlanInput(wire);

    for (const key of [
      'excludedIds',
      'allergenTags',
      'preferredIds',
      'favoriteIds',
      'favoriteRecipeNames',
      'deprioritizedIds',
      'lockedIds',
      'recentFoodIds',
      'recentStapleFamilies',
      'hardRecentIds',
    ]) {
      expect(hydrated[key]).toBeInstanceOf(Set);
      expect(Array.from(hydrated[key])).toEqual(Array.from(rawInput[key]));
    }
    expect(hydrated.preferredByMeal['Завтрак']).toBeInstanceOf(Set);
    expect(Array.from(hydrated.preferredByMeal['Завтрак'])).toEqual(['oats', 'egg_whole']);
  });

  it('runs buildDayPlanAsync with populated Sets cleanly', async () => {
    const plan = await buildDayPlanAsync({
      weightKg: 80,
      lbmKg: 68,
      bodyFatPct: 15,
      sex: 'male',
      goalKcal: 2500,
      goalProteinG: 175,
      goalFatG: 70,
      goalCarbsG: 292,
      mealsCount: 4,
      isTrainingDay: true,
      budget: 'medium',
      dayOffset: 0,
      excludedIds: new Set(['salmon']),
      allergenTags: new Set(),
      preferredIds: new Set(['chicken_breast']),
      lockedIds: new Set(),
    } as any);
    expect(plan.meals.length).toBeGreaterThanOrEqual(4);
    expect(plan.withinTolerance).toBe(true);
  });

  it('renders Clinical & Endurance Pro controls, toggles persistence, exposes Perimenopause, and generates plan async', async () => {
    try {
      localStorage.setItem('he_planner_mode', 'pro');
      localStorage.setItem('he_planner_onboarding_done', '1');
      localStorage.setItem(
        'he_profile_v2',
        JSON.stringify({
          settings: {
            personal: { weight: 64, height: 168, age: 46, sex: 'female', bodyFat: 24 },
            training: { primaryGoal: 'maintenance' },
            pharma: { phase: 'maintenance' },
            nutrition: {},
          },
        }),
      );
    } catch {}
    const femaleProfile: any = {
      name: 'Female Pro Athlete',
      sex: 'female',
      age: 46,
      weight: 64,
      height: 168,
      goal: 'maintenance',
    };

    const { container } = render(<IndividualPlan profile={femaleProfile} course={[]} labs={[]} labAnalysis={null} />);

    // Switch sex to female in UI so female-specific clinical/cycle controls appear
    const sexBtn = screen.getByRole('button', { name: /🧑 Пол/i });
    fireEvent.click(sexBtn);
    const femaleOpt = screen.getByRole('button', { name: /Женский/i });
    fireEvent.click(femaleOpt);

    const card = container.querySelector('[data-clinical-endurance-card="1"]');
    expect(card).toBeTruthy();

    // Toggle GLP-1 oral mode and Contest Prep RED-S override and Female irregular cycle/OCP
    const glpSwitch = screen.getByRole('switch', { name: /Режим GLP-1/i });
    const redsSwitch = screen.getByRole('switch', { name: /снять порог RED-S/i });
    const cycleSwitch = screen.getByRole('switch', { name: /Нерегулярный цикл \/ КОК/i });

    fireEvent.click(glpSwitch);
    fireEvent.click(redsSwitch);
    fireEvent.click(cycleSwitch);

    expect(localStorage.getItem('he_glp1_mode')).toBe('1');
    expect(localStorage.getItem('he_contest_prep_peak_override')).toBe('1');
    expect(localStorage.getItem('he_irregular_cycle_ocp')).toBe('1');

    // Switch sportMode to endurance and verify gut-training/sweat-rate/2-a-day controls appear
    const sportSelectBtn = screen.getByRole('button', { name: /Профиль нагрузки/i });
    fireEvent.click(sportSelectBtn);
    const enduranceOpt = screen.getByRole('button', { name: /Выносливость/i });
    fireEvent.click(enduranceOpt);

    expect(localStorage.getItem('he_sport_mode')).toBe('endurance');
    expect(screen.getByRole('button', { name: /Тренировка ЖКТ/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Потоотделение/i })).toBeTruthy();
    expect(screen.getByRole('switch', { name: /2 сессии в день/i })).toBeTruthy();

    // Verify Перименопауза option exists in Жизненный этап PopupSelect
    const lifeStageBtn = screen.getByRole('button', { name: /Жизненный этап/i });
    fireEvent.click(lifeStageBtn);
    const periOpt = screen.getByRole('button', { name: /Перименопауза/i });
    expect(periOpt).toBeTruthy();
    fireEvent.click(periOpt);

    // Async generatePlan completes and writes day plan
    const genBtn = screen.getAllByRole('button', { name: /Сгенерировать план питания/i })[0];
    fireEvent.click(genBtn);
    await waitFor(
      () => {
        expect(document.body.textContent || '').toMatch(/Завтрак/);
      },
      { timeout: 25000 },
    );
  }, 45000);
});
