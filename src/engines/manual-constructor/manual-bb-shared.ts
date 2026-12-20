/**
 * manual-bb-shared.ts — общие хелперы ручного ББ/hybrid-контура для PRO-инструментов
 * (командировка, коррекции выполнения, калибровка весов).
 *
 * Ручной ББ живёт в `UserProgram` (`bb.weeks` / `hybrid.bbWeeks`), а не в `BBPlan`.
 * Эти функции дают единый доступ к неделям без мутации исходной программы и
 * резолв имени упражнения в id каталога (в `UserBlock` хранится только display-name).
 */
import type { UserProgram, UserWeek } from '../user-program/user-program.types';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';

interface CatalogNameLike {
  id?: string;
  name?: string;
  exerciseName?: string;
}

/** Недели ручной ББ-программы: `bb.weeks` для bb, `hybrid.bbWeeks` для hybrid; иначе null. */
export function manualBbWeeksOf(program: UserProgram | null | undefined): UserWeek[] | null {
  if (!program?.meta) return null;
  const dir = program.meta.direction;
  if (dir === 'bb') {
    return Array.isArray(program.bb?.weeks) ? program.bb.weeks : null;
  }
  if (dir === 'hybrid') {
    return Array.isArray(program.hybrid?.bbWeeks) ? program.hybrid.bbWeeks : null;
  }
  return null;
}

/**
 * Иммутабельно заменить недели ручной ББ/hybrid-программы.
 * Исходный `program` не мутируется: возвращается новая оболочка с новым массивом недель.
 */
export function withManualBbWeeks(program: UserProgram, weeks: UserWeek[]): UserProgram {
  if (!program) return program;
  const dir = program.meta?.direction;
  if (dir === 'bb' && program.bb) {
    return { ...program, bb: { ...program.bb, weeks } };
  }
  if (dir === 'hybrid' && program.hybrid) {
    return { ...program, hybrid: { ...program.hybrid, bbWeeks: weeks } };
  }
  return { ...program };
}

/**
 * id упражнения из `EXERCISE_CATALOG` по отображаемому имени (trim + lower).
 * Ищет по `name` (и легаси-полю `exerciseName`); неизвестное/пустое → null.
 */
export function catalogIdByName(name: string | null | undefined): string | null {
  const norm = String(name ?? '')
    .toLowerCase()
    .trim();
  if (!norm) return null;
  const hit = (EXERCISE_CATALOG as CatalogNameLike[]).find((c) => {
    const n = String(c?.name ?? '')
      .toLowerCase()
      .trim();
    const en = String(c?.exerciseName ?? '')
      .toLowerCase()
      .trim();
    return n === norm || (!!en && en === norm);
  });
  return hit?.id ? String(hit.id) : null;
}

/** Является ли программа ручной ББ/hybrid с непустым списком недель. */
export function isManualBbProgram(program: UserProgram | null | undefined): boolean {
  if (!program?.meta) return false;
  const dir = program.meta.direction;
  if (dir !== 'bb' && dir !== 'hybrid') return false;
  const weeks = manualBbWeeksOf(program);
  return Array.isArray(weeks) && weeks.length > 0;
}
