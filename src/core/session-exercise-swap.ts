/**
 * session-exercise-swap.ts — замена упражнения внутри ЖИВОЙ тренировки.
 *
 * В зале тренажёр занят: пользователь жмёт «⇄» у упражнения, берёт замену из
 * каталога, и дальше подходы пишутся на новое движение. План (`he_pl_runtime`)
 * НЕ переписывается — замена живёт в активной сессии (`WorkoutSession.swaps`),
 * поэтому переживает перезапуск и откатывается «Вернуть исходное».
 *
 * Чистые функции: без localStorage, без React, вход не мутируется. Вся
 * персистенция — на стороне вызывающего (`saveActiveSession`).
 */
import type { SessionExerciseSwap, WorkoutExercise, WorkoutSession } from '../engines/workout-logger.engine';

/** Сколько замен держим в одной сессии: страховка от неограниченного роста JSON.
 *  200 — с запасом: реальная тренировка не меняет упражнение 200 раз, а кап не
 *  должен вытеснять запись, у которой уже есть подходы. */
export const MAX_SESSION_SWAPS = 200;

/** Плановое (исходное) упражнение: по `name` строится ключ отката `from`. */
export interface SessionSwapOriginal {
  name: string;
  muscleGroup?: string;
  pattern?: string;
  /** id каталога, если он известен вызывающему (иначе возвращается имя). */
  id?: string;
}

/** Упражнение-замена: имя обязательно, группа/паттерн — если известны. */
export interface SessionSwapTarget {
  name: string;
  muscleGroup?: string;
  pattern?: string;
  id?: string;
}

function cleanName(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Конечный неотрицательный индекс; `null` — индекс битый. */
function cleanIndex(value: unknown): number | null {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function validSwaps(session: WorkoutSession | null | undefined): SessionExerciseSwap[] {
  const list = (session as { swaps?: unknown } | null | undefined)?.swaps;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (sw): sw is SessionExerciseSwap =>
      !!sw &&
      typeof sw === 'object' &&
      typeof (sw as SessionExerciseSwap).from === 'string' &&
      (sw as SessionExerciseSwap).from.length > 0 &&
      typeof (sw as SessionExerciseSwap).to === 'string' &&
      (sw as SessionExerciseSwap).to.length > 0,
  );
}

/** Сессия с новым списком замен; пустой список не хранится (JSON не пухнет). */
function withSwaps(session: WorkoutSession, swaps: SessionExerciseSwap[]): WorkoutSession {
  const next: WorkoutSession = { ...session };
  if (swaps.length > 0) next.swaps = swaps.slice(-MAX_SESSION_SWAPS);
  else delete next.swaps;
  return next;
}

/**
 * Заменить упражнение `exerciseIndex` на `target`.
 *
 * Упражнение уже в живой сессии — переименовываем его (подходы и агрегаты
 * сохраняются: Epley/объём остаются фактом). Упражнения нет (сессию начали с
 * виджета/плана другой длины) — добавляем с нулём подходов в позицию дня.
 * Запись в `swaps` заменяется по `from` (имя плана), поэтому цепочка A→B→C
 * помнит исходное A и «Вернуть исходное» вернёт именно его.
 */
export function swapSessionExercise(
  session: WorkoutSession,
  exerciseIndex: number,
  original: SessionSwapOriginal,
  target: SessionSwapTarget,
): WorkoutSession {
  if (!session || !Array.isArray(session.exercises)) return session;
  const from = cleanName(original?.name);
  const to = cleanName(target?.name);
  const idx = cleanIndex(exerciseIndex);
  if (!from || !to || idx === null) return session;

  const targetId = cleanName(target?.id) || to;
  const muscleGroup =
    typeof target?.muscleGroup === 'string' && target.muscleGroup
      ? target.muscleGroup
      : typeof original?.muscleGroup === 'string' && original.muscleGroup
        ? original.muscleGroup
        : undefined;
  const pattern =
    typeof target?.pattern === 'string' && target.pattern
      ? target.pattern
      : typeof original?.pattern === 'string' && original.pattern
        ? original.pattern
        : undefined;

  const exercises = session.exercises.slice();
  const existing = exercises[idx];
  const existingHasSets = !!existing && (existing.sets || []).length > 0;
  if (existing && !existingHasSets) {
    exercises[idx] = {
      ...existing,
      exerciseId: targetId,
      exerciseName: to,
      muscleGroup: muscleGroup ?? existing.muscleGroup,
      pattern: pattern ?? existing.pattern,
    };
  } else if (existing) {
    // Подходы уже записаны: переименование переатрибутировало бы их другому
    // движению. Оставляем их под плановым именем и добавляем замену отдельной
    // записью — дневник честно сохранит обе работы.
    const targetIdx = exercises.findIndex((e) => normName(e.exerciseName) === normName(to));
    if (targetIdx >= 0) {
      const t = exercises[targetIdx];
      if ((t.sets || []).length === 0) {
        exercises[targetIdx] = {
          ...t,
          exerciseId: targetId,
          muscleGroup: muscleGroup ?? t.muscleGroup,
          pattern: pattern ?? t.pattern,
        };
      }
    } else {
      exercises.push({
        exerciseId: targetId,
        exerciseName: to,
        pattern: pattern || '',
        muscleGroup: muscleGroup || '',
        order: exercises.length,
        sets: [],
        totalVolume: 0,
        best1RM: 0,
        avgRPE: 0,
      });
    }
  } else {
    const added: WorkoutExercise = {
      exerciseId: targetId,
      exerciseName: to,
      pattern: pattern || '',
      muscleGroup: muscleGroup || '',
      // Индекс дня — тот же, что у планового упражнения: движок пишет подходы по индексу.
      order: idx,
      sets: [],
      totalVolume: 0,
      best1RM: 0,
      avgRPE: 0,
    };
    exercises.splice(Math.min(idx, exercises.length), 0, added);
  }

  // Одна запись на плановое имя: повторная замена (A→B, затем B→C) обновляет `to`,
  // а не копит цепочку. Выбор того же имени — фактический откат, запись снимаем.
  const swaps = validSwaps(session).filter((sw) => sw.from !== from);
  if (from !== to) swaps.push({ from, to, ...(muscleGroup ? { muscleGroup } : {}), at: Date.now() });
  return withSwaps({ ...session, exercises }, swaps);
}

/**
 * Вернуть исходное упражнение: имя/группа/паттерн плана и снятая запись `swaps`.
 * Подходы, записанные на замену, остаются — они факт этой тренировки.
 */
export function revertSessionExercise(
  session: WorkoutSession,
  exerciseIndex: number,
  original: SessionSwapOriginal,
): WorkoutSession {
  if (!session || !Array.isArray(session.exercises)) return session;
  const from = cleanName(original?.name);
  const idx = cleanIndex(exerciseIndex);
  if (!from || idx === null) return session;

  const exercises = session.exercises.slice();
  const existing = exercises[idx];
  // Подходы на замене уже записаны: вернуть имя нельзя без переатрибуции.
  if (existing && (existing.sets || []).length > 0) return session;

  const planIdx = exercises.findIndex((e) => normName(e.exerciseName) === normName(from));
  if (planIdx >= 0 && planIdx !== idx) {
    // Замена добавлена отдельной записью (подходы остались под плановым именем):
    // снимаем пустую запись замены и восстанавливаем плановое упражнение.
    exercises.splice(idx, 1);
    const p = planIdx > idx ? planIdx - 1 : planIdx;
    exercises[p] = applyOriginalFields(exercises[p], original, from);
  } else if (existing) {
    // Упражнение было переименовано на месте — возвращаем плановые поля.
    exercises[idx] = applyOriginalFields(existing, original, from);
  }
  const swaps = validSwaps(session).filter((sw) => sw.from !== from);
  return withSwaps({ ...session, exercises }, swaps);
}

function applyOriginalFields(ex: WorkoutExercise, original: SessionSwapOriginal, from: string): WorkoutExercise {
  return {
    ...ex,
    exerciseId: cleanName(original?.id) || from,
    exerciseName: from,
    ...(typeof original?.muscleGroup === 'string' && original.muscleGroup ? { muscleGroup: original.muscleGroup } : {}),
    ...(typeof original?.pattern === 'string' && original.pattern ? { pattern: original.pattern } : {}),
  };
}

/** Ключ сравнения имён: регистр/ё/пунктуация не должны плодить дубли. */
function normName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .replace(/[.,;:()[\]"'`«»]/g, '');
}

/** Запись замены для планового имени (последняя, если в старых данных их несколько). */
export function swapTargetFor(
  session: WorkoutSession | null | undefined,
  originalName: string,
): SessionExerciseSwap | null {
  const from = cleanName(originalName);
  if (!from) return null;
  const matches = validSwaps(session).filter((sw) => sw.from === from);
  return matches.length > 0 ? matches[matches.length - 1] : null;
}

/** Есть ли у планового упражнения активная замена (для чипа «⇄ заменено»). */
export function isSwapped(session: WorkoutSession | null | undefined, originalName: string): boolean {
  return swapTargetFor(session, originalName) !== null;
}
