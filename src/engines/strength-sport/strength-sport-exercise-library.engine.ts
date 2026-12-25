/**
 * strength-sport-exercise-library.engine.ts — единый индекс библиотеки упражнений ТА/стронгмена
 * для верхнеуровневого экрана «Библиотека упражнений» (поиск, фильтры, карточка).
 *
 * Только чистые функции без Date.now/random/storage. Источник данных — уже существующие
 * strength-sport-exercise-instructions.engine (121 упражнение: SS_EX_META + exercise-why),
 * strength-sport-exercise-why.ts (семейство/что/зачем/источник) и strength-sport-pool.engine.
 * Новых медицинских чисел/PMID не вводится: это витрина существующего методического контента.
 */

import {
  getExerciseInstructions,
  listAllInstructionSummaries,
  searchInstructionIds,
  listInstructionIds,
  type SSExerciseInstruction,
  type SSInstructionSummary,
} from './strength-sport-exercise-instructions.engine';
import { exerciseWhy, EXERCISE_FAMILY_RU, type ExerciseFamily, type ExerciseWhy } from './strength-sport-exercise-why';

export type LibraryGroup = 'legs' | 'back' | 'chest' | 'shoulders' | 'arms' | 'core';

export const LIBRARY_GROUP_LABELS: Record<string, { ru: string; en: string }> = {
  legs: { ru: 'Ноги', en: 'Legs' },
  back: { ru: 'Спина и тяги', en: 'Back pulls' },
  chest: { ru: 'Грудь', en: 'Chest' },
  shoulders: { ru: 'Плечи', en: 'Shoulders' },
  arms: { ru: 'Руки', en: 'Arms' },
  core: { ru: 'Кор', en: 'Core' },
};

export const LIBRARY_FAMILY_ORDER: ExerciseFamily[] = [
  'classic',
  'pull',
  'squat',
  'deadlift',
  'press',
  'strongman',
  'accessory',
  'conditioning',
];

export const LIBRARY_FAMILY_LABELS_EN: Record<ExerciseFamily, string> = {
  classic: 'Classic lifts',
  pull: 'Classic pulls',
  squat: 'Squats',
  deadlift: 'Deadlift / RDL',
  press: 'Presses & upper',
  strongman: 'Strongman events',
  accessory: 'Accessories & core',
  conditioning: 'Conditioning',
};

export interface ExerciseLibraryEntry {
  id: string;
  name: string;
  group: string;
  groupLabelRu: string;
  groupLabelEn: string;
  pattern: string;
  family: ExerciseFamily;
  familyLabelRu: string;
  familyLabelEn: string;
  hasBiomech: boolean;
  hasTargetMuscle: boolean;
  alternativeCount: number;
}

export interface ExerciseLibraryFilters {
  query?: string;
  group?: string;
  family?: string;
}

export interface ExerciseLibraryDetail {
  id: string;
  summary: ExerciseLibraryEntry | null;
  instruction: SSExerciseInstruction | null;
  why: ExerciseWhy | null;
}

export interface ExerciseLibraryFacet {
  id: string;
  labelRu: string;
  labelEn: string;
  count: number;
}

const ALL_SUMMARIES: SSInstructionSummary[] = listAllInstructionSummaries();
const ALL_IDS: string[] = listInstructionIds();

function groupLabels(group: string): { ru: string; en: string } {
  return LIBRARY_GROUP_LABELS[group] || { ru: group, en: group };
}

function toEntry(summary: SSInstructionSummary): ExerciseLibraryEntry {
  const why = exerciseWhy(summary.id);
  const instr = getExerciseInstructions(summary.id);
  const family: ExerciseFamily = why?.family || 'accessory';
  const g = groupLabels(summary.group);
  return {
    id: summary.id,
    name: summary.name,
    group: summary.group,
    groupLabelRu: g.ru,
    groupLabelEn: g.en,
    pattern: summary.pattern,
    family,
    familyLabelRu: EXERCISE_FAMILY_RU[family] || family,
    familyLabelEn: LIBRARY_FAMILY_LABELS_EN[family] || family,
    hasBiomech: !!instr?.biomech,
    hasTargetMuscle: !!instr?.targetMuscle,
    alternativeCount: instr?.alternatives?.length || 0,
  };
}

const LIBRARY: ExerciseLibraryEntry[] = ALL_SUMMARIES.map(toEntry);

/** Полный индекс библиотеки (121 упражнение) в стабильном порядке id из движка инструкций. */
export function buildExerciseLibrary(): ExerciseLibraryEntry[] {
  return LIBRARY.map((e) => ({ ...e }));
}

export function exerciseLibrarySize(): number {
  return LIBRARY.length;
}

/** Счётчики по группам для чипов фильтра («Все» отдельно в UI). */
export function libraryGroupFacets(): ExerciseLibraryFacet[] {
  const counts = new Map<string, number>();
  for (const e of LIBRARY) counts.set(e.group, (counts.get(e.group) || 0) + 1);
  return Object.keys(LIBRARY_GROUP_LABELS)
    .filter((id) => (counts.get(id) || 0) > 0)
    .map((id) => ({
      id,
      labelRu: LIBRARY_GROUP_LABELS[id].ru,
      labelEn: LIBRARY_GROUP_LABELS[id].en,
      count: counts.get(id) || 0,
    }));
}

/** Счётчики по семействам (классика, тяги, стронг-ивенты, подсобка…). */
export function libraryFamilyFacets(): ExerciseLibraryFacet[] {
  const counts = new Map<string, number>();
  for (const e of LIBRARY) counts.set(e.family, (counts.get(e.family) || 0) + 1);
  return LIBRARY_FAMILY_ORDER.filter((id) => (counts.get(id) || 0) > 0).map((id) => ({
    id,
    labelRu: EXERCISE_FAMILY_RU[id] || id,
    labelEn: LIBRARY_FAMILY_LABELS_EN[id] || id,
    count: counts.get(id) || 0,
  }));
}

/** Поиск id через существующий нормализованный поиск (синонимы, ё→е, AND по словам). */
export function searchExerciseLibraryIds(query: string): string[] {
  const q = String(query ?? '').trim();
  if (!q) return ALL_IDS.slice();
  return searchInstructionIds(q, { limit: ALL_IDS.length });
}

/**
 * Фильтр библиотеки: поиск (если query не пуст) + группа + семейство.
 * Неизвестные значения фильтров дают пустой список (честно), а не тихо игнорируются.
 */
export function filterExerciseLibrary(
  entries: readonly ExerciseLibraryEntry[],
  filters: ExerciseLibraryFilters = {},
): ExerciseLibraryEntry[] {
  const query = String(filters.query ?? '').trim();
  const group = String(filters.group ?? '').trim();
  const family = String(filters.family ?? '').trim();
  if (group && group !== 'all' && !LIBRARY_GROUP_LABELS[group]) return [];
  if (family && family !== 'all' && !LIBRARY_FAMILY_ORDER.includes(family as ExerciseFamily)) return [];
  const allowed = query ? new Set(searchExerciseLibraryIds(query)) : null;
  return entries.filter((e) => {
    if (allowed && !allowed.has(e.id)) return false;
    if (group && group !== 'all' && e.group !== group) return false;
    if (family && family !== 'all' && e.family !== family) return false;
    return true;
  });
}

/** Карточка упражнения для детального просмотра (инструкция + «что/зачем/почему»). */
export function exerciseLibraryDetail(id: string): ExerciseLibraryDetail | null {
  const key = String(id ?? '').trim();
  if (!key) return null;
  const summary = LIBRARY.find((e) => e.id === key) || null;
  if (!summary) return null;
  return {
    id: key,
    summary,
    instruction: getExerciseInstructions(key),
    why: exerciseWhy(key),
  };
}
