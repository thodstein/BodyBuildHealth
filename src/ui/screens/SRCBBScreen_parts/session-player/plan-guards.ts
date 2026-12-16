/**
 * plan-guards.ts — предикаты плана плеера (чистые, без React).
 *
 * Вынесено из SessionPlayer.tsx: правило «свой вес» нужно и плееру, и строкам
 * упражнений, но оно не зависит от состояния компонента.
 */

import { isBodyweightExercise } from '../../../../engines/movement-pattern';
import { isCatalogBodyweightExerciseName } from '../../../../engines/user-program/program-store';

/** Минимум полей упражнения, который нужен предикату (без импорта типа из плеера). */
export interface PlanExerciseLike {
  name: string;
  isBodyweight?: boolean;
}

/**
 * Плановый вес 0 — это «свой вес», только если упражнение действительно без отягощения
 * (турник, брусья, отжимания). Если план молча отдал 0 для штанги, подход без введённого
 * веса должен упасть с видимой ошибкой, а не записаться как BW с тоннажем 0.
 */
export const planIsBodyweight = (ex: PlanExerciseLike, planWeight: number): boolean =>
  ex.isBodyweight === true ||
  (Number(planWeight) <= 0 && (isBodyweightExercise({ name: ex.name }) || isCatalogBodyweightExerciseName(ex.name)));

/**
 * Плановый отдых: явный 0 — «без отдыха», отсутствующее/битое значение — undefined.
 * Дубликат локального `validPlanRestSec` плеера для чистого резолвера отдыха.
 */
function validRestSeconds(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

export type RestTimerPreset = 'compound' | 'isolation' | 'pump' | 'custom';

/**
 * Сколько отдыхать между подходами/упражнениями.
 *
 * ПЛАН ГЛАВНЕЕ ПРЕСЕТА: ручной планировщик задаёт `restSeconds` подхода или
 * `restSec` упражнения — раньше эти значения были недостижимы, потому что
 * пресет по умолчанию (`compound`) возвращал 180/90 раньше проверки плана.
 * Теперь:
 *  1) `custom` — явный ручной таймер пользователя (перекрывает всё);
 *  2) отдых конкретного подхода (`restSeconds`) → упражнения (`restSec`), включая 0;
 *  3) только если план отдых не задал — пресеты «Силовой / Изоляция / Пампинг»,
 *     иначе нейтральные 90 с.
 */
export function resolveRestSeconds(input: {
  preset: RestTimerPreset;
  customRestSec: number;
  setRestSeconds?: unknown;
  exerciseRestSec?: unknown;
  isCompound: boolean;
}): number {
  if (input.preset === 'custom') return input.customRestSec;
  const fromSet = validRestSeconds(input.setRestSeconds);
  if (fromSet !== undefined) return fromSet;
  const fromExercise = validRestSeconds(input.exerciseRestSec);
  if (fromExercise !== undefined) return fromExercise;
  if (input.preset === 'compound') return input.isCompound ? 180 : 90;
  if (input.preset === 'isolation') return input.isCompound ? 120 : 60;
  if (input.preset === 'pump') return 45;
  return 90;
}
