/**
 * planner-bb-nutrition.ts — чистая логика применения ББ-плана к дневным целям питания (Ф4.25).
 *
 * Читается из заметки `he_bb_nutrition_note` (калораж + трен-дни для циклирования
 * углеводов). Выделена в чистую функцию для тестируемости: IndividualPlanContext
 * вызывает её и добавляет breakdown-заметки в цели дня.
 */

import { reconcileDayTargets } from './planner-target-reconciler';

export interface BBNutritionNote {
  kcal?: number;
  trainDays?: number[];
  heavyDays?: number[];
  insulinIU?: number;
  insulinCarbsG?: number;
  weeklySets?: number;
  text?: string;
}

export interface BBNutritionTargetsInput {
  protein: number;
  fats: number;
  carbs: number;
  bbNote: BBNutritionNote | null;
  todayDow?: number; // Пн=1 .. Вс=7; по умолчанию сегодня
  /** Калораж цели из buildDayTargets (в manual-режиме — введённое пользователем значение).
   *  В locked-режиме возвращается как есть; без него — Atwater от макросов. */
  kcal?: number;
  /** Ручной режим КБЖУ: пользователь задал точные цели — ББ-план НЕ сдвигает
   *  углеводы/жиры по трен-дням и НЕ подменяет калораж (только заметки). */
  locked?: boolean;
}

export interface BBNutritionTargetsResult {
  protein: number;
  fats: number;
  carbs: number;
  kcal: number;
  isTrainToday: boolean | null; // null = без циклирования (нет трен-дней)
  breakdown: string[];
}

const dowToday = (): number => new Date().getDay() || 7;

export function applyBBNutritionToTargets(input: BBNutritionTargetsInput): BBNutritionTargetsResult {
  const note = input.bbNote;
  const breakdown: string[] = [];
  const trainDays = Array.isArray(note?.trainDays) && (note!.trainDays as number[]).length ? (note!.trainDays as number[]) : null;
  const isTrainToday = trainDays ? trainDays.includes(input.todayDow ?? dowToday()) : null;
  let fats = input.fats;
  let carbs = input.carbs;
  if (isTrainToday != null) {
    if (input.locked) {
      // Ручной КБЖУ: цели пользователя неприкосновенны — циклирование не применяем.
      breakdown.push(`⚡ ББ-план: ${isTrainToday ? 'трен-день' : 'день отдыха'} — циклирование углеводов НЕ применяется (ручной режим КБЖУ).`);
    } else {
      const shiftG = isTrainToday ? 30 : -25;
      carbs = Math.max(20, Math.round(input.carbs + shiftG));
      if (isTrainToday && note?.insulinCarbsG && note.insulinCarbsG > 0 && carbs < note.insulinCarbsG) {
        carbs = Math.round(note.insulinCarbsG);
        breakdown.push(`💉 Окно инсулина (${note.insulinIU ?? '?'} МЕ): углеводы в трен-день не ниже ${carbs} г (10 г/МЕ).`);
      }
      fats = Math.max(35, Math.round(input.fats - (shiftG * 4) / 9));
      breakdown.push(`⚡ ББ-план: ${isTrainToday ? 'трен-день' : 'день отдыха'} — углеводы ${isTrainToday ? '+' : ''}${shiftG} г (циклирование по трен-дням плана).`);
    }
  }
  const atwater = Math.round(input.protein * 4 + carbs * 4 + fats * 9);
  const bbKcal = (note && note.kcal != null && Number.isFinite(note.kcal) && (note.kcal as number) > 0) ? Math.round(note.kcal as number) : null;
  const manualKcal = (input.kcal != null && Number.isFinite(input.kcal) && input.kcal > 0) ? Math.round(input.kcal) : null;
  let protein = input.protein;
  let kcal: number;
  if (input.locked) {
    kcal = manualKcal ?? atwater;
  } else if (bbKcal && Math.abs(bbKcal - atwater) / Math.max(1, atwater) <= 0.15) {
    // Выравниваем макросы под bbKcal (<=0.5% по Atwater), если расхождение в пределах ±15% sanity-коридора
    const rec = reconcileDayTargets({ kcal: bbKcal, p: protein, f: fats, c: carbs, priority: 'kcal', minFatG: 30, minCarbG: 20 });
    kcal = rec.kcal;
    protein = rec.p;
    fats = rec.f;
    carbs = rec.c;
  } else {
    kcal = atwater;
  }
  if (bbKcal) {
    breakdown.push(input.locked
      ? `🎯 Целевой калораж ББ-плана: ${bbKcal} ккал — справочно (ручной режим КБЖУ, цели не подменяются); объём ~${note?.weeklySets ?? '—'} сетов/нед.`
      : `🎯 Целевой калораж ББ-плана: ${bbKcal} ккал (применён с Atwater-выравниванием БЖУ → ${kcal} ккал); объём ~${note?.weeklySets ?? '—'} сетов/нед.`);
  }
  return { protein, fats, carbs, kcal, isTrainToday, breakdown };
}
