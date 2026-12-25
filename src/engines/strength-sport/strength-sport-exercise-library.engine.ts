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
import { isAxialLoadExerciseSS, isMobilityRestricted } from './strength-sport-mobility';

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
  /** Канонические теги инвентаря: barbell/dumbbell/kettlebell/cable/machine/band/bodyweight/strongman/other. */
  equipment: string[];
  /** Осевая нагрузка (существующий isAxialLoadExerciseSS; ориентир, не диагноз). */
  axial: boolean;
}

/** Канонические теги инвентаря для фильтра библиотеки. */
export const LIBRARY_EQUIPMENT_LABELS: Record<string, { ru: string; en: string }> = {
  barbell: { ru: 'Штанга/гриф', en: 'Barbell' },
  dumbbell: { ru: 'Гантели', en: 'Dumbbell' },
  kettlebell: { ru: 'Гиря', en: 'Kettlebell' },
  cable: { ru: 'Блок/трос', en: 'Cable' },
  machine: { ru: 'Тренажёр', en: 'Machine' },
  band: { ru: 'Эспандер', en: 'Band' },
  bodyweight: { ru: 'Вес тела/перекладина', en: 'Bodyweight/bar' },
  strongman: { ru: 'Стронг-снаряд', en: 'Strongman implement' },
  other: { ru: 'Прочее', en: 'Other' },
};

export const LIBRARY_RESTRICTION_LABELS: Record<string, { ru: string; en: string }> = {
  knee: { ru: 'Без нагрузки на колено', en: 'Knee-friendly' },
  shoulder: { ru: 'Без нагрузки на плечо', en: 'Shoulder-friendly' },
  lower_back: { ru: 'Без нагрузки на поясницу', en: 'Lower-back-friendly' },
  hip: { ru: 'Без нагрузки на бедро', en: 'Hip-friendly' },
  wrist: { ru: 'Без нагрузки на запястье', en: 'Wrist-friendly' },
};

export const LIBRARY_RESTRICTION_ORDER = ['knee', 'shoulder', 'lower_back', 'hip', 'wrist'] as const;

export interface ExerciseLibraryFilters {
  query?: string;
  group?: string;
  family?: string;
  equipment?: string;
  /** Ограничение здоровья (существующая карта RESTRICTED: knee/shoulder/lower_back/hip/wrist). */
  safeFor?: string;
  /** Только без осевой нагрузки. */
  nonAxialOnly?: boolean;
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

function equipmentTags(mode: string, raw: string[], axial: boolean): string[] {
  const s = raw.join(' ').toLowerCase();
  const tags: string[] = [];
  const add = (t: string) => {
    if (t && !tags.includes(t)) tags.push(t);
  };
  if (/штанга|гриф|аксель|\bлог\b/.test(s)) add('barbell');
  if (/гантел/.test(s)) add('dumbbell');
  if (/гир/.test(s)) add('kettlebell');
  if (/блок|трос/.test(s)) add('cable');
  if (/тренаж|машин/.test(s)) add('machine');
  if (/эспандер|резин|лент/.test(s)) add('band');
  if (/перекладин|турник|коврик|вес тела|собственного веса|брусь|bodyweight/.test(s)) add('bodyweight');
  if (/камень|мешок|йок|покрышк|сани|бочк|канат|снаряд|фермер|рама|бревн|щит|автодедлифт|гусениц|колес/.test(s))
    add('strongman');
  if (mode === 'strongman' && tags.length === 0) add('strongman');
  if (axial && tags.length === 0) add('other');
  if (tags.length === 0) add('other');
  return tags;
}

function toEntry(summary: SSInstructionSummary): ExerciseLibraryEntry {
  const why = exerciseWhy(summary.id);
  const instr = getExerciseInstructions(summary.id);
  const family: ExerciseFamily = why?.family || 'accessory';
  const g = groupLabels(summary.group);
  const axial = isAxialLoadExerciseSS(summary.id);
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
    equipment: equipmentTags(family, instr?.equipment || [], axial),
    axial,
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

/** Счётчики по инвентарю для чипов фильтра. */
export function libraryEquipmentFacets(): ExerciseLibraryFacet[] {
  const counts = new Map<string, number>();
  for (const e of LIBRARY) for (const t of e.equipment) counts.set(t, (counts.get(t) || 0) + 1);
  return Object.keys(LIBRARY_EQUIPMENT_LABELS)
    .filter((id) => (counts.get(id) || 0) > 0)
    .map((id) => ({
      id,
      labelRu: LIBRARY_EQUIPMENT_LABELS[id].ru,
      labelEn: LIBRARY_EQUIPMENT_LABELS[id].en,
      count: counts.get(id) || 0,
    }));
}

/** Счётчики безопасных для ограничения упражнений (по существующей карте mobility). */
export function libraryRestrictionFacets(): ExerciseLibraryFacet[] {
  return LIBRARY_RESTRICTION_ORDER.map((id) => {
    const safe = LIBRARY.filter((e) => !isMobilityRestricted(e.id, [id])).length;
    return {
      id,
      labelRu: LIBRARY_RESTRICTION_LABELS[id].ru,
      labelEn: LIBRARY_RESTRICTION_LABELS[id].en,
      count: safe,
    };
  });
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
  const equipment = String(filters.equipment ?? '').trim();
  const safeFor = String(filters.safeFor ?? '').trim();
  const nonAxialOnly = filters.nonAxialOnly === true;
  if (group && group !== 'all' && !LIBRARY_GROUP_LABELS[group]) return [];
  if (family && family !== 'all' && !LIBRARY_FAMILY_ORDER.includes(family as ExerciseFamily)) return [];
  if (equipment && equipment !== 'all' && !LIBRARY_EQUIPMENT_LABELS[equipment]) return [];
  if (safeFor && safeFor !== 'all' && !(LIBRARY_RESTRICTION_ORDER as readonly string[]).includes(safeFor)) return [];
  const allowed = query ? new Set(searchExerciseLibraryIds(query)) : null;
  return entries.filter((e) => {
    if (allowed && !allowed.has(e.id)) return false;
    if (group && group !== 'all' && e.group !== group) return false;
    if (family && family !== 'all' && e.family !== family) return false;
    if (equipment && equipment !== 'all' && !e.equipment.includes(equipment)) return false;
    if (safeFor && safeFor !== 'all' && isMobilityRestricted(e.id, [safeFor])) return false;
    if (nonAxialOnly && e.axial) return false;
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
