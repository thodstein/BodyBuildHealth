/**
 * session-totals.ts — чистые пересчёты живой сессии плеера тренировки.
 *
 * Здесь нет React и состояния: функции правят только переданную сессию и
 * пересчитывают производные поля упражнений/сессии теми же формулами, что
 * `logSet`/`removeLastSet`. Вынесено из SessionPlayer.tsx; имена
 * реэкспортируются из плеера, чтобы внешние импорты не менялись.
 */

import {
  recomputeExerciseTotals,
  recomputeSessionTotals,
  type WorkoutSession,
} from '../../../../engines/workout-logger.engine';

/**
 * Убрать из сессии подход с указанным `setNumber` (перед повторной записью того же сета).
 *
 * `logSet` всегда добавляет подход в конец, а кнопка «✓» в плеере в залогированном
 * состоянии означает ПРАВКУ (вес/повторы поменяли → записать заново). Без этой чистки
 * повторное нажатие удваивало подход: объём, e1RM и PR считались по двум записям.
 */
export function withoutSetNumber(session: WorkoutSession, exerciseIndex: number, setNumber: number): WorkoutSession {
  if (!session || !Array.isArray(session.exercises)) return session;
  const exercises = session.exercises.map((e, i) => {
    if (i !== exerciseIndex) return e;
    const sets = (e.sets || []).filter((st) => st.setNumber !== setNumber);
    // Производные поля упражнения пересчитываем по остатку — теми же формулами,
    // что `logSet`/`removeLastSet`: иначе после удаления подхода 1ПМ (Epley),
    // avgRPE и prCount упражнения оставались от удалённого подхода.
    return recomputeExerciseTotals({ ...e, sets });
  });
  return recomputeSessionTotals(session, exercises);
}
