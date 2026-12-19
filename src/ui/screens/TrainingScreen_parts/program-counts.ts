/**
 * program-counts.ts — «сколько недель/тренировок в программе» для истории,
 * контрольных точек и диагностики хранилища.
 *
 * Один источник вместо копий по карточкам: у направлений разная структура
 * (`bb/arm/combat` — недели с сессиями, `hybrid` — `bbWeeks` (+ цикл в `plRef`),
 * `pl` — дни в `customWeeks` или внешний LMS-цикл), и раньше PL/hybrid показывали «0 нед».
 */
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { expandCycleWeeks } from '../../../engines/lms/lms-to-pl';
import { hybridPlEmbeddedInBbWeeks } from '../../../engines/manual-constructor/hybrid-export.shared';

export interface ProgramCounts {
  weeks: number;
  sessions: number;
}

function cycleMeta(cycleId: string | null | undefined): { cycle: SRCycleTemplate; sessionsPerWeek: number } | null {
  if (!cycleId) return null;
  const cycle = getCycleById(cycleId);
  if (!cycle) return null;
  return { cycle, sessionsPerWeek: cycle.meta.sessionsPerWeek };
}

/**
 * Runtime/CSV/PDF-канон availableWeeks: meta.weeks доверяем только в пределах
 * реально развёрнутой раскладки цикла (`expandCycleWeeks`).
 */
function cycleFallbackWeeks(cycle: SRCycleTemplate, program: UserProgram): number {
  const available = expandCycleWeeks(cycle).length;
  const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  return available > 0 ? Math.min(declared, available) : declared;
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
  if (program.hybrid) {
    const hybrid = program.hybrid;
    const bbWeeks = Array.isArray(hybrid.bbWeeks) ? hybrid.bbWeeks : [];
    const bbSessions = bbWeeks.reduce((sum, week) => sum + (week.sessions?.length ?? 0), 0);
    // Форма 1: тяжёлые ПЛ-дни уже развёрнуты в bbWeeks — считаем только их.
    if (hybridPlEmbeddedInBbWeeks(hybrid)) {
      return bbWeeks.length ? { weeks: bbWeeks.length, sessions: bbSessions } : { weeks: 0, sessions: 0 };
    }
    // Форма 2: bbWeeks — только ББ-часть, сила живёт в plRef.sourceCycleId.
    const cycle = cycleMeta(hybrid.plRef?.sourceCycleId);
    if (!cycle) return { weeks: bbWeeks.length, sessions: bbSessions };
    const override = hybrid.weeksOverride;
    const cycleWeeks =
      typeof override === 'number' && Number.isFinite(override) && override > 0
        ? Math.max(1, Math.min(52, Math.round(override)))
        : Math.max(1, Math.min(52, cycleFallbackWeeks(cycle.cycle, program)));
    const weeks = Math.max(bbWeeks.length, cycleWeeks);
    return {
      weeks,
      sessions: bbSessions + cycle.sessionsPerWeek * cycleWeeks,
    };
  }
  // PL-LMS: источник — иммутабельный цикл из реестра, customWeeks может быть пустым/стартером.
  const plCycle = cycleMeta(program.pl?.sourceCycleId);
  if (plCycle) {
    const weeks = Math.max(1, Math.min(52, cycleFallbackWeeks(plCycle.cycle, program)));
    return { weeks, sessions: plCycle.sessionsPerWeek * weeks };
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
