/**
 * plan-guards.ts — предикаты плана плеера (чистые, без React).
 *
 * Вынесено из SessionPlayer.tsx: правило «свой вес» нужно и плееру, и строкам
 * упражнений, но оно не зависит от состояния компонента.
 */

import { isBodyweightExercise } from '../../../../engines/movement-pattern';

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
  ex.isBodyweight === true || (Number(planWeight) <= 0 && isBodyweightExercise({ name: ex.name }));
