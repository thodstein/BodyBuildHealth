import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';
import { _resetProfileModuleStateForTests, updateSection } from '../../../../core/profile-manager';
import { writeDiaryV2 } from '../diary-storage-v2';
import { saveCustomTargets } from '../../../../engines/meal-custom-food';
import { findFood } from '../../../../engines/nutrition-ocr-parser';
import { componentsFromIngredientLines } from '../diary/recipe-to-diary';
import { NutritionCharts } from '../NutritionCharts';
import { NutritionReference } from '../NutritionReference';

vi.mock('react-chartjs-2', () => ({
  Line: (props: any) => <div data-testid="chart-line" data-datasets={props?.data?.datasets?.length ?? 0} />,
}));

describe('Wave NB19 — RF Catalog in OCR/Recipes, Unified NutritionCharts, Profile Reference & APK Typography', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetProfileModuleStateForTests();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    _resetProfileModuleStateForTests();
  });

  it('1. findFood resolves RF retail, cafe, fiber & deli queries while preserving core FOOD_DB lookups', () => {
    const bombbar = findFood('Батончик Bombbar');
    expect(bombbar).toBeDefined();
    expect(bombbar!.id).toMatch(/^ru_/);

    const vkusvill = findFood('Творог ВкусВилл 5%');
    expect(vkusvill).toBeDefined();
    expect(vkusvill!.id).toContain('vkusvill');

    const dodo = findFood('Додстер Додо');
    expect(dodo).toBeDefined();
    expect(dodo!.name).toMatch(/додстер/i);

    const psyllium = findFood('Псиллиум');
    expect(psyllium).toBeDefined();
    expect(psyllium!.id).toBe('psyllium_husk_powder');

    const ham = findFood('Ветчина варёная');
    expect(ham).toBeDefined();
    expect(ham!.id).toBe('ham_boiled_ru');

    const chicken = findFood('Куриная грудка');
    expect(chicken?.id).toBe('chicken_breast');

    const comps = componentsFromIngredientLines(['Псиллиум 10 г', 'Ветчина варёная 100 г']);
    expect(comps).toHaveLength(2);
    expect(comps[0].foodId).toBe('psyllium_husk_powder');
    expect(comps[0].kcal).toBeGreaterThan(0);
    expect(comps[1].foodId).toBe('ham_boiled_ru');
    expect(comps[1].p).toBeGreaterThan(15);
  });

  it('2. NutritionCharts computes RF extrasSummary (fiber + Na/K + object water) and refreshes on he-water-updated', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            { foodId: 'psyllium_husk_powder', name: 'Псиллиум (шелуха, порошок)', kcal: 38, p: 0, f: 0, c: 10, qty: 10 },
            { foodId: 'ham_boiled_ru', name: 'Ветчина варёная', kcal: 164, p: 16.6, f: 8.8, c: 3.6, qty: 100 },
          ],
        },
      },
    });
    localStorage.setItem('he_water_log', JSON.stringify({ [today]: 2100 }));

    render(
      <NutritionCharts
        kcalData={[202]}
        proteinData={[16.6]}
        labels={[today]}
        targets={{ kcal: 2400, protein: 160, fats: 70, carbs: 260 }}
      />,
    );

    // 10g psyllium (7.5g fiber) + 100g ham (Na 814 / K 287 = 2.84) + water 2100ml
    expect(screen.getAllByText(/7\.5 г\/д/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('2.84').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2100 мл\/д/).length).toBeGreaterThan(0);

    localStorage.setItem('he_water_log', JSON.stringify([{ date: today, amountMl: 2650 }]));
    act(() => {
      window.dispatchEvent(new Event('he-water-updated'));
    });
    expect(screen.getAllByText(/2650 мл\/д/).length).toBeGreaterThan(0);
  });

  it('3. NutritionReference hydrates profile weight when saved and computes dynamic fiber target from active kcal', () => {
    updateSection('personal', { weight: 95 });
    saveCustomTargets({ kcal: 3000, protein: 190, fat: 80, carbs: 380, fiber: 42, water: 3300 });

    const { container } = render(<NutritionReference />);
    fireEvent.click(screen.getByText(/Мои нормы \(вес 95 кг\)/));
    expect(container.textContent).toContain('152–209');
    expect(container.textContent).toContain('≥42 г/сут');
    expect(container.textContent).toContain('от цели 3000 ккал');
  });

  it('4. RecipeCreateModal and RecipesTabModern maintain APK >=10px font compliance', () => {
    const modalPath = path.resolve(__dirname, '../diary/RecipeCreateModal.tsx');
    const recipesPath = path.resolve(__dirname, '../RecipesTabModern.tsx');
    const modalSrc = fs.readFileSync(modalPath, 'utf8');
    const recipesSrc = fs.readFileSync(recipesPath, 'utf8');

    expect(modalSrc).not.toMatch(/fontSize:\s*[6789]\b/);
    expect(recipesSrc).not.toMatch(/fontSize:\s*[6789]\b/);
  });
});
