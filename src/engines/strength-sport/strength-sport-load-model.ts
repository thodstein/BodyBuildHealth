/**
 * strength-sport-load-model.ts — модель нагрузки упражнения для силовых планов.
 *
 * Каталог — источник истины: Exercise.loadModel === 'bodyweight' значит, что вес
 * снаряда не назначается (0 кг / pct 0), а INOL не считает такие сеты как %1RM.
 * Отсутствие поля = внешний вес (в т.ч. pullup_weighted / bulgarian_split).
 *
 * SS_ALIAS_BODYWEIGHT — только id, которых нет в общем каталоге, но которые
 * встречаются в данных силовых планов (исторические алиасы).
 */
import { getExerciseByIdFull as getExerciseById } from '../../core/exercise-catalog';

const SS_ALIAS_BODYWEIGHT = new Set(['dip', 'ab_rollout', 'hanging_leg_raise', 'dead_hang']);

export function isBodyweightExerciseSS(id: string): boolean {
  const key = String(id || '').toLowerCase();
  const meta = getExerciseById(key);
  if (meta?.loadModel) return meta.loadModel === 'bodyweight';
  return SS_ALIAS_BODYWEIGHT.has(key);
}
