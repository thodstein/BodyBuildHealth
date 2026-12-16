/**
 * manual-library-sources.ts — единый источник библиотеки ручного планировщика
 * (паритет с ББ-авто) и силовых LMS-циклов для всех пикеров.
 *
 * ББ-авто (`BbAutoConstructor.bbLibraryPrograms`) = FULL_PROGRAM_LIBRARY +
 * WOMENS_PROGRAMS + CUSTOM_PROGRAMS + originalPrograms + BB-циклы LMS (без embed-),
 * причём программы направления `strength` в ББ-библиотеку не попадают. Раньше
 * ручной хаб собирал свой список без BB-циклов и без фильтра strength, а в
 * ПЛ-пикеры (галерея, редактор, drawer, шаблоны циклов) попадали ББ-циклы
 * (`cycle-bb-*`) — теперь источник один.
 */
import type { FullProgram } from '../../../engines/complete-program-library.engine';
import { FULL_PROGRAM_LIBRARY } from '../../../engines/complete-program-library.engine';
import { cycleTemplateToFullProgram } from '../../../engines/bb/cycle-to-plan';
import { getCyclesByDirection, getCyclesByTrainingDirection } from '../../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { WOMENS_PROGRAMS, CUSTOM_PROGRAMS } from './programs-data';

/** Только силовые (ПЛ) LMS-циклы — ББ-циклы (`direction: 'bodybuilding'`) исключены. */
export function getStrengthLmsCycles(): SRCycleTemplate[] {
  return getCyclesByTrainingDirection('strength');
}

/** BB-циклы LMS, приведённые к FullProgram (как в ББ-авто); embed-циклы не берём. */
export function getBbCycleLibraryPrograms(): FullProgram[] {
  return getCyclesByDirection('bodybuilding')
    .filter((c) => !c.meta.id.startsWith('embed-'))
    .map((c) => cycleTemplateToFullProgram(c))
    .filter((p): p is FullProgram => Boolean(p && p.id));
}

/**
 * Библиотека ручного планировщика = ББ-авто (`bbLibraryPrograms`) + original:
 * без дублей id и без `direction === 'strength'` (силовые программы живут в ПЛ-циклах).
 */
export function buildManualLibraryPrograms(originalPrograms: FullProgram[] = []): FullProgram[] {
  const all: FullProgram[] = [
    ...FULL_PROGRAM_LIBRARY,
    ...WOMENS_PROGRAMS,
    ...CUSTOM_PROGRAMS,
    ...(originalPrograms ?? []),
    ...getBbCycleLibraryPrograms(),
  ];
  const seen = new Set<string>();
  const out: FullProgram[] = [];
  for (const p of all) {
    if (!p || !p.id || seen.has(p.id)) continue;
    if (String((p as { direction?: unknown }).direction ?? '') === 'strength') continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

/** UI-уровень → уровни LMS-циклов (novice/II-KMS/KMS-MS/…). */
export function lmsLevelsForUiLevel(level: string): string[] {
  const l = String(level || '').toLowerCase();
  if (l === 'beginner' || l === 'novice') return ['novice', 'beginner'];
  if (l === 'intermediate' || l === 'ii-kms') return ['intermediate', 'II-KMS'];
  if (l === 'advanced' || l === 'enhanced') {
    return ['KMS-MS', 'MS-MSMK', 'KMS-MSMK', 'II-MS', 'III-KMS', 'advanced', 'enhanced'];
  }
  return level ? [level] : [];
}

/**
 * Подобрать силовой LMS-цикл под UI-уровень, дни и (желательно) недели.
 * Приоритет: точное число дней/нед → совместимый уровень → ближайшие недели;
 * если точных дней нет — сначала циклы того же уровня, затем любой силовой.
 */
export function pickStrengthLmsCycle(
  level: string,
  days: number,
  preferredWeeks?: number,
): SRCycleTemplate | undefined {
  const cycles = getStrengthLmsCycles();
  if (cycles.length === 0) return undefined;
  const sessCount = Math.max(2, Math.min(6, Math.round(days) || 3));
  const levels = new Set(lmsLevelsForUiLevel(level));
  const exactDays = cycles.filter((c) => c.meta.sessionsPerWeek === sessCount);
  const sameLevel = (list: SRCycleTemplate[]) => list.filter((c) => levels.has(String(c.meta.level)));
  let pool = sameLevel(exactDays);
  if (pool.length === 0) pool = exactDays;
  if (pool.length === 0) pool = sameLevel(cycles);
  if (pool.length === 0) pool = cycles;
  if (preferredWeeks && preferredWeeks > 0) {
    const diff = (c: SRCycleTemplate) => Math.abs((c.meta.weeks || 0) - preferredWeeks);
    return [...pool].sort((a, b) => diff(a) - diff(b))[0];
  }
  return pool[0];
}
