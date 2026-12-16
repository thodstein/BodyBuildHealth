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

export type RestTimerPreset = 'plan' | 'compound' | 'isolation' | 'pump' | 'custom';

/**
 * Сколько отдыхать между подходами/упражнениями.
 *
 * Режим по умолчанию — `plan`: ручной планировщик задаёт `restSeconds` подхода
 * или `restSec` упражнения (включая явный 0), а если план отдых не указал —
 * фолбэк как у дефолтного `compound`: 180 с для базовых мышц, 90 с для остальных.
 * Явно выбранный пользователем пресет «Силовой / Изоляция / Пампинг» перекрывает
 * план (ручной выбор главнее), `custom` — явный ручной таймер, перекрывает всё.
 */
export function resolveRestSeconds(input: {
  preset: RestTimerPreset;
  customRestSec: number;
  setRestSeconds?: unknown;
  exerciseRestSec?: unknown;
  isCompound: boolean;
}): number {
  if (input.preset === 'custom') return input.customRestSec;
  if (input.preset === 'compound') return input.isCompound ? 180 : 90;
  if (input.preset === 'isolation') return input.isCompound ? 120 : 60;
  if (input.preset === 'pump') return 45;
  const fromSet = validRestSeconds(input.setRestSeconds);
  if (fromSet !== undefined) return fromSet;
  const fromExercise = validRestSeconds(input.exerciseRestSec);
  if (fromExercise !== undefined) return fromExercise;
  // План отдых не задал — фолбэк как у прежнего дефолта `compound`, чтобы
  // программы без restSec не меняли поведение.
  return input.isCompound ? 180 : 90;
}
