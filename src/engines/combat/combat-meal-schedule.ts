/**
 * combat-meal-schedule.ts — раскладка дневных макросов по приёмам (PRO-6).
 *
 * Это НЕ меню продуктов: движок делит уже посчитанные КБЖУ на 4–5 окон,
 * чтобы спортсмен видел, как разложить их по дню. Что именно есть — решает
 * он сам. Никаких «типичных» граммов здесь не появляется: вход либо есть
 * целиком, либо ответа нет (null), а не правдоподобная выдумка.
 */

export interface MealSlot {
  id: string;
  title: string;
  time: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  note?: string;
}

export interface MealSchedule {
  slots: MealSlot[];
  kcal: number;
  note: string;
}

/** Подпись раскладки: одинаковый смысл для UI, печати и тестов. */
export const MEAL_SCHEDULE_NOTE =
  'Равномерная раскладка по приёмам — не меню продуктов; распределение можно сдвинуть под тренировку.';

type SlotDef = { id: string; title: string; time: string };

const SLOTS_4: SlotDef[] = [
  { id: 'breakfast', title: 'Завтрак', time: '08:00' },
  { id: 'lunch', title: 'Обед', time: '13:00' },
  { id: 'pre_workout', title: 'Предтренировочный', time: '16:30' },
  { id: 'dinner', title: 'Ужин', time: '20:00' },
];

const POST_WORKOUT: SlotDef = { id: 'post_workout', title: 'Послетренировочный', time: '18:30' };

/** Поровну; слоты целые, остаток — в первый приём, чтобы сумма точно совпала с округлённым днём. */
function splitEven(total: number, parts: number): number[] {
  const rounded = Math.round(total);
  const base = Math.floor(rounded / parts);
  const rest = rounded - base * parts;
  const out = new Array<number>(parts).fill(base);
  out[0] = base + rest;
  return out;
}

const positive = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * Равномерная раскладка дневных макросов по 4–5 приёмам. Не меню продуктов.
 *
 * @returns null, если хотя бы один из КБЖУ не конечен или ≤0: делить «ничего»
 * на приёмы — значит показать правдоподобные нули вместо честного «нет данных».
 * Также null, если `meals` задан и это не 4 и не 5 — никаких тихих 4 слотов.
 */
export function buildMealSchedule(input: {
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  meals?: number;
}): MealSchedule | null {
  const { kcal, proteinG, carbsG, fatG } = input;
  if (!positive(kcal) || !positive(proteinG) || !positive(carbsG) || !positive(fatG)) return null;

  const requestedMeals = input.meals === undefined ? 4 : input.meals;
  if (requestedMeals !== 4 && requestedMeals !== 5) return null;

  const defs = requestedMeals === 5 ? [...SLOTS_4.slice(0, 3), POST_WORKOUT, SLOTS_4[3]] : SLOTS_4;
  const parts = defs.length;
  const kcals = splitEven(kcal, parts);
  const proteins = splitEven(proteinG, parts);
  const carbs = splitEven(carbsG, parts);
  const fats = splitEven(fatG, parts);

  return {
    slots: defs.map((def, i) => ({
      ...def,
      kcal: kcals[i],
      proteinG: proteins[i],
      carbsG: carbs[i],
      fatG: fats[i],
    })),
    kcal: Math.round(kcal),
    note: MEAL_SCHEDULE_NOTE,
  };
}
