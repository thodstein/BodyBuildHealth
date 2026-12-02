/**
 * use-diary-presets.test.tsx — честный отчёт о записи наборов и шаблонов дня.
 *
 * `safeSet` в дневнике исторически глотает QuotaExceededError, а хук всё равно
 * показывал «сохранено». Здесь проверяем: успех — только после фактической
 * записи в localStorage, при квоте — ошибка и открытый диалог.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDiaryPresets } from '../useDiaryPresets';
import { DIARY_SAVE_FAILED_TOAST } from '../../diary-save-toast';

const items = [{ name: 'Курица', kcal: 165, p: 31, f: 3.6, c: 0, qty: 100 }];

function quotaError(): Error {
  const err = new Error('Quota exceeded');
  err.name = 'QuotaExceededError';
  return err;
}

function setup() {
  const showToast = vi.fn();
  // Как в useDiaryToast: ошибка записи не пробрасывается наружу.
  const safeSet = (key: string, data: any) => {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      /* quota */
    }
  };
  const hook = renderHook(() =>
    useDiaryPresets({
      diaryData: { '2026-12-02': { meals: { lunch: [items[0]] } } },
      selectedDate: '2026-12-02',
      saveDiary: () => true,
      showToast,
      safeSet,
      extractQty: (item: any) => item.qty ?? 100,
    }),
  );
  return { ...hook, showToast };
}

describe('useDiaryPresets: запись без ложного успеха', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('после реальной записи набора показывает успех', () => {
    const { result, showToast } = setup();

    act(() => result.current.savePreset('lunch', items));
    act(() => result.current.confirmSavePreset());

    expect(JSON.parse(localStorage.getItem('he_meal_presets') || '[]')).toHaveLength(1);
    expect(showToast).toHaveBeenCalledWith('✅ Набор сохранён');
    expect(result.current.presetDialog).toBeNull();
  });

  it('при квоте не рапортует об успехе и оставляет диалог набора открытым', () => {
    const { result, showToast } = setup();

    act(() => result.current.savePreset('lunch', items));
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw quotaError();
    });
    act(() => result.current.confirmSavePreset());

    expect(showToast).toHaveBeenCalledWith(DIARY_SAVE_FAILED_TOAST);
    expect(showToast).not.toHaveBeenCalledWith('✅ Набор сохранён');
    expect(result.current.presetDialog).not.toBeNull();
    expect(localStorage.getItem('he_meal_presets')).toBeNull();
  });

  it('при квоте шаблон дня не рапортует об успехе и не закрывает диалог', () => {
    const { result, showToast } = setup();

    act(() => result.current.saveDayPreset());
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw quotaError();
    });
    act(() => result.current.confirmSaveDayPreset());

    expect(showToast).toHaveBeenCalledWith(DIARY_SAVE_FAILED_TOAST);
    expect(showToast).not.toHaveBeenCalledWith('💾 Шаблон дня сохранён');
    expect(result.current.dayPresetDialogOpen).toBe(true);
    expect(localStorage.getItem('he_day_presets')).toBeNull();
  });
});
