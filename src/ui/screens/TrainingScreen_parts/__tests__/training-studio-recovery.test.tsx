import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { FOOD_DB } from '../../../../core/nutrition-database';

const { addStudioPhotoSpy } = vi.hoisted(() => ({ addStudioPhotoSpy: vi.fn() }));

vi.mock('../../../../engines/studios/photo-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/studios/photo-store')>();
  return {
    ...actual,
    addStudioPhoto: addStudioPhotoSpy,
  };
});

vi.mock('../../NutritionScreen_parts/ProteinKidneyPanel', async () => {
  const ctxMod = await import('../../NutritionScreen_parts/IndividualPlan/IndividualPlanContext');
  return {
    uacrToMgMmol: (v: number) => v,
    ProteinKidneyPanel: () => {
      const ctx = ctxMod.usePlanCtx();
      return (
        <div data-testid="mock-pk">
          {ctx.weight}|{ctx.height}|{ctx.age}|{ctx.sex}|{ctx.effectiveP}|{ctx.effectiveKcal}
          <button type="button" onClick={() => ctx.setManualKcal?.(2100)}>
            set-kcal
          </button>
        </div>
      );
    },
  };
});

import { StudioProteinKidneySection } from '../StudioProteinKidneySection';
import { StudioPeriMealSection } from '../StudioPeriMealSection';
import { StudioRecoveryMetabolicSection, resolveGoalWeightKg } from '../StudioRecoveryMetabolicSection';
import { TrainingStudioHub } from '../TrainingStudioHub';
import { getProfile, updateProfile } from '../../../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { saveEntry } from '../../../../engines/body-composition.engine';
import { readPlanTargets } from '../../NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { computePeriWorkoutNutrition } from '../../../../engines/nutrition-periworkout.engine';
import {
  readPeriSync,
  resolvePeriBudget,
  writePeriSync,
} from '../../NutritionScreen_parts/IndividualPlan/planner-peri-budget';
import { STUDIO_SECTION_COUNT, studioZoneSummary } from '../training-studios';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    delete (window as any).showToast;
  } catch {
    /* ignore */
  }
});

describe('StudioProteinKidneySection — PlanCtx-мост и KDIGO/what-if', () => {
  it('панель получает профиль (вес/рост/возраст/белок), а не 80/180/default', () => {
    updateProfile({
      settings: {
        personal: { weight: 92, height: 185, age: 41, sex: 'male' },
        nutrition: {
          manualTargets: { kcal: 2600, protein: 180, fat: 80, carbs: 300 },
          kbjuMode: 'manual',
          mealsCount: 5,
        },
        training: { primaryGoal: 'strength', daysPerWeek: 4 },
      },
    } as any);
    render(<StudioProteinKidneySection />);
    const text = screen.getByTestId('mock-pk').textContent || '';
    expect(text).toContain('92|185|41|male|180|2600');
    expect(text).not.toContain('80|180|30');
  });

  it('сеттер «применить потолок» пишет manualTargets/kbjuMode и публикует цели', () => {
    localStorage.setItem('he_plan_kbju_targets', JSON.stringify({ kcal: 2500, protein: 170, fats: 75, carbs: 280 }));
    updateProfile({
      settings: {
        personal: { weight: 88, height: 182, age: 35, sex: 'male' },
        nutrition: { kjbuMode: 'auto', mealsCount: 4 },
        training: { primaryGoal: 'strength' },
      },
    } as any);
    render(<StudioProteinKidneySection />);
    fireEvent.click(screen.getByText('set-kcal'));
    const nut = (getProfile()?.settings as any)?.nutrition;
    expect(nut.kbjuMode).toBe('manual');
    expect(nut.manualTargets.kcal).toBe(2100);
    expect(nut.manualTargets.protein).toBe(170);
    expect(readPlanTargets()?.kcal).toBe(2100);
    expect(readPlanTargets()?.protein).toBe(170);
  });

  it('KDIGO-сетка без данных честна: 18 клеток, ни одна не активна, статус «нужны анализы»', () => {
    render(<StudioProteinKidneySection />);
    const cells = document.querySelectorAll('.tstudio-kidney-cell');
    expect(cells.length).toBe(18);
    expect(document.body.textContent).toContain('нужны анализы');
    expect(document.querySelectorAll('.tstudio-kidney-cell[aria-current="true"]').length).toBe(0);
  });

  it('история/ввод общие с Питанием: сохранённый ввод отражается в what-if', () => {
    localStorage.setItem(
      'he_protein_kidney_input_v1',
      JSON.stringify({
        weightKg: 90,
        heightCm: 180,
        age: 38,
        sex: 'male',
        training: 'resistance',
        goal: 'maintain',
        proteinGPerDay: 180,
        waterMlPerDay: 2500,
      }),
    );
    render(<StudioProteinKidneySection />);
    expect(document.body.textContent).toContain('Потолок белка');
    expect(screen.getByLabelText('Белок г/сут')).toBeTruthy();
    // Потолок из сохранённого ввода (90 кг × 2.2 = 198), а не дефолт 160.
    expect((screen.getByLabelText('Белок г/сут') as HTMLInputElement).value).toBe('198');
    expect(document.body.textContent).toContain('2500');
  });
});

describe('StudioPeriMealSection — симметричная пара и паритет с движком', () => {
  it('пустые данные — честные прочерки, без выдуманных граммов', () => {
    render(<StudioPeriMealSection />);
    expect(document.body.textContent).toContain('Нет данных о тренировке');
    expect(document.body.textContent).toContain('До тренировки');
    expect(document.body.textContent).toContain('После тренировки');
    expect(document.body.textContent).toContain('—');
  });

  it('синхронизированная сессия: числа совпадают с computePeriWorkoutNutrition/resolvePeriBudget', () => {
    writePeriSync({
      source: 'plan',
      tonnageKg: 12000,
      durationMin: 70,
      intensity: 'medium',
      sets: 20,
      dayLabel: 'День A',
      signature: 'sig-1',
    } as any);
    const stored = readPeriSync();
    const prof: any = (getProfile()?.settings as any) || {};
    const bw = Number(prof?.personal?.weight) || Number(prof?.weight) || 80;
    const goal = prof?.training?.primaryGoal || prof?.primaryGoal || 'strength';
    const budget = resolvePeriBudget({
      bodyWeight: bw,
      goal,
      stored,
      ped: {
        hasInsulin: prof?.pharma?.hasInsulin,
        hasGH: prof?.pharma?.hasGH,
        hasIGF: prof?.pharma?.hasIGF,
        insulinIU: prof?.pharma?.insulinIU,
        ghIU: prof?.pharma?.ghIU,
      },
      fallback: undefined,
    });
    const plan = computePeriWorkoutNutrition({
      sessionVolume: 12000,
      durationMin: 70,
      bodyWeight: bw,
      goal,
      intensity: 'medium',
      ped: {
        hasInsulin: prof?.pharma?.hasInsulin,
        hasGH: prof?.pharma?.hasGH,
        hasIGF: prof?.pharma?.hasIGF,
        insulinIU: prof?.pharma?.insulinIU,
        ghIU: prof?.pharma?.ghIU,
      },
    });
    render(<StudioPeriMealSection />);
    const text = document.body.textContent || '';
    expect(text).toContain('из плана тренировок');
    const pre = budget ? budget.preCarbG : plan.pre.carbsG;
    const postC = budget ? budget.postCarbG : plan.post.carbsG;
    const postP = budget ? budget.postProteinG : plan.post.proteinG;
    expect(text).toContain(`${pre}г углеводов`);
    expect(text).toContain(`${postC} г углеводов + ${postP} г белка`);
  });

  it('postworkout-фокус визуально выделяет пост-колонку (data-focus/aria-current)', () => {
    render(<StudioPeriMealSection focus="post" />);
    const focused = document.querySelector('.tstudio-peri-card[data-focus="true"]');
    expect(focused).not.toBeNull();
    expect(focused?.textContent).toContain('После тренировки');
    expect(focused?.getAttribute('aria-current')).toBe('true');
  });

  it('R-06: кнопка «Записать» до тренировки создаёт дневник с нуля, пишет КБЖУ/дату/слот и тост', () => {
    const toastSpy = vi.fn();
    (window as any).showToast = toastSpy;
    writePeriSync({
      source: 'plan',
      tonnageKg: 12000,
      durationMin: 70,
      intensity: 'medium',
      sets: 20,
      dayLabel: 'День A',
      signature: 'sig-r06',
    } as any);
    const diaryUpdated = vi.fn();
    window.addEventListener('he-diary-updated', diaryUpdated);

    render(<StudioPeriMealSection />);
    const preCard = document.querySelectorAll('.tstudio-peri-card')[0] as HTMLElement;
    const suggestionName = preCard.querySelector('.tstudio-peri-suggestion-name')?.textContent || '';
    const logBtn = within(preCard).getAllByRole('button', { name: 'Записать' })[0];
    fireEvent.click(logBtn);
    window.removeEventListener('he-diary-updated', diaryUpdated);

    expect(diaryUpdated).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('nutrition_diary_v2')).not.toBeNull();
    const diary = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    expect(diary.__version).toBe(2);
    const day = diary[localIsoDate()];
    expect(day?.meals?.['До тренировки']).toHaveLength(1);
    const item = day.meals['До тренировки'][0];
    expect(item.name).toBe(suggestionName);
    expect(item.foodId).toBeTruthy();
    expect(item.time).toMatch(/^\d{2}:\d{2}$/);
    expect(item.source).toBe('db');
    const food = FOOD_DB.find((f) => f.id === item.foodId);
    expect(food).toBeDefined();
    expect(item.kcal).toBe(Math.round((food!.kcal * item.qty) / 100));
    expect(item.p).toBeCloseTo((food!.protein * item.qty) / 100, 1);
    expect(item.f).toBeCloseTo((food!.fat * item.qty) / 100, 1);
    expect(item.c).toBeCloseTo((food!.carbs * item.qty) / 100, 1);
    expect(toastSpy).toHaveBeenCalledWith(`Записано в дневник: ${item.name} · ${item.kcal} ккал`, 'success');
  });

  it('R-06: подсказка после тренировки пишется в слот «После тренировки»', () => {
    const toastSpy = vi.fn();
    (window as any).showToast = toastSpy;
    writePeriSync({
      source: 'plan',
      tonnageKg: 12000,
      durationMin: 70,
      intensity: 'medium',
      sets: 20,
      dayLabel: 'День A',
      signature: 'sig-r06-post',
    } as any);
    render(<StudioPeriMealSection />);
    const postCard = document.querySelectorAll('.tstudio-peri-card')[1] as HTMLElement;
    const logBtn = within(postCard).getAllByRole('button', { name: 'Записать' })[0];
    fireEvent.click(logBtn);

    const diary = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    const items = diary[localIsoDate()]?.meals?.['После тренировки'];
    expect(items).toHaveLength(1);
    expect(items[0].kcal).toBeGreaterThan(0);
    expect(toastSpy).toHaveBeenCalledWith(expect.stringMatching(/^Записано в дневник: .+ · \d+ ккал$/), 'success');
  });

  it('R-06: продукт без КБЖУ в FOOD_DB → ошибка, дневник не создаётся', () => {
    const toastSpy = vi.fn();
    (window as any).showToast = toastSpy;
    writePeriSync({
      source: 'plan',
      tonnageKg: 12000,
      durationMin: 70,
      intensity: 'medium',
      sets: 20,
      dayLabel: 'День A',
      signature: 'sig-r06-missing',
    } as any);
    render(<StudioPeriMealSection />);
    const preCard = document.querySelectorAll('.tstudio-peri-card')[0] as HTMLElement;
    const nameEl = preCard.querySelector('.tstudio-peri-suggestion-name')?.textContent || '';
    const originalFoods = [...FOOD_DB];
    for (let i = FOOD_DB.length - 1; i >= 0; i--) {
      if (FOOD_DB[i].name === nameEl) FOOD_DB.splice(i, 1);
    }
    try {
      const logBtn = within(preCard).getAllByRole('button', { name: 'Записать' })[0];
      fireEvent.click(logBtn);
    } finally {
      FOOD_DB.length = 0;
      FOOD_DB.push(...originalFoods);
    }
    expect(localStorage.getItem('nutrition_diary_v2')).toBeNull();
    expect(toastSpy).toHaveBeenCalledWith(`Не удалось найти КБЖУ для ${nameEl}`, 'error');
  });

  it('R-06: квота localStorage → честный тост об ошибке, без записи', () => {
    const toastSpy = vi.fn();
    (window as any).showToast = toastSpy;
    writePeriSync({
      source: 'plan',
      tonnageKg: 12000,
      durationMin: 70,
      intensity: 'medium',
      sets: 20,
      dayLabel: 'День A',
      signature: 'sig-r06-quota',
    } as any);
    render(<StudioPeriMealSection />);
    const preCard = document.querySelectorAll('.tstudio-peri-card')[0] as HTMLElement;
    const logBtn = within(preCard).getAllByRole('button', { name: 'Записать' })[0];
    const original = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'nutrition_diary_v2') throw new DOMException('quota', 'QuotaExceededError');
      original(key, value);
    });
    try {
      fireEvent.click(logBtn);
      expect(localStorage.getItem('nutrition_diary_v2')).toBeNull();
      expect(toastSpy).toHaveBeenCalledWith('Не сохранилось: хранилище переполнено', 'error');
    } finally {
      spy.mockRestore();
    }
  });

  it('R-10: Worksheet «Быстрый ввод еды» пишет распознанный текст в дневник за сегодня', () => {
    render(<StudioPeriMealSection />);
    expect(document.body.textContent).toContain('Быстрый ввод еды');
    const ta = screen.getByLabelText('Быстрый ввод еды текстом');
    fireEvent.click(screen.getByRole('button', { name: 'Завтрак' }));
    fireEvent.change(ta, { target: { value: 'банан' } });
    const quickSection = document.querySelector('.tstudio-fqa') as HTMLElement;
    expect(quickSection).not.toBeNull();
    fireEvent.click(within(quickSection).getByRole('button', { name: 'Добавить выбранные (1)' }));
    const diary = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    const saved = diary[localIsoDate()]?.meals?.['Завтрак'];
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('Банан');
    expect(saved[0].kcal).toBeGreaterThan(0);
  });
});

describe('StudioRecoveryMetabolicSection — восстановление и фото прогресса', () => {
  it('FileReader.onload после размонтирования не вызывает addStudioPhoto', async () => {
    addStudioPhotoSpy.mockReset();
    addStudioPhotoSpy.mockResolvedValue({ ok: true, photos: [] });
    const readers: Array<{
      result: string | null;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      readAsDataURL: () => void;
    }> = [];
    class FakeFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        readers.push(this);
      }
    }
    vi.stubGlobal('FileReader', FakeFileReader as any);
    try {
      let view!: ReturnType<typeof render>;
      await act(async () => {
        view = render(<StudioRecoveryMetabolicSection />);
      });
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      const file = new File(['x'], 'photo.png', { type: 'image/png' });
      fireEvent.change(input, { target: { files: [file] } });
      expect(readers).toHaveLength(1);
      view.unmount();
      readers[0].result = 'data:image/png;base64,AAA';
      act(() => {
        readers[0].onload?.();
      });
      expect(addStudioPhotoSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('недельный чек-ин/микронутриенты/замеры/метаболика монтируются', async () => {
    // Фото прогресса подгружаются асинхронно из хранилища — ждём завершения
    // эффекта внутри act, чтобы не было предупреждений о setState вне act.
    await act(async () => {
      render(<StudioRecoveryMetabolicSection />);
    });
    const text = document.body.textContent || '';
    expect(text).toContain('Недельный чек-ин');
    expect(text).toContain('Микронутриенты');
    expect(text).toContain('Замеры и фото');
    expect(text).toContain('Метаболика Pro');
  });

  it('R-03: цель по весу из профиля (settings.goals.targetWeight) доходит до карточки замеров и даёт ETA', async () => {
    updateProfile({
      settings: {
        personal: { weight: 84.5, height: 180, age: 35, sex: 'male' },
        goals: { targetWeight: 80 },
        training: { primaryGoal: 'strength' },
      },
    } as any);
    saveEntry({ date: '2026-12-01', weightKg: 86, bodyFatPercent: 20 });
    saveEntry({ date: '2026-12-08', weightKg: 85.5, bodyFatPercent: 20 });
    saveEntry({ date: '2026-12-15', weightKg: 85, bodyFatPercent: 20 });
    saveEntry({ date: '2026-12-22', weightKg: 84.5, bodyFatPercent: 20 });
    await act(async () => {
      render(<StudioRecoveryMetabolicSection />);
    });
    const text = (document.body.textContent || '').replace(/\s+/g, ' ');
    // 21 день, Δ = −1.5 кг → темп −0.5 кг/нед; projectWeight от 84.5 до 80 → 9 нед.
    expect(text).toContain('цель 80 кг — ориентировочно через 9 нед (при текущем темпе)');
  });

  it('R-03: цель из дневника he_diary_goals.weightKg даёт ETA, если в профиле goals.targetWeight пусто', async () => {
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 80 }));
    updateProfile({
      settings: {
        personal: { weight: 84.5, height: 180, age: 35, sex: 'male' },
        training: { primaryGoal: 'strength' },
      },
    } as any);
    saveEntry({ date: '2026-12-01', weightKg: 86, bodyFatPercent: 20 });
    saveEntry({ date: '2026-12-08', weightKg: 85.5, bodyFatPercent: 20 });
    saveEntry({ date: '2026-12-15', weightKg: 85, bodyFatPercent: 20 });
    saveEntry({ date: '2026-12-22', weightKg: 84.5, bodyFatPercent: 20 });
    await act(async () => {
      render(<StudioRecoveryMetabolicSection />);
    });
    const text = (document.body.textContent || '').replace(/\s+/g, ' ');
    expect(text).toContain('цель 80 кг — ориентировочно через 9 нед (при текущем темпе)');
  });

  it('R-03: без цели по весу карточка замеров честно показывает «—» и «цель по весу не задана»', async () => {
    updateProfile({
      settings: {
        personal: { weight: 84.5, height: 180, age: 35, sex: 'male' },
        training: { primaryGoal: 'strength' },
      },
    } as any);
    saveEntry({ date: '2026-12-01', weightKg: 86 });
    saveEntry({ date: '2026-12-22', weightKg: 84.5 });
    await act(async () => {
      render(<StudioRecoveryMetabolicSection />);
    });
    const etaRow = document.querySelector('[data-metric="goal-eta"]') as HTMLElement | null;
    expect(etaRow).not.toBeNull();
    expect(etaRow?.textContent).toContain('—');
    expect(document.body.textContent).toContain('нет данных для прогноза — цель по весу не задана');
  });

  it('R-03: недельный чек-ин получает ту же цель из settings.goals.targetWeight (near-target сценарий)', async () => {
    const today = localIsoDate();
    updateProfile({
      settings: {
        personal: { weight: 84.5, height: 180, age: 35, sex: 'male' },
        goals: { targetWeight: 84 },
        nutrition: { goal: 'cut' },
        training: { primaryGoal: 'strength' },
      },
    } as any);
    saveEntry({ date: shiftIsoDate(today, -13), weightKg: 86.5 });
    saveEntry({ date: shiftIsoDate(today, -10), weightKg: 86.2 });
    saveEntry({ date: shiftIsoDate(today, -7), weightKg: 86.0 });
    saveEntry({ date: shiftIsoDate(today, -3), weightKg: 84.8 });
    saveEntry({ date: today, weightKg: 84.5 });
    const diaryDays: Record<string, unknown> = {};
    for (let i = 0; i < 7; i++) {
      diaryDays[shiftIsoDate(today, -i)] = {
        meals: { breakfast: [{ name: 'Тест', kcal: 2000, p: 150, f: 60, c: 240 }] },
      };
    }
    localStorage.setItem('nutrition_diary_v2', JSON.stringify(diaryDays));
    await act(async () => {
      render(<StudioRecoveryMetabolicSection />);
    });
    const text = (document.body.textContent || '').replace(/\s+/g, ' ');
    // Текущий вес 84.5 кг при цели 84 кг (≤1,5 кг) включает near-target ветку чек-ина.
    expect(text).toContain('до цели ≤1,5 кг');
  });
});

describe('resolveGoalWeightKg — единый резолвер цели по весу', () => {
  it('канон settings.goals.targetWeight важнее дневника, затем дневник he_diary_goals, затем legacy-поля', () => {
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 78 }));
    expect(resolveGoalWeightKg({ goals: { targetWeight: 80 } })).toBe(80);
    expect(resolveGoalWeightKg({ settings: { goals: { targetWeight: 79 } } })).toBe(79);
    expect(resolveGoalWeightKg({ goals: { targetWeight: 80 }, nutrition: { targetWeightKg: 82 } })).toBe(80);
    // Канона нет — берём цель из дневника he_diary_goals.weightKg.
    expect(resolveGoalWeightKg({ personal: { weight: 85 } })).toBe(78);

    localStorage.removeItem('he_diary_goals');
    // Дневника нет — legacy-поля.
    expect(resolveGoalWeightKg({ nutrition: { targetWeightKg: 82 } })).toBe(82);
    expect(resolveGoalWeightKg({ goals: { targetWeightKg: 81 } })).toBe(81);
    // Нет валидной цели — честный null.
    expect(resolveGoalWeightKg({ goals: { targetWeight: 0 } })).toBeNull();
    expect(resolveGoalWeightKg({})).toBeNull();
    expect(resolveGoalWeightKg(undefined)).toBeNull();
  });
});

describe('Студия восстановления — оболочка и память раздела', () => {
  it('4 раздела, сводка 7 студий · 21 калькулятор (HS «Здоровье» 8 + JT «Триггерные точки»)', () => {
    expect(STUDIO_SECTION_COUNT).toBe(21);
    expect(studioZoneSummary()).toBe('7 студий · 21 калькуляторов');
    const { container } = render(<TrainingStudioHub studioId="recovery" requestId={1} />);
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(4);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Студия восстановления');
  });
});
