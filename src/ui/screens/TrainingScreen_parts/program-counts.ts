/**
 * program-counts.ts — «сколько недель/тренировок в программе» для истории,
 * контрольных точек и диагностики хранилища.
 *
 * Один источник вместо копий по карточкам: у направлений разная структура
 * (`bb/arm/combat` — недели с сессиями, `hybrid` — `bbWeeks`, `pl` — дни в
 * `customWeeks` или внешний LMS-цикл), и раньше PL/hybrid показывали «0 нед».
 */
import type { UserProgram } from '../../../engines/user-program/user-program.types';

export interface ProgramCounts {
  weeks: number;
  sessions: number;
}

/** Недели и тренировки для любого направления; 0/0 — данных нет. */
export function programCounts(program: UserProgram | null | undefined): ProgramCounts {
  if (!program || typeof program !== 'object') return { weeks: 0, sessions: 0 };
  const bodyWeeks = program.bb?.weeks ?? program.arm?.weeks ?? program.combat?.weeks;
  if (Array.isArray(bodyWeeks) && bodyWeeks.length) {
    return {
      weeks: bodyWeeks.length,
      sessions: bodyWeeks.reduce((sum, week) => sum + (week.sessions?.length ?? 0), 0),
    };
  }
  const hybridWeeks = program.hybrid?.bbWeeks;
  if (Array.isArray(hybridWeeks) && hybridWeeks.length) {
    return {
      weeks: hybridWeeks.length,
      sessions: hybridWeeks.reduce((sum, week) => sum + (week.sessions?.length ?? 0), 0),
    };
  }
  const plWeeks = program.pl?.customWeeks;
  if (Array.isArray(plWeeks) && plWeeks.length) {
    return {
      weeks: plWeeks.length,
      sessions: plWeeks.reduce((sum, week) => sum + (week.days?.length ?? 0), 0),
    };
  }
  return { weeks: 0, sessions: 0 };
}
