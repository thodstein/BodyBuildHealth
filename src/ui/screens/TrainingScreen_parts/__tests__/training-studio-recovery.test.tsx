import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';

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
import { StudioRecoveryMetabolicSection } from '../StudioRecoveryMetabolicSection';
import { TrainingStudioHub } from '../TrainingStudioHub';
import { getProfile, updateProfile } from '../../../../core/profile-manager';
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
});

describe('Студия восстановления — оболочка и память раздела', () => {
  it('4 раздела, сводка 6 студий · 12 калькуляторов', () => {
    expect(STUDIO_SECTION_COUNT).toBe(12);
    expect(studioZoneSummary()).toBe('6 студий · 12 калькуляторов');
    const { container } = render(<TrainingStudioHub studioId="recovery" requestId={1} />);
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(4);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Студия восстановления');
  });
});
