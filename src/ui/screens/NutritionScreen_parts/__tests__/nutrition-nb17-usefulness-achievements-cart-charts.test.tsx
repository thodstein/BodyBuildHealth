import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FOOD_DB } from '../../../../core/nutrition-database';
import { RU_RETAIL_FOODS } from '../../../../data/ru-retail-foods';
import { RU_CAFE_FOODS } from '../../../../data/ru-cafe-foods';
import { RU_DELI_FOODS } from '../../../../data/ru-deli-foods';
import { FIBER_FOODS } from '../../../../data/fiber-foods';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { writeDiaryV2, type DiaryData } from '../diary-storage-v2';
import { saveCustomTargets } from '../../../../engines/meal-custom-food';
import { getCarts } from '../../../../core/nutrition-utils';
import {
  calcMealScore,
  calcProductUsefulness,
  getUsefulnessCatalogFoods,
} from '../../../../engines/product-usefulness.engine';
import { calcMealScoreV2, getDefaultProfile, scoreAllProductsV2 } from '../../../../engines/product-usefulness-v2.engine';
import { computeAchievements } from '../planner-achievements';
import { Achievements } from '../Achievements';
import { NutritionDiaryCharts } from '../NutritionDiaryCharts';
import { NutritionScreen } from '../../NutritionScreen';

describe('Wave NB17 — RF Catalog Usefulness v1/v2, Live Achievements, CartTab Pro & DiaryCharts', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. getUsefulnessCatalogFoods & v1/v2 engines include RF retail/cafe/deli/fiber without mutating FOOD_DB', () => {
    const baseLen = FOOD_DB.length;
    const pool = getUsefulnessCatalogFoods();
    expect(pool.length).toBeGreaterThan(baseLen + 250);
    expect(FOOD_DB.length).toBe(baseLen);

    const retailSample = RU_RETAIL_FOODS[0];
    const cafeSample = RU_CAFE_FOODS[0];
    const deliSample = RU_DELI_FOODS[0];
    const fiberSample = FIBER_FOODS[0];

    expect(pool.some((f) => f.id === retailSample.id)).toBe(true);
    expect(pool.some((f) => f.id === cafeSample.id)).toBe(true);
    expect(pool.some((f) => f.id === deliSample.id)).toBe(true);
    expect(pool.some((f) => f.id === fiberSample.id)).toBe(true);

    const s1 = calcProductUsefulness(retailSample, { enableA: true, enableB: true, enableC: true });
    expect(Number.isFinite(s1.total)).toBe(true);
    expect(s1.total).toBeGreaterThanOrEqual(0);

    const mealV1 = calcMealScore(
      [
        { foodId: retailSample.id, weightGrams: 150 },
        { foodId: cafeSample.id, weightGrams: 200 },
      ],
      { enableA: true, enableB: true, enableC: false },
    );
    expect(mealV1.productScores).toHaveLength(2);
    expect(mealV1.totalKcal).toBeGreaterThan(0);

    const profV2 = getDefaultProfile();
    const v2Scored = scoreAllProductsV2(profV2);
    expect(v2Scored.some((x) => x.food.id === retailSample.id)).toBe(true);
    expect(v2Scored.some((x) => x.food.id === cafeSample.id)).toBe(true);

    const mealV2 = calcMealScoreV2(
      [
        { foodId: retailSample.id, weightGrams: 150 },
        { foodId: fiberSample.id, weightGrams: 10 },
      ],
      profV2,
    );
    expect(mealV2.productScores).toHaveLength(2);
    expect(Number.isFinite(mealV2.compositeScore)).toBe(true);
  });

  it('2. computeAchievements computes all 12 achievements from real diary/water/targets (0 when empty)', () => {
    const empty = computeAchievements();
    expect(empty.peak_form.progress).toBe(0);
    expect(empty.anti_ammonia.progress).toBe(0);
    expect(empty.omega_balance.progress).toBe(0);
    expect(empty.clean_kidneys.progress).toBe(0);
    expect(empty.insulin_control.progress).toBe(0);
    expect(empty.vitamin_balance.progress).toBe(0);

    const today = localIsoDate();
    const yesterday = shiftIsoDate(today, -1);
    saveCustomTargets({ kcal: 2200, protein: 150, fat: 70, carbs: 240, fiber: 30, water: 2400 });
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [
            {
              name: 'Сёмга с брокколи',
              kcal: 750,
              p: 55,
              f: 35,
              c: 50,
              fiber: 10,
              gi: 20,
              qty: 100,
              micros: { omega3_mg: 1800, omega6_mg: 900, Ca: 300, Fe: 5, Mg: 150, K: 1200, Zn: 4, VitC: 60 },
            },
          ],
          Обед: [
            {
              name: 'Индейка с гречкой и шпинатом',
              kcal: 750,
              p: 60,
              f: 15,
              c: 90,
              fiber: 12,
              gi: 45,
              qty: 100,
              micros: { Ca: 250, Fe: 4, Mg: 120, K: 900, Zn: 3, VitD: 9 },
            },
          ],
          Ужин: [
            {
              name: 'Творог с ягодами',
              kcal: 650,
              p: 45,
              f: 15,
              c: 70,
              fiber: 6,
              gi: 30,
              qty: 100,
              micros: { Ca: 200 },
            },
          ],
        },
      },
      [yesterday]: {
        meals: {
          Обед: [
            {
              name: 'Куриная грудка и овощи',
              kcal: 2100,
              p: 155,
              f: 55,
              c: 210,
              fiber: 26,
              gi: 40,
              qty: 100,
              micros: { omega3_mg: 1400, omega6_mg: 1200, Ca: 600, Fe: 9, Mg: 240, K: 2100, Zn: 7, VitC: 80 },
            },
          ],
        },
      },
    } as unknown as DiaryData);
    localStorage.setItem(
      'he_water_log',
      JSON.stringify([
        { date: today, amountMl: 2500 },
        { date: yesterday, amountMl: 2600 },
      ]),
    );

    const live = computeAchievements();
    expect(live.iron_will.progress).toBe(2);
    expect(live.mtor_master.progress).toBe(1);
    expect(live.detox_master.progress).toBe(2);
    expect(live.peak_form.progress).toBe(2);
    expect(live.anti_ammonia.progress).toBe(2);
    expect(live.omega_balance.progress).toBe(2);
    expect(live.clean_kidneys.progress).toBe(2);
    expect(live.insulin_control.progress).toBe(2);
    expect(live.vitamin_balance.progress).toBe(2);

    render(<Achievements />);
    fireEvent.click(screen.getByRole('button', { name: /В процессе/i }));
    expect(screen.queryByText('нет данных')).toBeNull();
    expect(screen.getByText('Пик формы')).toBeTruthy();
    expect(screen.getByText('Омега-Баланс')).toBeTruthy();
    expect(screen.getByText('Чистые Почки')).toBeTruthy();
  });

  it('3. CartTab supports RF store presets, quick-add RF retail search, and hide-checked filter', () => {
    render(<NutritionScreen />);
    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'cart' } }));
    });

    fireEvent.click(screen.getByRole('button', { name: /＋ Магазин/i }));
    fireEvent.click(screen.getByRole('button', { name: '＋ ВкусВилл' }));

    expect(getCarts().some((c) => c.name === 'ВкусВилл')).toBe(true);

    const searchInput = screen.getByPlaceholderText(/Найти продукт, ВкусВилл/i);
    fireEvent.change(searchInput, { target: { value: 'Bombbar' } });

    const addBtns = screen.getAllByRole('button', { name: /Добавить в корзину/i });
    expect(addBtns.length).toBeGreaterThan(0);
    fireEvent.click(addBtns[0]);

    const activeCart = getCarts().find((c) => c.name === 'ВкусВилл');
    expect(activeCart?.items.length).toBe(1);
    expect(activeCart?.items[0].name).toMatch(/Bombbar/i);
    expect(activeCart?.items[0].kcal).toBeGreaterThan(0);

    const checkBtn = screen.getByRole('checkbox', { name: /Отметить куплено:/i });
    fireEvent.click(checkBtn);

    const hideBtn = screen.getByRole('button', { name: /Только некупленные/i });
    fireEvent.click(hideBtn);
    expect(screen.getByText(/Все товары из списка уже куплены/i)).toBeTruthy();
  });

  it('4. NutritionDiaryCharts displays honest >100% over-target percentage and .nd-week-adherence strip', () => {
    const today = '2026-10-10';
    const d1 = '2026-10-09';
    const dayMeals = {
      Обед: [{ name: 'Пицца', kcal: 3000, p: 240, f: 100, c: 420, qty: 500 }],
    };
    const diaryData = {
      [d1]: { meals: { Обед: [{ name: 'Гречка и курица', kcal: 2000, p: 150, f: 60, c: 220 }] } },
      [today]: { meals: dayMeals },
    };

    const { container } = render(
      <NutritionDiaryCharts
        dayMeals={dayMeals}
        dayTotals={{ kcal: 3000, p: 240, f: 100, c: 420 }}
        targets={{ kcal: 2000, protein: 160, fats: 70, carbs: 300 }}
        diaryData={diaryData}
        selectedDate={today}
        refreshKey={0}
      />,
    );

    // 3000/2000 = 150% (Ккал), 240/160 = 150% (Белки), 100/70 = 143% (Жиры), 420/300 = 140% (Углеводы)
    expect(screen.getAllByText('150%').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('143% от цели')).toBeTruthy();
    expect(screen.getByText('140% от цели')).toBeTruthy();

    const adherence = container.querySelector('.nd-week-adherence');
    expect(adherence).not.toBeNull();
    expect(adherence?.textContent).toContain('Ккал в цели: 1/2 дн');
    expect(adherence?.textContent).toContain('Белок ≥85%: 2/2 дн');
    expect(adherence?.textContent).toContain('Средн. дельта: +500 ккал');
  });
});
