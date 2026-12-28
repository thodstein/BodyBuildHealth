import { useState, useCallback, useEffect } from 'react';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import { fillMissingMicros, quantityToGrams } from '../../../../../engines/nutrition-ocr-parser';
import { addFiberMicros } from '../../../../../core/nutrition-micros';
import { mergeMealsFromPrevious, previousDateKey } from '../diary-quick-repeat';
import { withDiaryItemQty } from '../diary-item-qty';
import { DIARY_SAVE_FAILED_TOAST } from '../diary-save-toast';
import { isValidItemTime, stampDiaryItem } from '../diary-item-stamp';
import { getProfile } from '../../../../../core/profile-manager';
import { pickPlanDayForDate, planDayKindLabel, readPlanForDiary } from '../../IndividualPlan/plan-day-targets';

export interface DiaryConfirmRequest {
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}
export type DiaryConfirmFn = (req: DiaryConfirmRequest) => void;

/** Снимок приёма на момент копирования: от выбранной даты больше не зависит. */
type CopyBuffer = { sourceDate: string; meal: string; items: any[] };
type CopiedDayBuffer = { sourceDate: string; meals: Record<string, any[]> };
type UndoSnapshot =
  | { kind: 'item'; date: string; meal: string; idx: number; item: any; label: string }
  | { kind: 'day'; date: string; day: any; label: string };

export function useDiaryDayOps({
  diaryData,
  selectedDate,
  saveDiary,
  showToast,
  safeSet,
  requestConfirm,
}: {
  diaryData: Record<string, any>;
  selectedDate: string;
  saveDiary: (data: any) => boolean;
  showToast: (msg: string) => void;
  safeSet: (key: string, data: any) => void;
  requestConfirm?: DiaryConfirmFn;
}) {
  const [editItem, setEditItem] = useState<{ meal: string; idx: number; item: any } | null>(null);
  const [editQty, setEditQty] = useState(100);
  /** Время приёма из редактора порции ('HH:MM'); пусто = время записи не трогаем. */
  const [editTime, setEditTime] = useState('');
  const [editTargetMeal, setEditTargetMeal] = useState('');
  // FIX (аудит NUT-36): снимок последнего удаления для «↩ Вернуть».
  const [undoDeleteState, setUndoDeleteState] = useState<UndoSnapshot | null>(null);
  useEffect(() => {
    if (!undoDeleteState) return;
    const t = setTimeout(() => setUndoDeleteState(null), 6000);
    return () => clearTimeout(t);
  }, [undoDeleteState]);
  const [copySource, setCopySourceState] = useState<string | null>(null);
  // FIX button-audit: «Копировать приём» запоминало только имя приёма, а вставка
  // читала приём из ТЕКУЩЕГО дня — после смены даты копировался приём дня-получателя.
  // Держим снимок позиций: он снят с дня-источника и от selectedDate не зависит.
  const [copyBuffer, setCopyBuffer] = useState<CopyBuffer | null>(null);
  // Публичный сеттер гасит и снимок: «✕» в баннере должен очищать буфер целиком.
  const setCopySource = useCallback((meal: string | null) => {
    setCopySourceState(meal);
    if (!meal) setCopyBuffer(null);
  }, []);
  const [copiedDayBuffer, setCopiedDayBuffer] = useState<CopiedDayBuffer | null>(null);
  const copiedDay = copiedDayBuffer?.sourceDate ?? null;
  const [clearDayConfirmOpen, setClearDayConfirmOpen] = useState(false);
  const [foodPatterns, setFoodPatterns] = useState<Record<string, string[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_food_patterns') || '{}');
    } catch {
      return {};
    }
  });
  const [foodTriggers, setFoodTriggers] = useState<Record<string, string[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_food_triggers') || '{}');
    } catch {
      return {};
    }
  });
  const [mealMood, setMealMood] = useState<Record<string, { satiety: number; enjoyment: number; note: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_meal_mood') || '{}');
    } catch {
      return {};
    }
  });

  const deleteItem = useCallback(
    (meal: string, idx: number) => {
      const data = { ...diaryData };
      const day = data[selectedDate];
      if (!day?.meals?.[meal]) return;
      const _removed = day.meals[meal][idx];
      if (!_removed) return;
      const _undoSnapshot: UndoSnapshot = {
        kind: 'item',
        date: selectedDate,
        meal,
        idx,
        item: JSON.parse(JSON.stringify(_removed)),
        label: String(_removed?.name || 'запись'),
      };
      const meals = {
        ...day.meals,
        [meal]: day.meals[meal].filter((_: any, i: number) => i !== idx),
      };
      // Удалили последнюю позицию приёма — его заметка больше не висит сиротой.
      const notes = day.mealNotes ? { ...day.mealNotes } : undefined;
      if (meals[meal].length === 0) {
        delete meals[meal];
        if (notes) delete notes[meal];
      }
      if (Object.keys(meals).length === 0 && (!notes || Object.keys(notes).length === 0)) delete data[selectedDate];
      else {
        const nextDay: any = { ...day, meals };
        if (notes && Object.keys(notes).length > 0) nextDay.mealNotes = notes;
        else delete nextDay.mealNotes;
        data[selectedDate] = nextDay;
      }
      if (saveDiary(data) === false) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return;
      }
      setUndoDeleteState(_undoSnapshot);
      showToast(`🗑 Удалено: ${_undoSnapshot.label}`);
    },
    [diaryData, selectedDate, saveDiary, showToast],
  );

  const undoDelete = useCallback(() => {
    if (!undoDeleteState) return false;
    const data = { ...diaryData };
    if (undoDeleteState.kind === 'day') {
      data[undoDeleteState.date] = undoDeleteState.day;
    } else {
      const curDay = data[undoDeleteState.date]
        ? { ...data[undoDeleteState.date], meals: { ...(data[undoDeleteState.date].meals || {}) } }
        : { meals: {} as Record<string, any[]> };
      const list = Array.isArray(curDay.meals[undoDeleteState.meal]) ? [...curDay.meals[undoDeleteState.meal]] : [];
      const insertAt = Math.max(0, Math.min(undoDeleteState.idx, list.length));
      list.splice(insertAt, 0, undoDeleteState.item);
      curDay.meals[undoDeleteState.meal] = list;
      data[undoDeleteState.date] = curDay;
    }
    if (saveDiary(data) === false) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return false;
    }
    const label = undoDeleteState.label;
    setUndoDeleteState(null);
    showToast(`↩ Восстановлено: ${label}`);
    return true;
  }, [undoDeleteState, diaryData, saveDiary, showToast]);
  const dismissUndoDelete = useCallback(() => setUndoDeleteState(null), []);

  const clearDay = useCallback(() => {
    if (!diaryData[selectedDate]) return;
    setClearDayConfirmOpen(true);
  }, [diaryData, selectedDate]);

  const confirmClearDay = useCallback(() => {
    const prevDay = diaryData[selectedDate] ? JSON.parse(JSON.stringify(diaryData[selectedDate])) : null;
    const data = { ...diaryData };
    delete data[selectedDate];
    if (saveDiary(data) === false) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    setClearDayConfirmOpen(false);
    if (prevDay) {
      setUndoDeleteState({ kind: 'day', date: selectedDate, day: prevDay, label: `День ${selectedDate}` });
    }
    showToast('🗑 День очищен');
  }, [diaryData, selectedDate, saveDiary, showToast]);

  const openEdit = useCallback((meal: string, idx: number, item: any) => {
    setEditItem({ meal, idx, item });
    setEditTargetMeal(meal);
    // qty бывает и строкой «100 г» (продукты), и числом (рецепт из «Кухни»).
    const match =
      typeof item.qty === 'number'
        ? String(Math.round(item.qty))
        : String(item.qty ?? '').match(/(\d+(?:[.,]\d+)?)/)?.[1];
    setEditQty(match ? Number.parseFloat(match.replace(',', '.')) : 100);
    setEditTime(isValidItemTime(item?.time) ? item.time : '');
  }, []);

  const saveEdit = useCallback(() => {
    if (!editItem) return;
    const data = { ...diaryData };
    if (!data[selectedDate]?.meals?.[editItem.meal]) return;
    const day = data[selectedDate];
    const sourceItems = [...day.meals[editItem.meal]];
    const current = sourceItems[editItem.idx];
    if (!current) return;
    // Пересчёт порции живёт в `diary-item-qty`: тем же кодом правит запись
    // виджет, иначе дневник и домашний экран показывали бы разные числа.
    const updatedItem = {
      ...withDiaryItemQty(current, editQty),
      ...(isValidItemTime(editTime) ? { time: editTime } : {}),
    };
    const targetMeal = (editTargetMeal || editItem.meal).trim() || editItem.meal;
    const moved = targetMeal !== editItem.meal;
    const nextMeals: Record<string, any[]> = { ...day.meals };
    if (!moved) {
      sourceItems[editItem.idx] = updatedItem;
      nextMeals[editItem.meal] = sourceItems;
    } else {
      sourceItems.splice(editItem.idx, 1);
      if (sourceItems.length === 0) delete nextMeals[editItem.meal];
      else nextMeals[editItem.meal] = sourceItems;
      const destItems = Array.isArray(nextMeals[targetMeal]) ? [...nextMeals[targetMeal]] : [];
      destItems.push(updatedItem);
      nextMeals[targetMeal] = destItems;
    }
    data[selectedDate] = { ...day, meals: nextMeals };
    // FIX button-audit: при провале записи редактор остаётся открытым, а
    // «Количество обновлено» не показывается — иначе цифры расходятся.
    if (saveDiary(data) === false) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    setEditItem(null);
    showToast(moved ? `✅ Перенесено в «${targetMeal}»` : '✅ Количество обновлено');
  }, [editItem, editTargetMeal, diaryData, selectedDate, editQty, editTime, saveDiary, showToast]);

  const duplicateEditItem = useCallback(() => {
    if (!editItem) return;
    const data = { ...diaryData };
    const day = data[selectedDate]
      ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
      : { meals: {} as Record<string, any[]> };
    const clonedItem = {
      ...withDiaryItemQty(editItem.item, editQty),
      ...(isValidItemTime(editTime) ? { time: editTime } : {}),
    };
    const targetMeal = (editTargetMeal || editItem.meal).trim() || editItem.meal;
    day.meals[targetMeal] = [...(day.meals[targetMeal] || []), clonedItem];
    data[selectedDate] = day;
    if (saveDiary(data) === false) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    setEditItem(null);
    showToast(`📋 Скопировано в «${targetMeal}»`);
  }, [editItem, editTargetMeal, diaryData, selectedDate, editQty, editTime, saveDiary, showToast]);

  const copyMeal = useCallback(
    (meal: string) => {
      // FIX button-audit: раньше запоминалось только имя приёма — теперь снимок позиций.
      const items = diaryData[selectedDate]?.meals?.[meal];
      if (!Array.isArray(items) || items.length === 0) {
        showToast('❌ Приём пуст — копировать нечего');
        return;
      }
      setCopyBuffer({ sourceDate: selectedDate, meal, items: JSON.parse(JSON.stringify(items)) });
      setCopySourceState(meal);
      showToast(`📋 «${meal}» за ${selectedDate} скопирован. Выберите день.`);
    },
    [diaryData, selectedDate, showToast],
  );

  const pasteMeal = useCallback(
    (targetDate: string) => {
      // Буфер — снимок дня-источника, а не поиск приёма в текущем selectedDate.
      if (!copyBuffer) {
        showToast('❌ Буфер пуст — скопируйте приём сначала');
        return;
      }
      const applyPaste = () => {
        const data = { ...diaryData };
        // Копируем день и meals, чтобы не мутировать объект из diaryData на месте.
        const day = data[targetDate]
          ? { ...data[targetDate], meals: { ...(data[targetDate].meals || {}) } }
          : { meals: {} };
        day.meals[copyBuffer.meal] = JSON.parse(JSON.stringify(copyBuffer.items));
        data[targetDate] = day;
        // FIX button-audit: буфер чистим только после подтверждённой записи —
        // иначе провал quota оставлял пользователя без копии приёма.
        if (saveDiary(data) === false) {
          showToast(DIARY_SAVE_FAILED_TOAST);
          return;
        }
        setCopyBuffer(null);
        setCopySourceState(null);
        showToast(`✅ Вставлено в ${targetDate}`);
      };
      const _prevItems = Array.isArray(diaryData[targetDate]?.meals?.[copyBuffer.meal])
        ? diaryData[targetDate].meals[copyBuffer.meal]
        : [];
      // FIX button-audit (ревью-2): вставка молча ЗАМЕНЯЛА приём в целевом дне. Спрашиваем,
      // если там уже что-то есть; «Отмена» оставляет день нетронутым.
      if (_prevItems.length > 0 && requestConfirm) {
        requestConfirm({
          title: 'Заменить приём пищи?',
          body: `В «${copyBuffer.meal}» за ${targetDate} уже есть ${_prevItems.length} поз. Заменить их копией из ${copyBuffer.sourceDate ?? 'дня-источника'}?`,
          confirmLabel: 'Заменить',
          onConfirm: applyPaste,
        });
        return;
      }
      applyPaste();
    },
    [copyBuffer, diaryData, requestConfirm, saveDiary, showToast],
  );

  const copyDay = useCallback(() => {
    const meals = diaryData[selectedDate]?.meals;
    if (!meals || Object.keys(meals).length === 0) {
      showToast('❌ День пуст');
      return;
    }
    setCopiedDayBuffer({ sourceDate: selectedDate, meals: JSON.parse(JSON.stringify(meals)) });
    showToast(`📋 День ${selectedDate} скопирован — выберите дату и Вставить`);
  }, [diaryData, selectedDate, showToast]);

  const pasteDay = useCallback(
    (targetDate: string) => {
      if (!copiedDayBuffer) {
        showToast('❌ Буфер пуст — скопируйте день сначала');
        return;
      }
      const applyPasteDay = () => {
        const data = { ...diaryData };
        data[targetDate] = { meals: JSON.parse(JSON.stringify(copiedDayBuffer.meals)) };
        if (saveDiary(data) === false) {
          showToast(DIARY_SAVE_FAILED_TOAST);
          return;
        }
        const srcDate = copiedDayBuffer.sourceDate;
        setCopiedDayBuffer(null);
        showToast(`✅ День ${srcDate} → ${targetDate}`);
      };
      const targetItems = Object.values(diaryData[targetDate]?.meals || {}).reduce(
        (n: number, items: any) => n + (Array.isArray(items) ? items.length : 0),
        0,
      );
      if (targetItems > 0 && requestConfirm) {
        requestConfirm({
          title: 'Заменить день?',
          body: `В дне ${targetDate} уже есть записи (${targetItems} поз.). Заменить его копией дня ${copiedDayBuffer.sourceDate}?`,
          confirmLabel: 'Заменить',
          onConfirm: applyPasteDay,
        });
        return;
      }
      applyPasteDay();
    },
    [copiedDayBuffer, diaryData, requestConfirm, saveDiary, showToast],
  );

  /**
   * «Как вчера»: переносит приёмы предыдущего дня в выбранный.
   * Только добавление, дубликаты (то же имя и количество) пропускаются —
   * повторное нажатие не удваивает калории.
   */
  const repeatPreviousDay = useCallback(() => {
    const sourceDate = previousDateKey(selectedDate);
    const source = diaryData[sourceDate]?.meals as Record<string, any[]> | undefined;
    if (!source || Object.keys(source).length === 0) {
      showToast(`❌ За ${sourceDate} записей нет`);
      return;
    }
    const target = diaryData[selectedDate]?.meals as Record<string, any[]> | undefined;
    const { meals, added, skipped } = mergeMealsFromPrevious(target, source);
    if (added === 0) {
      showToast('ℹ️ Всё уже перенесено — дубликатов нет');
      return;
    }
    const data = { ...diaryData };
    data[selectedDate] = { ...(data[selectedDate] || {}), meals };
    // FIX button-audit: не показываем «перенесено», если запись провалилась.
    if (saveDiary(data) === false) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    showToast(`↩ Из ${sourceDate}: +${added} поз.${skipped > 0 ? ` (${skipped} уже были)` : ''}`);
  }, [diaryData, selectedDate, saveDiary, showToast]);

  const saveMealMood = useCallback(
    (date: string, mood: { satiety: number; enjoyment: number; note: string }) => {
      const upd = { ...mealMood, [date]: mood };
      setMealMood(upd);
      safeSet('he_meal_mood', upd);
    },
    [mealMood, safeSet],
  );

  /**
   * Заметка к приёму пищи (DiaryDay.mealNotes[meal]). Пустая строка удаляет заметку.
   * Запись только через saveDiary с проверкой результата — quota-ошибка не теряет данные молча.
   */
  const saveMealNote = useCallback(
    (meal: string, note: string) => {
      const mealName = String(meal || '').trim();
      if (!mealName) return;
      const text = String(note || '')
        .trim()
        .slice(0, 300);
      const prevDay = diaryData[selectedDate];
      if (!prevDay?.meals?.[mealName]) {
        showToast('❌ Приём не найден');
        return;
      }
      const prevNotes: Record<string, string> = { ...(prevDay.mealNotes || {}) };
      if (text) prevNotes[mealName] = text;
      else delete prevNotes[mealName];
      const nextDay: any = { ...prevDay };
      if (Object.keys(prevNotes).length > 0) nextDay.mealNotes = prevNotes;
      else delete nextDay.mealNotes;
      const data = { ...diaryData, [selectedDate]: nextDay };
      if (saveDiary(data) === false) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return;
      }
      showToast(text ? `📝 Заметка к «${mealName}» сохранена` : `📝 Заметка к «${mealName}» удалена`);
    },
    [diaryData, selectedDate, saveDiary, showToast],
  );

  const savePatterns = useCallback(
    (date: string, patterns: string[]) => {
      const upd = { ...foodPatterns, [date]: patterns };
      setFoodPatterns(upd);
      safeSet('he_food_patterns', upd);
    },
    [foodPatterns, safeSet],
  );

  const saveTriggers = useCallback(
    (date: string, triggers: string[]) => {
      const upd = { ...foodTriggers, [date]: triggers };
      setFoodTriggers(upd);
      safeSet('he_food_triggers', upd);
    },
    [foodTriggers, safeSet],
  );

  const importFromPlan = useCallback(() => {
    try {
      // Активный план → последний сохранённый; день подбираем под ВЫБРАННУЮ дату
      // (недельный/3-дневный цикл от даты плана), а не всегда dayPlan.
      const plan = readPlanForDiary();
      if (!plan) {
        showToast('❌ Нет сохранённых планов');
        return;
      }
      let goal = 'maintenance';
      let bodyFatPct: number | null = null;
      let sex: 'male' | 'female' | undefined;
      try {
        const settings: any = getProfile()?.settings;
        goal =
          settings?.goals?.primaryGoal || settings?.lifestyle?.goal || settings?.training?.primaryGoal || 'maintenance';
        const bf = Number(settings?.personal?.bodyFatPct ?? settings?.personal?.bodyFat);
        bodyFatPct = Number.isFinite(bf) && bf > 0 ? bf : null;
        sex = settings?.personal?.sex === 'female' ? 'female' : settings?.personal?.sex === 'male' ? 'male' : undefined;
      } catch {
        /* профиль необязателен */
      }
      const picked = pickPlanDayForDate(plan, selectedDate, { goal, bodyFatPct, sex });
      const pickedDay = picked?.day || plan.dayPlan || plan.weekPlan?.days?.[0] || plan.threeDayPlan?.days?.[0] || null;
      const meals = Array.isArray(pickedDay?.meals) ? pickedDay.meals : [];
      if (meals.length === 0) {
        showToast('❌ План пуст — нет приёмов');
        return;
      }
      const dayKindLabel = picked ? planDayKindLabel(picked.kind) : null;
      const applyPlanImport = () => {
        const data = { ...diaryData };
        // FIX button-audit: план дописывался в объект дня из diaryData на месте —
        // при провале записи импорт всё равно оставался видимым в памяти.
        const day = data[selectedDate]
          ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
          : { meals: {} as Record<string, any[]> };
        meals.forEach((m: any) => {
          const label = m.label || 'Приём пищи';
          day.meals[label] = [...(day.meals[label] || [])];
          (Array.isArray(m.items) ? m.items : []).forEach((it: any) => {
            // Позиции плана приходят без микросов: клетчатку берём из каталога,
            // остальные микро импорт плана не дополняет (это его прежнее поведение).
            const planFoodId = it.id || it.foodId;
            const planFood =
              (planFoodId ? FOOD_DB.find((f) => f.id === planFoodId) : undefined) ||
              FOOD_DB.find((f) => f.name.toLowerCase() === String(it.name || '').toLowerCase());
            day.meals[label].push(
              stampDiaryItem(
                {
                  name: it.name,
                  qty: Number(it.amount) || 100,
                  kcal: it.kcal || 0,
                  p: it.p || 0,
                  f: it.f || 0,
                  c: it.c || 0,
                  category: it.category,
                  foodId: it.id || it.foodId,
                  micros: addFiberMicros(it.micros, planFood as any, Number(it.amount) || 100),
                },
                { source: 'plan' },
              ),
            );
          });
        });
        data[selectedDate] = day;
        if (saveDiary(data) === false) {
          showToast(DIARY_SAVE_FAILED_TOAST);
          return;
        }
        showToast(`✅ Импортировано из плана${dayKindLabel ? ` (${dayKindLabel})` : ''}`);
      };
      // FIX (аудит NUT-07): повторное «Из плана» молча удваивало день. Спрашиваем, если
      // в выбранном дне уже есть записи; отмена не трогает данные.
      const _existingCount = Object.values(diaryData[selectedDate]?.meals || {}).reduce(
        (s: number, arr: any) => s + (Array.isArray(arr) ? arr.length : 0),
        0,
      );
      if (_existingCount > 0 && requestConfirm) {
        requestConfirm({
          title: 'Импорт из плана',
          body: `В дневнике уже ${_existingCount} записей. Импорт плана добавит их поверх — продолжить?`,
          confirmLabel: 'Добавить',
          onConfirm: applyPlanImport,
        });
        return;
      }
      applyPlanImport();
    } catch {
      showToast('❌ Ошибка импорта плана');
    }
  }, [diaryData, requestConfirm, selectedDate, saveDiary, showToast]);

  const fillDayMicros = useCallback(() => {
    const data = { ...diaryData };
    const day = data[selectedDate];
    if (!day?.meals) return;
    // FIX button-audit: микросы писались в объекты позиций diaryData на месте —
    // при провале записи «дополнено» оставалось только в памяти.
    const meals: Record<string, any[]> = {};
    (Object.entries(day.meals) as Array<[string, any[]]>).forEach(([meal, items]) => {
      meals[meal] = items.map((item: any) => {
        const food = FOOD_DB.find((f) => f.id === item.foodId) || FOOD_DB.find((f) => f.name === item.name);
        const grams = quantityToGrams(String(item.qty || '100 г'), food);
        return { ...item, micros: fillMissingMicros(item.name, grams, item.micros) };
      });
    });
    data[selectedDate] = { ...day, meals };
    if (saveDiary(data) === false) {
      showToast(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    showToast('✨ Микронутриенты дополнены');
  }, [diaryData, selectedDate, saveDiary, showToast]);

  return {
    editItem,
    setEditItem,
    editQty,
    setEditQty,
    editTime,
    setEditTime,
    editTargetMeal,
    setEditTargetMeal,
    copySource,
    setCopySource,
    copiedDay,
    clearDayConfirmOpen,
    setClearDayConfirmOpen,
    foodPatterns,
    foodTriggers,
    mealMood,
    deleteItem,
    undoDelete,
    undoDeleteState,
    dismissUndoDelete,
    clearDay,
    confirmClearDay,
    openEdit,
    saveEdit,
    duplicateEditItem,
    copyMeal,
    pasteMeal,
    copyDay,
    pasteDay,
    repeatPreviousDay,
    saveMealMood,
    saveMealNote,
    savePatterns,
    saveTriggers,
    importFromPlan,
    fillDayMicros,
  };
}
