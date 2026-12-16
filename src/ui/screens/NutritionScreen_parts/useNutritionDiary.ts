/**
 * Custom hook for nutrition diary state management.
 * Centralizes all diary logic with React state, localStorage sync, and error handling.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { localIsoDate } from '../../../core/local-date';
import {
  readDiaryV2,
  writeDiaryV2,
  addMealEntryV2,
  removeMealEntryV2,
  deleteDayV2,
  getDayV2,
  exportDiaryJSON,
  importDiaryJSON,
  exportDiaryCSV,
  getStorageInfo,
  clearDiaryV2,
  type DiaryDay,
  type DiaryMealItem,
  type DiaryData,
  StorageQuotaError,
} from './diary-storage-v2';

export interface UseNutritionDiaryOptions {
  initialDate?: string; // ISO date string
  autoSave?: boolean; // default: true
}

export interface UseNutritionDiaryReturn {
  // State
  diary: DiaryData;
  currentDate: string;
  currentDay: DiaryDay | undefined;
  isLoading: boolean;
  error: string | null;
  
  // Actions
  setCurrentDate: (date: string) => void;
  addEntry: (mealType: string, item: DiaryMealItem) => void;
  removeEntry: (mealType: string, index: number) => void;
  updateEntry: (mealType: string, index: number, item: DiaryMealItem) => void;
  clearDay: () => void;
  clearAll: () => void;
  
  // Import/Export
  exportJSON: () => string;
  importJSON: (json: string) => { success: boolean; error?: string };
  exportCSV: () => string;
  
  // Info
  getStorageInfo: () => { daysStored: number; estimatedSizeKB: number; version: number };
  recalculateDay: () => void;
}

export function useNutritionDiary(options: UseNutritionDiaryOptions = {}): UseNutritionDiaryReturn {
  const { initialDate = localIsoDate(), autoSave = true } = options;
  
  const [diary, setDiary] = useState<DiaryData>(() => readDiaryV2());
  const diaryRef = useRef<DiaryData>(diary);
  diaryRef.current = diary;
  const [currentDate, setCurrentDate] = useState(initialDate);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Sync from localStorage on mount and storage events
  useEffect(() => {
    const loadData = () => {
      const fresh = readDiaryV2();
      diaryRef.current = fresh;
      setDiary(fresh);
    };
    loadData();
    
    const handler = (e: StorageEvent) => {
      if (e.key === 'nutrition_diary_v2') loadData();
    };
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener('storage', handler);
    };
  }, []);
  
  // Derived state
  const currentDay = diary[currentDate];
  
  // Diary writes are synchronous so callers can immediately read the updated data.
  const saveDiary = useCallback((data: DiaryData) => {
    if (!autoSave) return;
    try {
      writeDiaryV2(data);
      setError(null);
    } catch (e) {
      if (e instanceof StorageQuotaError) {
        setError('Хранилище переполнено. Экспортируйте данные и очистите старые записи.');
      } else {
        setError('Ошибка сохранения дневника');
      }
    }
  }, [autoSave]);
  
  // Actions (compute next from diaryRef.current synchronously so consecutive
  // updates in the same React batch AND synchronous localStorage reads see it)
  const addEntry = useCallback((mealType: string, item: DiaryMealItem) => {
    setError(null);
    const next = { ...diaryRef.current };
    if (!next[currentDate]) next[currentDate] = { meals: {} };
    else next[currentDate] = { ...next[currentDate], meals: { ...next[currentDate].meals } };
    if (!next[currentDate].meals[mealType]) next[currentDate].meals[mealType] = [];
    next[currentDate].meals[mealType] = [...next[currentDate].meals[mealType], item];
    diaryRef.current = next;
    setDiary(next);
    saveDiary(next);
  }, [currentDate, saveDiary]);
  
  const removeEntry = useCallback((mealType: string, index: number) => {
    setError(null);
    const prev = diaryRef.current;
    if (!prev[currentDate]?.meals[mealType]) return;
    const next = { ...prev };
    next[currentDate] = { ...next[currentDate] };
    next[currentDate].meals = { ...next[currentDate].meals };
    next[currentDate].meals[mealType] = [...next[currentDate].meals[mealType]];
    next[currentDate].meals[mealType].splice(index, 1);
    if (next[currentDate].meals[mealType].length === 0) {
      delete next[currentDate].meals[mealType];
    }
    if (Object.keys(next[currentDate].meals).length === 0) {
      delete next[currentDate];
    }
    diaryRef.current = next;
    setDiary(next);
    saveDiary(next);
  }, [currentDate, saveDiary]);
  
  const updateEntry = useCallback((mealType: string, index: number, item: DiaryMealItem) => {
    setError(null);
    const prev = diaryRef.current;
    if (!prev[currentDate]?.meals[mealType]?.[index]) return;
    const next = { ...prev };
    next[currentDate] = { ...next[currentDate] };
    next[currentDate].meals = { ...next[currentDate].meals };
    next[currentDate].meals[mealType] = [...next[currentDate].meals[mealType]];
    next[currentDate].meals[mealType][index] = item;
    diaryRef.current = next;
    setDiary(next);
    saveDiary(next);
  }, [currentDate, saveDiary]);
  
  const clearDay = useCallback(() => {
    setError(null);
    const next = { ...diaryRef.current };
    delete next[currentDate];
    diaryRef.current = next;
    setDiary(next);
    saveDiary(next);
  }, [currentDate, saveDiary]);
  
  const clearAll = useCallback(() => {
    setError(null);
    diaryRef.current = {};
    setDiary({});
    try {
      clearDiaryV2();
    } catch {
      setError('Ошибка очистки дневника');
    }
  }, []);
  
  const recalculateDay = useCallback(() => {
    // Force re-read from localStorage (useful after external changes)
    const fresh = readDiaryV2();
    diaryRef.current = fresh;
    setDiary(fresh);
  }, []);
  
  return {
    diary,
    currentDate,
    currentDay,
    isLoading,
    error,
    setCurrentDate,
    addEntry,
    removeEntry,
    updateEntry,
    clearDay,
    clearAll,
    exportJSON: () => {
      setError(null);
      try {
        return exportDiaryJSON();
      } catch {
        setError('Ошибка экспорта');
        return '';
      }
    },
    importJSON: (json: string) => {
      setError(null);
      const result = importDiaryJSON(json);
      if (result.success) setDiary(readDiaryV2());
      else setError(result.error || 'Ошибка импорта');
      return result;
    },
    exportCSV: () => {
      setError(null);
      try {
        return exportDiaryCSV();
      } catch {
        setError('Ошибка экспорта CSV');
        return '';
      }
    },
    getStorageInfo: () => {
      try {
        return getStorageInfo();
      } catch {
        return { daysStored: 0, estimatedSizeKB: 0, version: 0 };
      }
    },
    recalculateDay,
  };
}

// Helper hook for frequently used foods
export function useRecentFoods(diary: DiaryData, topN: number = 10): DiaryMealItem[] {
  return useMemo(() => {
    const dates = Object.keys(diary).sort().reverse();
    const seen = new Set<string>();
    const out: DiaryMealItem[] = [];
    for (const d of dates) {
      const day = diary[d];
      if (!day?.meals) continue;
      // reverse meals to get most recent first within day
      const meals = Object.values(day.meals).flat().reverse();
      for (const it of meals) {
        if (seen.has(it.name)) continue;
        seen.add(it.name);
        out.push(it);
        if (out.length >= topN) return out;
      }
    }
    return out;
  }, [diary, topN]);
}

export function useFrequentFoods(diary: DiaryData, topN: number = 10): DiaryMealItem[] {
  return useMemo(() => {
    const counts = new Map<string, { item: DiaryMealItem; count: number; lastDate: string }>();
    const sortedDates = Object.keys(diary || {}).sort();
    for (const date of sortedDates) {
      const day = diary[date];
      if (!day?.meals || typeof day.meals !== 'object') continue;
      for (const items of Object.values(day.meals)) {
        if (!Array.isArray(items)) continue;
        for (const item of items) {
          const key = item.name;
          const existing = counts.get(key);
          if (existing) {
            existing.count++;
            if (date >= existing.lastDate) {
              existing.item = item;
              existing.lastDate = date;
            }
          } else {
            counts.set(key, { item, count: 1, lastDate: date });
          }
        }
      }
    }
    
    const sorted = Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, topN)
      .map((entry) => entry.item);
    
    return sorted;
  }, [diary, topN]);
}

// Helper hook for daily totals
export function useDailyTotals(day: DiaryDay | undefined): { kcal: number; p: number; f: number; c: number; items: number } {
  return useMemo(() => {
    if (!day?.meals) return { kcal: 0, p: 0, f: 0, c: 0, items: 0 };
    
    let kcal = 0, p = 0, f = 0, c = 0, items = 0;
    for (const mealItems of Object.values(day.meals)) {
      for (const item of mealItems) {
        kcal += item.kcal || 0;
        p += item.p || 0;
        f += item.f || 0;
        c += item.c || 0;
        items++;
      }
    }
    
    return { kcal: Math.round(kcal), p: Math.round(p), f: Math.round(f), c: Math.round(c), items };
  }, [day]);
}
