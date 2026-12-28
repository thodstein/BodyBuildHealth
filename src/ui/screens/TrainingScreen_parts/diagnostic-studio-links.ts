/**
 * diagnostic-studio-links.ts — deep-link'и из студии в «Лабораторию упражнений»
 * и «Биомеханику» (волна 3).
 *
 * Контракты существующие, новых серверов/событий нет:
 *  - «Лаборатория упражнений» при монтировании читает `selectedId` из
 *    `he_exercise_lab_v1` (`ExerciseLabMerged.tsx: loadLabSelected`), поэтому
 *    пишем туда выбранное упражнение (сохраняя остальные поля ключа) и шлём
 *    штатное событие `training-open-tab` c `tab: 'exercise_lab'`;
 *  - «Биомеханика» открывается штатным `training-open-tab` c
 *    `tab: 'biomechanics_lab'` (секция по умолчанию — симулятор/3D).
 *
 * Если id пустой/невалидный — честный `false`, ничего не пишем.
 */
import { dispatchTrainingOpenTab } from './training-open-tab';

export const EXERCISE_LAB_KEY = 'he_exercise_lab_v1';

/** Открыть конкретное упражнение в «Лаборатории упражнений». */
export function openExerciseLab(exerciseId: string): boolean {
  const id = String(exerciseId ?? '').trim();
  if (!id) return false;
  try {
    let current: Record<string, unknown> = {};
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(EXERCISE_LAB_KEY) : null;
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        current = parsed as Record<string, unknown>;
      }
    } catch {
      /* битый ключ перезапишем валидным объектом */
    }
    localStorage.setItem(EXERCISE_LAB_KEY, JSON.stringify({ ...current, selectedId: id }));
  } catch {
    return false;
  }
  dispatchTrainingOpenTab({ tab: 'exercise_lab' });
  return true;
}

/** Открыть «Биомеханику» (3D-разбор/симулятор). */
export function openBiomechanicsLab(): void {
  dispatchTrainingOpenTab({ tab: 'biomechanics_lab' });
}

/** Открыть «Видео-лабораторию» как запасной канал разбора техники. */
export function openVideoLabHub(): void {
  dispatchTrainingOpenTab({ tab: 'video_lab_hub' });
}
