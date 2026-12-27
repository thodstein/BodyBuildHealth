/**
 * exercise-catalog-lab.ts — объединённый каталог «Лаборатории упражнений» (Exercise Lab).
 *
 * Источник истины для main-части остаётся `EXERCISE_CATALOG_FULL` (681, не меняется),
 * ARM-каталог (`ARM_EXERCISES`, 167) подключается ТОЛЬКО здесь: в объединённый список
 * попадают ARM-упражнения, которых нет в FULL по id (приоритет — основной каталог).
 * Пересекающиеся id (wrist_curl_db, wrist_roller, zottman_curl, hub_pinch,
 * reverse_curl_cable) остаются за FULL-записью, поэтому поведение основного каталога
 * и его замен не меняется.
 *
 * Модуль чистый (без React/DOM), чтобы его можно было использовать и в UI, и в тестах.
 */
import type { Exercise, ExerciseSubstitution } from './types';
import { EXERCISE_CATALOG_FULL, getExerciseByIdFull, getSubstitutesFull } from './exercise-catalog';
import { ARM_EXERCISES } from './exercise-catalog-arm';

export type LabExerciseSource = 'main' | 'arm';

const MAIN_IDS: Set<string> = new Set(EXERCISE_CATALOG_FULL.map((e) => e.id));

/** ARM-упражнения, отсутствующие в основном каталоге (дедуп по id, приоритет main). */
const ARM_ONLY_EXERCISES: Exercise[] = ARM_EXERCISES.filter((e) => !MAIN_IDS.has(e.id));

/** Объединённый каталог Exercise Lab: FULL (681) + ARM-only (приоритет основного каталога). */
export const EXERCISE_LAB_CATALOG: Exercise[] = [...EXERCISE_CATALOG_FULL, ...ARM_ONLY_EXERCISES];

/** id ARM-упражнений, которых нет в FULL (показываются в фильтре «ARM-only»). */
export const ARM_ONLY_LAB_IDS: Set<string> = new Set(ARM_ONLY_EXERCISES.map((e) => e.id));

/** ARM-упражнения, чей id уже есть в FULL (в объединённом каталоге берётся FULL-запись). */
export const ARM_SHARED_LAB_IDS: string[] = ARM_EXERCISES.filter((e) => MAIN_IDS.has(e.id)).map((e) => e.id);

export const LAB_MAIN_COUNT = EXERCISE_CATALOG_FULL.length;
export const LAB_ARM_ONLY_COUNT = ARM_ONLY_LAB_IDS.size;
export const LAB_ARM_TOTAL_COUNT = ARM_EXERCISES.length;

/** Источник записи объединённого каталога: 'arm' только для ARM-only, иначе 'main'. */
export function getLabExerciseSource(idOrEx: string | Exercise): LabExerciseSource {
  const id = typeof idOrEx === 'string' ? idOrEx : idOrEx?.id;
  return id && ARM_ONLY_LAB_IDS.has(id) ? 'arm' : 'main';
}

/** true, если упражнение есть только в ARM-каталоге (не в FULL). */
export function isArmOnlyLabExercise(idOrEx: string | Exercise): boolean {
  return getLabExerciseSource(idOrEx) === 'arm';
}

/** Поиск упражнения в объединённом каталоге: сначала FULL (приоритет main), затем ARM. */
export function getLabExerciseById(id: string): Exercise | undefined {
  if (!id) return undefined;
  return getExerciseByIdFull(id) ?? ARM_EXERCISES.find((e) => e.id === id);
}

/**
 * Совместимость замен для объединённого каталога: те же правила, что canReplace
 * (cannotReplace → substitutionGroup → canReplace), но по объединённому каталогу,
 * чтобы ARM-only упражнения тоже участвовали в заменах.
 */
export function canLabReplace(exA: string, exB: string): boolean {
  const a = getLabExerciseById(exA);
  const b = getLabExerciseById(exB);
  if (!a || !b) return false;
  if (a.cannotReplace?.includes(exB)) return false;
  if (b.cannotReplace?.includes(exA)) return false;
  if (a.substitutionGroup && b.substitutionGroup && a.substitutionGroup === b.substitutionGroup) return true;
  if (a.canReplace?.includes(exB)) return true;
  return false;
}

/**
 * Замены для ARM-only упражнения по данным ARM-каталога:
 * canReplace (прямые) → та же substitutionGroup в ARM → та же группа+тип (fallback).
 * Запреты cannotReplace соблюдаются; возвращаем не больше 4 замен, как getSubstitutesFull.
 */
function getArmOnlySubstitutes(e: Exercise): ExerciseSubstitution {
  const forbiddenNames = new Set<string>(Array.isArray(e.cannotReplace) ? e.cannotReplace.map(String) : []);
  const resolve = (raw: string): Exercise | undefined =>
    ARM_EXERCISES.find((x) => x.id === raw) || ARM_EXERCISES.find((x) => x.name === raw);
  const isBlocked = (cand: Exercise | undefined): boolean => {
    if (!cand || cand.id === e.id) return true;
    if (forbiddenNames.has(cand.id) || forbiddenNames.has(cand.name)) return true;
    if (Array.isArray(cand.cannotReplace) && cand.cannotReplace.includes(e.id)) return true;
    return false;
  };
  const picks = new Map<string, { id: string; reason: string; priority: number }>();
  const consider = (cand: Exercise | undefined, reason: string, priority: number) => {
    if (!cand || isBlocked(cand) || picks.has(cand.id) || picks.size >= 4) return;
    picks.set(cand.id, { id: cand.id, reason, priority });
  };
  for (const raw of Array.isArray(e.canReplace) ? e.canReplace : []) {
    consider(resolve(String(raw)), 'Прямая замена из ARM-каталога (canReplace)', 1);
  }
  for (const peer of ARM_EXERCISES) {
    if (peer.substitutionGroup === e.substitutionGroup) {
      consider(peer, 'Та же substitutionGroup (ARM-каталог)', 2);
    }
  }
  if (picks.size === 0) {
    for (const peer of ARM_EXERCISES) {
      if (peer.group === e.group && peer.type === e.type) {
        consider(peer, 'Та же группа и тип (ARM-каталог)', 3);
      }
    }
  }
  const substitutes = [...picks.values()].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const forbidden = [...forbiddenNames].map((raw) => {
    const r = resolve(raw);
    return { id: r ? r.id : raw, reason: 'Запрещена прямая замена (cannotReplace каталога)' };
  });
  return { exerciseId: e.id, substitutes, forbidden };
}

/**
 * Замены для объединённого каталога:
 * - основное упражнение (в т.ч. пересекающееся с ARM) → существующий getSubstitutesFull
 *   (поведение FULL не меняется);
 * - ARM-only упражнение → замены из ARM-каталога (substitutionGroup/canReplace).
 */
export function getLabSubstitutes(exOrId: string | Exercise): ExerciseSubstitution | undefined {
  const id = typeof exOrId === 'string' ? exOrId : exOrId?.id;
  if (!id) return undefined;
  if (getExerciseByIdFull(id)) return getSubstitutesFull(id);
  const arm = ARM_EXERCISES.find((e) => e.id === id);
  if (!arm) return undefined;
  return getArmOnlySubstitutes(arm);
}
