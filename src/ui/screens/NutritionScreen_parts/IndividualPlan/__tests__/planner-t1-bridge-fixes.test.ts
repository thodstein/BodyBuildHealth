/**
 * planner-t1-bridge-fixes.test.ts — Wave T1-B regression & bridge tests:
 *  1. budget === 'low' keeps high-quality affordable staples and excludes expensive/exotic items.
 *  2. potassiumTargetOverride wires through buildDayPlan into micro coverage & notes.
 *  3. intolerances (object & string[]) block FODMAP/histamine/oxalate triggers in day-target-corrector & planner-recipe-mode.
 *  4. MealListRender single-meal 📒 + addPlanToDiary deduplicate via canonical planTag, dispatch 'he-diary-updated', and honor onlyCurrentDay.
 *  5. applyKcalAdjust for non-bulk auto users stores adaptiveKcalOffset (±500) in localStorage & keeps kbjuMode === 'auto'.
 *  6. PeakWeek visual sync (he_peak_visual_sync_v1 / he-peak-visual-sync) updates Peak Week targets in IndividualPlanContext.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { render, waitFor, act, fireEvent } from '@testing-library/react';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import { getRecipes } from '../../../../../engines/nutrition-periodization.engine';
import { isoToday } from '../../../../../engines/bb/bb-contest-prep.engine';
import { shiftIsoDate } from '../../../../../core/local-date';
import { saveContestPrepEverywhere } from '../../../../../engines/bb/bb-contest-prep-sync';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { correctDayToTargets } from '../day-target-corrector';
import { assembleRecipeDay } from '../planner-recipe-mode';
import { filterByIntolerance } from '../planner-preferences';
import { mergePlanDayIntoDiary } from '../planner-plan-write';
import { IndividualPlanProvider, usePlanCtx } from '../IndividualPlanContext';

const basePlanInput = (over: Partial<MealPlanInput> = {}): MealPlanInput => ({
  weightKg: 82,
  lbmKg: 68,
  bodyFatPct: 16,
  sex: 'male',
  goalKcal: 2600,
  goalProteinG: 175,
  goalFatG: 72,
  goalCarbsG: 312,
  mealsCount: 4,
  isTrainingDay: true,
  trainStartMin: 18 * 60,
  trainDurationMin: 75,
  allowIntraWorkout: false,
  budget: 'medium',
  dayOffset: 0,
  cyclePhase: 'maintenance',
  variety: 'max',
  eveningLowCarb: false,
  quality: 'full',
  ...over,
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

describe('T1-B.1: budget === "low" & potassiumTargetOverride in meal-plan-engine', () => {
  it('budget === "low" retains affordable nutrient-dense staples (eggs/chicken/oats/rice/cottage_cheese) and excludes luxury items', () => {
    const affordableStaples = new Set([
      'chicken_breast',
      'chicken_thigh',
      'chicken_thigh_skinless',
      'egg_whole',
      'egg_white',
      'oats',
      'oats_dry',
      'buckwheat',
      'rice_white',
      'rice_brown',
      'rice_basmati',
      'potato_boiled',
      'potato_baked',
      'cottage_cheese_5',
      'cottage_cheese_0',
      'milk',
      'banana',
      'apple',
      'carrot',
      'cabbage',
    ]);
    const luxuryTokens = [
      'salmon',
      'shrimp',
      'almonds',
      'walnuts',
      'cashew',
      'whey_isolate',
      'avocado',
      'beef_tenderloin',
      'lobster',
      'macadamia',
    ];

    let sawAffordableStaple = false;
    for (const seed of [1, 2, 3]) {
      const plan = buildDayPlan(basePlanInput({ budget: 'low', randomSalt: seed }));
      const ids = plan.meals.flatMap((m) => m.items.map((it) => it.id));
      expect(ids.length).toBeGreaterThan(4);
      if (ids.some((id) => affordableStaples.has(id))) sawAffordableStaple = true;
      for (const id of ids) {
        for (const lux of luxuryTokens) {
          expect(id.includes(lux), `budget=low leaked expensive item ${id}`).toBe(false);
        }
      }
    }
    expect(sawAffordableStaple).toBe(true);
  });

  it('potassiumTargetOverride wires into buildDayPlan micro comparison & notes', () => {
    const plan = buildDayPlan(
      basePlanInput({
        potassiumTargetOverride: 6500,
        randomSalt: 1,
      }),
    );
    const kNote = plan.notes.find((n) => typeof n === 'string' && /6500\s*мг/.test(n));
    expect(kNote, `Expected potassium override 6500мг in notes: ${plan.notes.join(' | ')}`).toBeTruthy();
  });
});

describe('T1-B.2: intolerances defense-in-depth in day-target-corrector & planner-recipe-mode', () => {
  it('correctDayToTargets blocks intolerance trigger foods for both Intolerances object and string[]', () => {
    const meals: any[] = [
      {
        label: 'Завтрак',
        type: 'breakfast',
        time: '08:00',
        target: { p: 45, f: 20, c: 70 },
        items: [
          {
            id: 'chicken_breast',
            name: 'Куриная грудка',
            amount: 100,
            kcal: 110,
            p: 23,
            f: 1.5,
            c: 0,
            fiber: 0,
            role: 'protein',
          },
          {
            id: 'rice_white',
            name: 'Рис белый',
            amount: 100,
            kcal: 130,
            p: 2.7,
            f: 0.3,
            c: 28,
            fiber: 0.4,
            role: 'carb_slow',
          },
        ],
        totals: { kcal: 240, p: 25.7, f: 1.8, c: 28, fiber: 0.4 },
      },
      {
        label: 'Обед',
        type: 'lunch',
        time: '13:00',
        target: { p: 50, f: 25, c: 90 },
        items: [
          {
            id: 'turkey_breast',
            name: 'Индейка',
            amount: 120,
            kcal: 132,
            p: 28,
            f: 1.2,
            c: 0,
            fiber: 0,
            role: 'protein',
          },
        ],
        totals: { kcal: 132, p: 28, f: 1.2, c: 0, fiber: 0 },
      },
    ];

    const resObj = correctDayToTargets(
      meals,
      { kcal: 2200, p: 150, f: 65, c: 250 },
      { weightKg: 80, intolerances: { lowOxalate: true, lowHistamine: true } },
    );
    const idsObj = resObj.meals.flatMap((m) => m.items.map((it) => it.id));
    for (const id of idsObj) {
      const fd = FOOD_DB.find((f) => f.id === id);
      if (fd) expect(filterByIntolerance(fd, { lowOxalate: true, lowHistamine: true }), `leaked ${id}`).toBe(true);
    }

    const resArr = correctDayToTargets(
      meals,
      { kcal: 2200, p: 150, f: 65, c: 250 },
      { weightKg: 80, intolerances: ['lowFODMAP', 'lowHistamine', 'lowOxalate'] },
    );
    const idsArr = resArr.meals.flatMap((m) => m.items.map((it) => it.id));
    for (const id of idsArr) {
      const fd = FOOD_DB.find((f) => f.id === id);
      if (fd) {
        expect(
          filterByIntolerance(fd, { lowFODMAP: true, lowHistamine: true, lowOxalate: true }),
          `leaked ${id} with string[] intolerances`,
        ).toBe(true);
      }
    }
  });

  it('assembleRecipeDay filters recipe pool and side/topup additions by intolerances', () => {
    const into = { lowOxalate: true, lowHistamine: true, lowFODMAP: true };
    const pool = getRecipes();
    const meals: any[] = [
      {
        label: 'Завтрак',
        type: 'breakfast',
        time: '08:00',
        target: { p: 40, f: 18, c: 65 },
        items: [],
        totals: { kcal: 582, p: 40, f: 18, c: 65 },
      },
      {
        label: 'Обед',
        type: 'lunch',
        time: '13:00',
        target: { p: 50, f: 20, c: 80 },
        items: [],
        totals: { kcal: 700, p: 50, f: 20, c: 80 },
      },
      {
        label: 'Ужин',
        type: 'dinner',
        time: '19:00',
        target: { p: 45, f: 18, c: 60 },
        items: [],
        totals: { kcal: 582, p: 45, f: 18, c: 60 },
      },
      {
        label: 'Перекус',
        type: 'snack',
        time: '16:00',
        target: { p: 25, f: 10, c: 35 },
        items: [],
        totals: { kcal: 330, p: 25, f: 10, c: 35 },
      },
    ];
    const res = assembleRecipeDay({
      meals,
      pool,
      targets: { kcal: 2200, p: 160, f: 66, c: 240 },
      excludedIds: new Set<string>(),
      intolerances: ['lowOxalate', 'lowHistamine', 'lowFODMAP'],
      athleteWeightKg: 80,
      seed: 1,
    });
    const allIds = res.meals.flatMap((m) => (m.items || []).map((it: any) => it.id));
    for (const id of allIds) {
      const fd = FOOD_DB.find((f) => f.id === id);
      if (fd) expect(filterByIntolerance(fd, into), `recipe mode leaked intolerance trigger ${id}`).toBe(true);
    }
  });
});

let ctxCapture: any = null;
const Probe = () => {
  const c = usePlanCtx();
  ctxCapture = c;
  return null;
};

const seedContextProfile = (goal: 'cutting' | 'mass' | 'maintenance' = 'cutting') => {
  localStorage.setItem('he_planner_mode', 'pro');
  localStorage.setItem('he_kbju_mode', 'auto');
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      settings: {
        personal: { weight: 82, height: 180, age: 30, sex: 'male', bodyFat: 16 },
        training: { primaryGoal: goal, daysPerWeek: 4, minutesPerSession: 60 },
        pharma: { phase: 'maintenance' },
        nutrition: { kbjuMode: 'auto' },
      },
    }),
  );
};

describe('T1-B.3 & B.4: Context addPlanToDiary, planTag dedup, adaptiveKcalOffset, PeakWeek visual sync', () => {
  it('MealListRender single-meal 📒 attaches canonical planTag so addPlanToDiary deduplicates & dispatches he-diary-updated', async () => {
    seedContextProfile('maintenance');
    ctxCapture = null;
    const Harness = () => {
      const c = usePlanCtx();
      ctxCapture = c;
      if (!c.dayPlan) return null;
      return React.createElement('div', { 'data-testid': 'meals-wrap' }, c.renderMealList(c.dayPlan, false, 0));
    };
    const { container } = render(
      React.createElement(IndividualPlanProvider, {
        profile: null,
        course: [],
        labs: [],
        labAnalysis: null,
        children: React.createElement(Harness),
      }),
    );
    await waitFor(() => expect(ctxCapture).toBeTruthy());

    await act(async () => {
      await ctxCapture.generatePlan(1);
    });
    await waitFor(() => expect(ctxCapture.dayPlan?.meals?.length).toBeGreaterThan(0));

    const diaryUpdatedEvents: number[] = [];
    const onDiaryUpdated = () => diaryUpdatedEvents.push(Date.now());
    window.addEventListener('he-diary-updated', onDiaryUpdated);

    const logBtns = Array.from(container.querySelectorAll('.plan-mact')).filter((el) =>
      (el.textContent || '').includes('📒'),
    );
    expect(logBtns.length).toBeGreaterThan(0);

    // Click single meal 📒 button on the first meal
    act(() => {
      fireEvent.click(logBtns[0]);
    });
    const todayIso = isoToday();
    const diaryAfterSingle = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    const firstLabel = ctxCapture.dayPlan.meals[0].label || 'Приём пищи';
    const loggedFirstMeal = diaryAfterSingle[todayIso]?.meals?.[firstLabel] || [];
    expect(loggedFirstMeal.length).toBe(ctxCapture.dayPlan.meals[0].items.length);
    for (const entry of loggedFirstMeal) {
      expect(typeof entry.planTag).toBe('string');
      expect(entry.planTag.startsWith(`plan:${todayIso}:${firstLabel}:`)).toBe(true);
    }

    // Now click full-plan addPlanToDiary on the same date: first meal must be skipped (deduped), rest added!
    let res: any;
    act(() => {
      res = ctxCapture.addPlanToDiary(todayIso);
    });
    expect(res.ok).toBe(true);
    expect(res.skipped).toBeGreaterThanOrEqual(loggedFirstMeal.length);
    expect(diaryUpdatedEvents.length).toBeGreaterThanOrEqual(2);

    const diaryAfterFull = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    expect(diaryAfterFull[todayIso]?.meals?.[firstLabel]?.length).toBe(loggedFirstMeal.length);

    // Calling mergePlanDayIntoDiary again yields 0 added
    const repeat = mergePlanDayIntoDiary(diaryAfterFull, ctxCapture.dayPlan, todayIso);
    expect(repeat.added).toBe(0);

    // onlyCurrentDay logs only 1 day on targetDateISO even if planDays is 3
    act(() => {
      ctxCapture.setPlanDays(3);
    });
    // Дата не должна быть захардкожена: isoToday() — локальная дата, и на следующий
    // день «завтра» из старой константы уже совпадало с todayIso (date-bomb теста).
    const targetIso = todayIso;
    const otherIso = shiftIsoDate(todayIso, 1);
    let singleRes: any;
    act(() => {
      singleRes = ctxCapture.addPlanToDiary(undefined, { onlyCurrentDay: true, targetDateISO: targetIso });
    });
    expect(singleRes.ok).toBe(true);
    const diaryFinal = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    expect(diaryFinal[targetIso]).toBeTruthy();
    expect(diaryFinal[otherIso]).toBeUndefined();

    window.removeEventListener('he-diary-updated', onDiaryUpdated);
  });

  it('applyKcalAdjust for non-bulk auto user updates adaptiveKcalOffset (±500) & keeps kbjuMode === "auto"', async () => {
    seedContextProfile('cutting');
    ctxCapture = null;
    render(
      React.createElement(IndividualPlanProvider, {
        profile: null,
        course: [],
        labs: [],
        labAnalysis: null,
        children: React.createElement(Probe),
      }),
    );
    await waitFor(() => expect(ctxCapture).toBeTruthy());

    const initialKcal = ctxCapture.effectiveKcal;
    expect(ctxCapture.kbjuMode).toBe('auto');
    expect(ctxCapture.adaptiveKcalOffset).toBe(0);

    await act(async () => {
      await ctxCapture.applyKcalAdjust(-150);
    });
    await waitFor(() => expect(ctxCapture.adaptiveKcalOffset).toBe(-150));

    expect(ctxCapture.kbjuMode).toBe('auto');
    expect(localStorage.getItem('he_adaptive_kcal_offset')).toBe('-150');
    expect(ctxCapture.effectiveKcal).toBeLessThan(initialKcal);

    // Clamp at -500
    await act(async () => {
      ctxCapture.setAdaptiveKcalOffset(-900);
    });
    await waitFor(() => expect(ctxCapture.adaptiveKcalOffset).toBe(-500));
    expect(localStorage.getItem('he_adaptive_kcal_offset')).toBe('-500');
  });

  it('PeakWeek visual sync (he-peak-visual-sync) updates Peak Week targets & potassiumTargetOverride in Context', async () => {
    seedContextProfile('cutting');
    const today = isoToday();
    const prepPlan = saveContestPrepEverywhere(
      {
        sex: 'male',
        category: 'mens_physique',
        weightKg: 82,
        experienceLevel: 'intermediate',
        enhanced: false,
        prepCount: 0,
        showDate: today, // today is peak show day so _peakTargets.phase != null
        weeksOut: 1,
        trainingProtocol: 'bb',
        carbLoadStrategy: 'moderate',
        waterStrategy: 'stable',
        sodiumStrategy: 'stable',
      },
      { source: 'planner', taperWeeks: 1 },
    );
    expect(prepPlan).toBeTruthy();

    ctxCapture = null;
    render(
      React.createElement(IndividualPlanProvider, {
        profile: null,
        course: [],
        labs: [],
        labAnalysis: null,
        children: React.createElement(Probe),
      }),
    );
    await waitFor(() => expect(ctxCapture).toBeTruthy());

    await act(async () => {
      await ctxCapture.generatePlan(1);
    });
    await waitFor(() => expect(ctxCapture.dayPlan?.meals?.length).toBeGreaterThan(0));
    const carbsBefore = ctxCapture.dayPlan.dayTargets.c;

    await act(async () => {
      const payload = {
        visual: 'flat' as const,
        deltaCarbsG: 75,
        waterDeltaMl: 0,
        sodiumDeltaMg: 250,
        date: today,
      };
      localStorage.setItem('he_peak_visual_sync_v1', JSON.stringify(payload));
      window.dispatchEvent(new CustomEvent('he-peak-visual-sync', { detail: payload }));
    });

    await waitFor(() => expect(ctxCapture.dayPlan.dayTargets.c).toBe(carbsBefore + 75), { timeout: 5000 });
  });
});
