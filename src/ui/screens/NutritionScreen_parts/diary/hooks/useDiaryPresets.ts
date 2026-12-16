import { useState, useCallback } from 'react';
import { readJSONArr } from '../../diary-storage-v2';
import { DIARY_SAVE_FAILED_TOAST } from '../diary-save-toast';

/**
 * safeSet исторически возвращает void и глотает QuotaExceededError, поэтому
 * успех проверяем по факту: значение должно реально оказаться в localStorage.
 */
function persistPresets(safeSet: (key: string, data: any) => void, key: string, value: unknown): boolean {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return false;
  }
  // safeSet может и проглотить ошибку, и бросить её — успех решает только чтение.
  try {
    safeSet(key, value);
  } catch {
    /* проверим фактическое значение ниже */
  }
  try {
    return localStorage.getItem(key) === serialized;
  } catch {
    return false;
  }
}

export function useDiaryPresets({
  diaryData,
  selectedDate,
  saveDiary,
  showToast,
  safeSet,
  extractQty,
}: {
  diaryData: Record<string, any>;
  selectedDate: string;
  saveDiary: (data: any) => boolean;
  showToast: (msg: string) => void;
  safeSet: (key: string, data: any) => void;
  extractQty: (item: any) => number;
}) {
  const [dayPresets, setDayPresets] = useState<any[]>(() => readJSONArr<any>('he_day_presets'));
  const [mealPresets, setMealPresets] = useState<any[]>(() => readJSONArr<any>('he_meal_presets'));
  const [presetDialog, setPresetDialog] = useState<{ meal: string; items: any[] } | null>(null);
  const [presetName, setPresetName] = useState('');
  const [dayPresetDialogOpen, setDayPresetDialogOpen] = useState(false);
  const [dayPresetName, setDayPresetName] = useState('');

  const savePreset = useCallback((meal: string, items: any[]) => {
    setPresetDialog({ meal, items });
    setPresetName(`${meal} (набор)`);
  }, []);

  const confirmSavePreset = useCallback(() => {
    if (!presetDialog) return;
    const name = presetName.trim();
    if (!name) {
      showToast('❌ Введите название');
      return;
    }
    const { items } = presetDialog;
    // Normalize to per-100g to fix "Не собирается набор еды" — previously saved scaled kcal directly
    const presetItems = items.map((i: any) => {
      const qty = extractQty(i);
      const factor = qty > 0 ? 100 / qty : 1;
      return {
        name: i.name,
        kcal: Math.round((i.kcal || 0) * factor),
        p: Math.round((i.p || 0) * factor * 10) / 10,
        f: Math.round((i.f || 0) * factor * 10) / 10,
        c: Math.round((i.c || 0) * factor * 10) / 10,
        qty,
        category: i.category,
        foodId: i.foodId,
        // Состав рецепта и микронутриенты — часть позиции: без них набор из
        // дневника терял раскладку блюда по продуктам и витамины.
        ...(i.recipe ? { recipe: i.recipe } : {}),
        ...(i.micros ? { micros: i.micros } : {}),
      };
    });
    const preset = { name, items: presetItems };
    const upd = [...mealPresets, preset];
    if (!persistPresets(safeSet, 'he_meal_presets', upd)) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    setMealPresets(upd);
    setPresetDialog(null);
    setPresetName('');
    showToast('✅ Набор сохранён');
  }, [presetDialog, presetName, mealPresets, extractQty, safeSet, showToast]);

  const saveDayPreset = useCallback(() => {
    const day = diaryData[selectedDate];
    if (!day?.meals || Object.keys(day.meals).length === 0) {
      showToast('❌ День пуст');
      return;
    }
    setDayPresetName(`Шаблон ${selectedDate}`);
    setDayPresetDialogOpen(true);
  }, [diaryData, selectedDate, showToast]);

  const confirmSaveDayPreset = useCallback(() => {
    const name = dayPresetName.trim();
    if (!name) {
      showToast('❌ Введите название');
      return;
    }
    const day = diaryData[selectedDate];
    if (!day?.meals) return;
    const upd = [...dayPresets, { name, meals: JSON.parse(JSON.stringify(day.meals)) }];
    if (!persistPresets(safeSet, 'he_day_presets', upd)) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    setDayPresets(upd);
    setDayPresetDialogOpen(false);
    setDayPresetName('');
    showToast('💾 Шаблон дня сохранён');
  }, [diaryData, selectedDate, dayPresets, dayPresetName, safeSet, showToast]);

  const loadDayPreset = useCallback(
    (preset: any) => {
      const data = { ...diaryData };
      // FIX button-audit: шаблон дописывался в объект дня из diaryData на месте —
      // при провале записи он всё равно был виден в памяти. Клонируем день/meals.
      const day = data[selectedDate]
        ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
        : { meals: {} as Record<string, any[]> };
      for (const [meal, items] of Object.entries(preset.meals as Record<string, any[]>)) {
        day.meals[meal] = [...(day.meals[meal] || [])];
        (day.meals[meal] as any).push(...JSON.parse(JSON.stringify(items)));
      }
      data[selectedDate] = day;
      // FIX button-audit: тост «шаблон добавлен» показывался даже при провале
      // записи — проверяем результат, как и остальные операции дня.
      if (saveDiary(data) === false) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return;
      }
      showToast(`✅ Шаблон "${preset.name}" добавлен`);
    },
    [diaryData, selectedDate, saveDiary, showToast],
  );

  const deleteMealPreset = useCallback(
    (index: number) => {
      const upd = mealPresets.filter((_, i) => i !== index);
      if (!persistPresets(safeSet, 'he_meal_presets', upd)) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return;
      }
      setMealPresets(upd);
      showToast('🗑 Набор удалён');
    },
    [mealPresets, safeSet, showToast],
  );

  const deleteDayPreset = useCallback(
    (index: number) => {
      const upd = dayPresets.filter((_, i) => i !== index);
      if (!persistPresets(safeSet, 'he_day_presets', upd)) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return;
      }
      setDayPresets(upd);
      showToast('🗑 Шаблон дня удалён');
    },
    [dayPresets, safeSet, showToast],
  );

  return {
    dayPresets,
    mealPresets,
    presetDialog,
    setPresetDialog,
    presetName,
    setPresetName,
    dayPresetDialogOpen,
    setDayPresetDialogOpen,
    dayPresetName,
    setDayPresetName,
    savePreset,
    confirmSavePreset,
    saveDayPreset,
    confirmSaveDayPreset,
    loadDayPreset,
    deleteMealPreset,
    deleteDayPreset,
  };
}
