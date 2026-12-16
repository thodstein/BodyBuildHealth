import { useState, useMemo, useEffect } from 'react';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import { aggregateDiaryMicros } from '../../diary-storage';
import { calcMealQuality, getQualityLabel } from '../../../../../engines/nutrition-quality.engine';
import { useRecentFoods } from '../../useNutritionDiary';
import { formatDate, parseDateOnly } from '../../../../../core/utils/date-utils';
import { resolveFavorites } from '../food-favorites';
import { readSelectedDiaryDate, setSelectedDiaryDate } from '../diary-selected-date';

const EMPTY_MEALS: Record<string, any[]> = {};

export function useDiaryDay({ diaryData, refreshKey }: { diaryData: Record<string, any>; refreshKey: number }) {
  // FIX (аудит NUT-37): дата переживает переход на «Кухню»/«Избранное» —
  // рецепт попадёт в тот день, который пользователь видел в дневнике.
  const [selectedDate, setSelectedDate] = useState(() => readSelectedDiaryDate());
  // Запоминаем дату после рендера (side effect не внутри updater: StrictMode
  // вызывает updater дважды, писать localStorage оттуда нельзя).
  useEffect(() => {
    setSelectedDiaryDate(selectedDate);
  }, [selectedDate]);

  // Автопереход на новый день: пока приложение открыто через полночь, «сегодня»
  // должно стать новым днём, иначе дневник и hero показывают вчерашние цифры
  // до перезапуска. Если пользователь сам ушёл на другую дату — не трогаем.
  useEffect(() => {
    let lastToday = formatDate(new Date());
    const sync = () => {
      const today = formatDate(new Date());
      if (today === lastToday) return;
      const prevToday = lastToday;
      lastToday = today;
      setSelectedDate((prev) => (prev === prevToday ? today : prev));
    };
    const id = window.setInterval(sync, 60_000);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const weekStart = useMemo(() => {
    const d = parseDateOnly(selectedDate);
    const day = d.getDay();
    d.setDate(d.getDate() - day + (day === 0 ? -6 : 1));
    return d;
  }, [selectedDate]);
  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(weekStart);
        d.setDate(d.getDate() + i);
        return formatDate(d);
      }),
    [weekStart],
  );

  const dayMeals = diaryData[selectedDate]?.meals || EMPTY_MEALS;

  const dayTotals = useMemo(() => {
    try {
      const items = Object.values(dayMeals)
        .filter(Array.isArray)
        .flat()
        .filter((i: any) => i && typeof i === 'object');
      return {
        kcal: items.reduce((s: number, i: any) => s + (i.kcal || 0), 0),
        p: items.reduce((s: number, i: any) => s + (i.p || 0), 0),
        f: items.reduce((s: number, i: any) => s + (i.f || 0), 0),
        c: items.reduce((s: number, i: any) => s + (i.c || 0), 0),
      };
    } catch {
      return { kcal: 0, p: 0, f: 0, c: 0 };
    }
  }, [dayMeals, diaryData, refreshKey]);

  const dayMicros = useMemo(() => aggregateDiaryMicros(diaryData[selectedDate]), [diaryData, selectedDate, refreshKey]);

  const mealQuality = useMemo(() => {
    try {
      const items = Object.values(dayMeals).flat() as any[];
      if (items.length === 0) return null;
      return calcMealQuality(items);
    } catch {
      return null;
    }
  }, [dayMeals, refreshKey]);

  // Per-product usefulness from bb_quality_score stored in diary entries
  const dayQuality = useMemo(() => {
    try {
      const items = Object.values(dayMeals)
        .flat()
        .filter((i: any) => i && typeof i === 'object') as any[];
      if (items.length === 0) return null;
      let totalScore = 0;
      let scoredCount = 0;
      const perProduct: Array<{ name: string; score?: number; label: string; color: string }> = [];
      items.forEach((item: any) => {
        let score: number | undefined = item.qualityScore;
        if (score == null && item.foodId) {
          const food = FOOD_DB.find((f) => f.id === item.foodId);
          score = food?.bb_quality_score;
        }
        if (score == null && item.name) {
          const food = FOOD_DB.find((f) => f.name.toLowerCase() === (item.name || '').toLowerCase());
          score = food?.bb_quality_score;
        }
        if (score != null && Number.isFinite(score)) {
          totalScore += score;
          scoredCount++;
          const { label, color } = getQualityLabel(score * 10); // scale 1-10 → 0-100
          perProduct.push({ name: item.name, score, label, color });
        }
      });
      const avg = scoredCount > 0 ? Math.round((totalScore / scoredCount) * 10) / 10 : null;
      return { avg, scoredCount, total: items.length, perProduct };
    } catch {
      return null;
    }
  }, [dayMeals, refreshKey]);

  const favoriteFoods = useMemo(() => resolveFavorites(), [refreshKey]);

  const recentFoods = useRecentFoods(diaryData as any, 10);

  return {
    selectedDate,
    setSelectedDate,
    weekStart,
    weekDays,
    dayMeals,
    dayTotals,
    dayMicros,
    mealQuality,
    dayQuality,
    favoriteFoods,
    recentFoods,
  };
}
