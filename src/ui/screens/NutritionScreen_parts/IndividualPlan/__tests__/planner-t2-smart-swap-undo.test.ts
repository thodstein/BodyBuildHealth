import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import { buildDayPlan } from '../meal-plan-engine';
import { computeSmartSwapGrams, applySmartSwapAndRebalance } from '../planner-smart-swap';
import { IndividualPlanProvider, usePlanCtx, type PlanCtx } from '../IndividualPlanContext';
import { IndividualPlan } from '../index';

const byId = (id: string) => {
  const f = FOOD_DB.find((x) => x.id === id);
  if (!f) throw new Error(`FOOD_DB item not found: ${id}`);
  return f;
};

describe('T2-B: computeSmartSwapGrams', () => {
  it('chicken -> eggs: масштабирует по белку с шагом 5 г в пределах [30, 450]', () => {
    const chicken = { id: 'chicken_breast', name: 'Курица', role: 'protein', amount: 150, p: 46.5, f: 5.4, c: 0, kcal: 235 };
    const eggs = { id: 'egg_whole', name: 'Яйца', category: 'protein', protein_100g: 12.6, fat_100g: 10.6, carbs_100g: 1.1, kcal_100g: 150 };
    const grams = computeSmartSwapGrams(chicken, eggs);
    expect(grams % 5).toBe(0);
    expect(grams).toBe(370); // 46.5 / 0.126 = 369.05 -> 370
    expect(grams).toBeGreaterThanOrEqual(30);
    expect(grams).toBeLessThanOrEqual(450);
  });

  it('chicken -> whey: масштабирует по белку и ограничивает порошок [15, 60]', () => {
    const whey = byId('whey_isolate');
    const chickenMed = { id: 'chicken_breast', role: 'protein', amount: 140, p: 43, f: 5, c: 0, kcal: 217 };
    const gramsMed = computeSmartSwapGrams(chickenMed, whey);
    expect(gramsMed % 5).toBe(0);
    expect(gramsMed).toBeGreaterThanOrEqual(15);
    expect(gramsMed).toBeLessThanOrEqual(60);

    // Огромный белок -> потолок порошка 60 г
    const chickenHuge = { id: 'chicken_breast', role: 'protein', amount: 300, p: 90, f: 10, c: 0, kcal: 450 };
    expect(computeSmartSwapGrams(chickenHuge, whey)).toBe(60);

    // Крошечный белок -> пол порошка 15 г
    const tinyProt = { id: 'chicken_breast', role: 'protein', amount: 20, p: 5, f: 1, c: 0, kcal: 29 };
    expect(computeSmartSwapGrams(tinyProt, whey)).toBe(15);
  });

  it('rice -> oats: масштабирует по углеводам с шагом 5 г в пределах [30, 450]', () => {
    const rice = { id: 'rice_white', role: 'carb_slow', amount: 200, p: 5.4, f: 0.6, c: 56, kcal: 251 };
    const oatsDry = { id: 'oats_dry', name: 'Овсянка сухая', category: 'grain', protein_100g: 12.5, fat_100g: 6.2, carbs_100g: 66, kcal_100g: 370 };
    const gramsDry = computeSmartSwapGrams(rice, oatsDry);
    expect(gramsDry % 5).toBe(0);
    expect(gramsDry).toBe(85); // 56 / 0.66 = 84.8 -> 85

    // Очень низкоуглеводная варёная каша -> ограничивается максимумом 450 г
    const oatsCooked = { id: 'oats', name: 'Овсянка варёная', category: 'grain', protein_100g: 2.5, fat_100g: 1.4, carbs_100g: 12, kcal_100g: 70 };
    expect(computeSmartSwapGrams(rice, oatsCooked)).toBe(450);
  });

  it('oil -> walnut: масштабирует по жирам в пределах [5, 80]', () => {
    const oil = { id: 'olive_oil', role: 'fat', amount: 15, p: 0, f: 15, c: 0, kcal: 135 };
    const walnut = { id: 'walnuts', name: 'Грецкий орех', category: 'fat', protein_100g: 15, fat_100g: 65, carbs_100g: 7, kcal_100g: 654 };
    const grams = computeSmartSwapGrams(oil, walnut);
    expect(grams % 5).toBe(0);
    expect(grams).toBe(25); // 15 / 0.65 = 23.1 -> 25
    expect(grams).toBeGreaterThanOrEqual(5);
    expect(grams).toBeLessThanOrEqual(80);

    // Огромная порция жира -> потолок 80 г; крошечная -> пол 5 г
    expect(computeSmartSwapGrams({ role: 'fat', f: 70, kcal: 630 }, walnut)).toBe(80);
    expect(computeSmartSwapGrams({ role: 'fat', f: 1, kcal: 9 }, walnut)).toBe(5);
  });

  it('fallback: veg/fruit [40, 350] и нулевая плотность по основной оси -> ккал', () => {
    const broc = { id: 'broccoli', role: 'veg', amount: 150, p: 4.2, f: 0.6, c: 10.5, kcal: 64 };
    const zucchini = byId('zucchini');
    const vegGrams = computeSmartSwapGrams(broc, zucchini);
    expect(vegGrams % 5).toBe(0);
    expect(vegGrams).toBeGreaterThanOrEqual(40);
    expect(vegGrams).toBeLessThanOrEqual(350);

    // Замена белка на масло (0 г белка) -> фолбэк по ккал
    const chicken = { id: 'chicken_breast', role: 'protein', amount: 150, p: 46.5, f: 5.4, c: 0, kcal: 235 };
    const oil = byId('olive_oil');
    const oilGrams = computeSmartSwapGrams(chicken, oil);
    expect(oilGrams % 5).toBe(0);
    expect(oilGrams).toBe(25); // 235 / 8.84 ≈ 26.6 -> 25
  });
});

describe('T2-B: applySmartSwapAndRebalance', () => {
  it('клонирует приёмы, пересчитывает порцию и доводит день через polishDayBilateral', () => {
    const targets = { kcal: 2600, p: 180, f: 75, c: 300 };
    const plan = buildDayPlan({
      weightKg: 82,
      lbmKg: 70,
      bodyFatPct: 15,
      sex: 'male',
      goalKcal: targets.kcal,
      goalProteinG: targets.p,
      goalFatG: targets.f,
      goalCarbsG: targets.c,
      mealsCount: 4,
      isTrainingDay: false,
      budget: 'medium',
      dayOffset: 0,
      cyclePhase: 'course',
      variety: 'max',
      eveningLowCarb: false,
      randomSalt: 1,
    });

    // Находим первую гибкую белковую позицию (не порошок и не _fixedGrams)
    let targetMi = -1;
    let targetIi = -1;
    for (let mi = 0; mi < plan.meals.length && targetMi < 0; mi++) {
      const items = plan.meals[mi].items || [];
      for (let ii = 0; ii < items.length; ii++) {
        const it = items[ii];
        if ((it.role === 'protein' || it.role === 'fast_protein') && !(it as any)._fixedGrams && it.id !== 'egg_whole') {
          targetMi = mi;
          targetIi = ii;
          break;
        }
      }
    }
    expect(targetMi).toBeGreaterThanOrEqual(0);
    const beforeSnapshot = JSON.stringify(plan.meals);
    const oldItem = plan.meals[targetMi].items[targetIi];
    const eggs = byId('egg_whole');

    const res = applySmartSwapAndRebalance(plan.meals as any, targetMi, targetIi, eggs, targets, { weightKg: 82, budget: 'medium' });

    // Входной массив не мутирован
    expect(JSON.stringify(plan.meals)).toBe(beforeSnapshot);
    // Продукт заменён и масштабирован под белок
    const swapped = res.meals[targetMi].items[targetIi];
    expect(swapped.id).toBe('egg_whole');
    expect(swapped.amount).toBeGreaterThan(0);
    expect(swapped.amount % 5).toBe(0);
    // Не просто копия старых граммов при другой плотности белка
    if ((oldItem.p || 0) > 25 && (oldItem.amount || 0) < 200) {
      expect(swapped.amount).not.toBe(oldItem.amount);
    }
    // Тоталы и deltaFromTarget согласованы
    expect(res.deltaFromTarget.kcal).toBe(Math.round(res.totals.kcal - targets.kcal));
    expect(res.deviationPct).toBeLessThanOrEqual(5);
  });
});

describe('T2-B: Context Undo/Redo (15 snapshots, canRedo, smart replaceFoodItem) + UI Redo button', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );
  });
  afterEach(() => {
    cleanup();
  });

  it('контекст: 15-уровневый undo/redo, очистка redoStack при новой правке и smart replaceFoodItem', async () => {
    let latestCtx: PlanCtx | null = null;
    const Probe: React.FC = () => {
      latestCtx = usePlanCtx();
      return null;
    };

    render(React.createElement(IndividualPlanProvider, { profile: null, course: [], labs: [], labAnalysis: null, children: React.createElement(Probe) }));

    expect(latestCtx).not.toBeNull();
    expect(latestCtx!.canUndo).toBe(false);
    expect(latestCtx!.canRedo).toBe(false);

    // Инициализируем dayPlan вручную и проверяем replaceFoodItem + 15 undo/redo шагов
    const initialPlan = buildDayPlan({
      weightKg: 80,
      lbmKg: 68,
      bodyFatPct: 15,
      sex: 'male',
      goalKcal: 2500,
      goalProteinG: 170,
      goalFatG: 70,
      goalCarbsG: 295,
      mealsCount: 4,
      isTrainingDay: false,
      budget: 'medium',
      dayOffset: 0,
      cyclePhase: 'course',
      variety: 'max',
      eveningLowCarb: false,
      randomSalt: 1,
    });

    await act(async () => {
      latestCtx!.setDayPlan(initialPlan);
      latestCtx!.setGenerated(true);
    });

    // Найдём белковый item для smart swap через replaceFoodItem
    let mIdx = 0;
    let iIdx = 0;
    outer: for (let m = 0; m < initialPlan.meals.length; m++) {
      for (let i = 0; i < initialPlan.meals[m].items.length; i++) {
        if (initialPlan.meals[m].items[i].role === 'protein') {
          mIdx = m;
          iIdx = i;
          break outer;
        }
      }
    }

    const oldFoodId = latestCtx!.dayPlan.meals[mIdx].items[iIdx].id;
    const targetSwap = oldFoodId === 'whey_isolate' ? byId('egg_whole') : byId('whey_isolate');

    await act(async () => {
      latestCtx!.replaceFoodItem(0, mIdx, iIdx, targetSwap);
    });

    const afterSwapId = latestCtx!.dayPlan.meals[mIdx].items[iIdx].id;
    expect(afterSwapId).toBe(targetSwap.id);
    expect(latestCtx!.canUndo).toBe(true);
    expect(latestCtx!.canRedo).toBe(false);

    // Undo откатывает замену и активирует canRedo
    await act(async () => {
      latestCtx!.undoLast();
    });
    expect(latestCtx!.dayPlan.meals[mIdx].items[iIdx].id).toBe(oldFoodId);
    expect(latestCtx!.canRedo).toBe(true);
    expect(latestCtx!.canUndo).toBe(false);

    // Redo возвращает замену и переносит состояние назад в undoStack
    await act(async () => {
      latestCtx!.redoLast();
    });
    expect(latestCtx!.dayPlan.meals[mIdx].items[iIdx].id).toBe(targetSwap.id);
    expect(latestCtx!.canUndo).toBe(true);
    expect(latestCtx!.canRedo).toBe(false);

    // Проверяем cap = 15 снимков для undo и очистку redo при новой правке
    await act(async () => {
      latestCtx!.undoLast();
    });
    expect(latestCtx!.canRedo).toBe(true);
    await act(async () => {
      latestCtx!.saveUndo();
    });
    expect(latestCtx!.canRedo).toBe(false);

    for (let step = 0; step < 18; step++) {
      await act(async () => {
        latestCtx!.saveUndo();
      });
    }
    expect(latestCtx!.undoStack.length).toBe(15);
  });

  it('UI IndividualPlanResults: кнопка «↪ Повтор» рядом с «↩ Отменить», disabled при !canRedo, работает клик Undo/Redo', async () => {
    render(React.createElement(IndividualPlan, { profile: null, course: [], labs: [], labAnalysis: null }));
    const genBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      /✨ Сгенерировать план питания/.test(b.textContent || ''),
    );
    expect(genBtn).toBeTruthy();
    fireEvent.click(genBtn!);

    await waitFor(
      () => {
        expect((document.body.textContent || '').includes('Завтрак')).toBe(true);
      },
      { timeout: 25000 },
    );

    // Дублируем приём, чтобы появилась панель Undo/Redo
    const dupBtn = Array.from(document.querySelectorAll<HTMLElement>('button,div,span'))
      .filter((b) => /Дубль/.test(b.textContent || ''))
      .sort((a, b) => (a.textContent || '').length - (b.textContent || '').length)[0];
    expect(dupBtn).toBeTruthy();
    fireEvent.click(dupBtn!);
    await waitFor(() => expect((document.body.textContent || '').includes('Выберите приём')).toBe(true), { timeout: 5000 });
    const mealBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => /ккал/.test(b.textContent || '') && !/Отмена/.test(b.textContent || ''),
    );
    expect(mealBtn).toBeTruthy();
    fireEvent.click(mealBtn!);
    await waitFor(() => expect((document.body.textContent || '').includes('(копия)')).toBe(true), { timeout: 5000 });

    const undoBtn = Array.from(document.querySelectorAll('button')).find((b) => /↩ Отменить/.test(b.textContent || '')) as HTMLButtonElement;
    const redoBtn = Array.from(document.querySelectorAll('button')).find((b) => /↪ Повтор/.test(b.textContent || '')) as HTMLButtonElement;
    expect(undoBtn).toBeTruthy();
    expect(redoBtn).toBeTruthy();
    expect(undoBtn.disabled).toBe(false);
    expect(redoBtn.disabled).toBe(true);

    // Нажимаем Отменить -> копия исчезает, Повтор становится активной
    fireEvent.click(undoBtn);
    await waitFor(() => expect((document.body.textContent || '').includes('(копия)')).toBe(false), { timeout: 5000 });
    const redoBtnAfterUndo = Array.from(document.querySelectorAll('button')).find((b) => /↪ Повтор/.test(b.textContent || '')) as HTMLButtonElement;
    expect(redoBtnAfterUndo.disabled).toBe(false);

    // Нажимаем Повтор -> копия возвращается
    fireEvent.click(redoBtnAfterUndo);
    await waitFor(() => expect((document.body.textContent || '').includes('(копия)')).toBe(true), { timeout: 5000 });
  }, 40000);
});
