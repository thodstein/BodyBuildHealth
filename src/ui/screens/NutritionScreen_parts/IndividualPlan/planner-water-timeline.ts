/**
 * planner-water-timeline.ts — водный таймлайн дня (P1-фикс «объём ≠ цель»).
 *
 * Раньше таймлайн собирался прямо в контексте: утренний приём был фиксирован на 07:30,
 * вечерний — на 21:00 (независимо от времени подъёма/сна), а сумма строк не равнялась
 * объявленной цели воды (её считали отдельно). Теперь цель и таймлайн — ОДИН источник:
 * `buildWaterTarget` даёт объём, `buildWaterTimeline` раскладывает РОВНО этот объём.
 */
export interface WaterMealSlot {
  time: string;
  label: string;
}

export interface WaterTimelineArgs {
  weightKg: number;
  meals: WaterMealSlot[];
  isTrainingDay: boolean;
  trainStart?: string;
  /** Длительность сессии, мин (по умолчанию 60). */
  trainDurationMin?: number;
  intensity?: 'low' | 'medium' | 'high';
  wakeTime?: string;
  bedTime?: string;
  /** Доплата к цели сверх 35 мл/кг и пота (фарма/клетчатка) — чтобы карточка и таймлайн
   *  показывали ОДНО число. */
  extraMl?: number;
}

export interface WaterEntry {
  time: string;
  ml: number;
  note: string;
}

const toMin = (t?: string): number | null => {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

const fmt = (min: number): string => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Пот за тренировку, мл/ч по интенсивности (35 мл/кг — базовая потребность). */
export function sweatMlPerHour(intensity: 'low' | 'medium' | 'high' = 'medium'): number {
  return intensity === 'high' ? 1500 : intensity === 'medium' ? 1000 : 600;
}

/** Целевой объём воды дня, мл: база 35 мл/кг + пот тренировки. */
export function buildWaterTarget(args: WaterTimelineArgs): { totalMl: number; sweatMl: number } {
  const w = Number(args.weightKg) > 0 ? Number(args.weightKg) : 80;
  const sweatMl = args.isTrainingDay
    ? Math.round(sweatMlPerHour(args.intensity) * (Math.max(20, Number(args.trainDurationMin) || 60) / 60))
    : 0;
  return { totalMl: Math.round(w * 35) + sweatMl + Math.max(0, Math.round(Number(args.extraMl) || 0)), sweatMl };
}

/**
 * Раскладка объёма по дню. Инварианты (закреплены тестом):
 *  - сумма `ml` === `buildWaterTarget().totalMl` (ровно, без «примерно»);
 *  - утренний приём — от времени подъёма, вечерний — за 1–2 ч до сна;
 *  - предтрен — за 60 мин до старта, послетрен — после окончания сессии;
 *  - ни одна строка не отрицательна, все времена в формате HH:MM и по возрастанию.
 */
export function buildWaterTimeline(args: WaterTimelineArgs): WaterEntry[] {
  const { totalMl, sweatMl } = buildWaterTarget(args);
  const wake = toMin(args.wakeTime) ?? 7 * 60 + 30;
  const bed = toMin(args.bedTime) ?? 23 * 60;
  const entries: WaterEntry[] = [];

  const push = (min: number, ml: number, note: string) => {
    if (ml > 0) entries.push({ time: fmt(min), ml: Math.round(ml), note });
  };

  // 1. Утро — 500 мл (не больше 20 % дневного объёма).
  push(wake, Math.min(500, Math.round(totalMl * 0.2)), 'Утро: сразу после пробуждения');

  // 2. Приёмы пищи — равные порции из остатка (первый меньше, чтобы не дублировать утро).
  const slots = Math.max(1, args.meals.length);
  const postMl = args.isTrainingDay ? Math.min(800, 400 + Math.round(sweatMl * 0.5)) : 0;
  const preMl = args.isTrainingDay ? 500 : 0;
  // Резерв под вечер — 300 мл (или меньше, если день короткий).
  const eveningMl = Math.min(300, Math.round(totalMl * 0.1));
  const morningMl = Math.min(500, Math.round(totalMl * 0.2));
  const mealBudget = Math.max(0, totalMl - morningMl - preMl - postMl - eveningMl);
  const perMeal = Math.round(mealBudget / slots);
  let distributed = morningMl + preMl + postMl + eveningMl;

  args.meals.forEach((mt, i) => {
    const min = toMin(mt.time);
    if (min === null) return;
    const ml = i === slots - 1 ? Math.max(0, mealBudget - perMeal * (slots - 1)) : perMeal;
    distributed += ml;
    push(min, ml, `${mt.label}: вода к приёму`);
  });

  // 3. Тренировка: предтрен за час, послетрен после сессии.
  if (args.isTrainingDay && preMl > 0) {
    const start = toMin(args.trainStart) ?? 18 * 60;
    const preMin = Math.max(wake, start - 60);
    push(preMin, preMl, 'За 60 мин до тренировки');
    const end = start + Math.max(20, Number(args.trainDurationMin) || 60);
    push(
      end,
      postMl,
      'После тренировки: восстановление' +
        (sweatMl > 800 ? ` (пот ~${sweatMl} мл — добавьте электролиты: Na/K/Mg)` : ''),
    );
  }

  // 4. Вечер — за 90 мин до сна (учитываем сон после полуночи 00:00–03:59).
  const bedEff = bed < wake ? bed + 1440 : bed;
  push(Math.max(wake + 60, bedEff - 90), eveningMl, 'Вечер: не позже чем за 1–2 ч до сна');

  // 5. Одно время — одна строка: подъём/приём/предтрен/сон могут совпасть
  // (аудит P3: 20/2000 дублей). Сумма при этом сохраняется.
  const byTime = new Map<string, WaterEntry>();
  for (const e of entries) {
    const prev = byTime.get(e.time);
    if (prev) {
      prev.ml += e.ml;
      if (!prev.note.includes(e.note)) prev.note = `${prev.note}; ${e.note}`;
    } else {
      byTime.set(e.time, { ...e });
    }
  }
  entries.length = 0;
  entries.push(...[...byTime.values()].sort((a, b) => (toMin(a.time) ?? 0) - (toMin(b.time) ?? 0)));

  // 6. Выравниваем сумму ровно к цели: остаток отдаём самому крупному приёму.
  const sum = entries.reduce((s, e) => s + e.ml, 0);
  let diff = totalMl - sum;
  if (diff !== 0 && entries.length > 0) {
    const idx = entries.reduce((best, e, i) => (e.ml > entries[best].ml ? i : best), 0);
    const next = entries[idx].ml + diff;
    if (next > 0) entries[idx] = { ...entries[idx], ml: next };
    else {
      // Отнимать нечего (цель меньше зарезервированного) — режем по строкам сверху.
      let rest = -diff;
      for (let i = entries.length - 1; i >= 0 && rest > 0; i--) {
        const cut = Math.min(entries[i].ml, rest);
        entries[i] = { ...entries[i], ml: entries[i].ml - cut };
        rest -= cut;
      }
      diff = 0;
    }
  }
  void distributed;
  return entries.filter((e) => e.ml > 0).sort((a, b) => toMin(a.time)! - toMin(b.time)!);
}
