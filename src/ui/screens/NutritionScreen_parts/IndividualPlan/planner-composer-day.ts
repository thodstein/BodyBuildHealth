/**
 * planner-composer-day.ts — какой день показывает компоновщик и в какой он пишет.
 *
 * FIX button-audit (2026-11-29): в `MealComposer` день и `dayIdx` считались по отдельности —
 * рендерился `dayPlan`, а `renderMealList` получал `selectedDayIndex + 7 / + 1` и мутировал
 * week/three-копию (`_resolvePlanDay`). Итог: в 3/7-дневном виде вес, время и удаление приёма
 * меняли другой день, а на экране оставался прежний — «нажал, ничего не произошло».
 *
 * Конвенция `dayIdx` — как в `IndividualPlanContext._resolvePlanDay`:
 * 0 — `dayPlan`, 1..3 — `threeDayPlan.days[dayIdx-1]`, 7..13 — `weekPlan.days[dayIdx-7]`.
 */
export type ComposerDayKind = 'day' | 'three' | 'week';

export interface ComposerDayInput {
  planDays: number;
  selectedDayIndex: number;
  dayPlan?: any;
  threeDayPlan?: any;
  weekPlan?: any;
}

export interface ComposerDay {
  /** Куда писать правку. */
  kind: ComposerDayKind;
  /** dayIdx в конвенции `_resolvePlanDay` (0/1..3/7..13). */
  dayIdx: number;
  /** День, который нужно и рендерить, и мутировать. */
  day: any;
}

export function resolveComposerDay(input: ComposerDayInput): ComposerDay {
  const { planDays, selectedDayIndex, dayPlan, threeDayPlan, weekPlan } = input;
  const idx = Number.isFinite(selectedDayIndex) && selectedDayIndex >= 0 ? Math.floor(selectedDayIndex) : 0;
  if (planDays === 7) {
    const day = weekPlan?.days?.[idx];
    if (day) return { kind: 'week', dayIdx: idx + 7, day };
    return { kind: 'day', dayIdx: 0, day: dayPlan ?? null };
  }
  if (planDays === 3) {
    const three = threeDayPlan?.days?.[idx];
    if (three) return { kind: 'three', dayIdx: idx + 1, day: three };
    const weekFallback = weekPlan?.days?.[idx];
    if (weekFallback) return { kind: 'week', dayIdx: idx + 7, day: weekFallback };
    return { kind: 'day', dayIdx: 0, day: dayPlan ?? null };
  }
  return { kind: 'day', dayIdx: 0, day: dayPlan ?? null };
}
