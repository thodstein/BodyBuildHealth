/**
 * manual-weekly-metrics.ts — недельная динамика ручной программы (тоннаж, RIR, e1RM).
 *
 * Чистый детерминированный расчёт по `UserProgram.bb/arm/combat/hybrid` неделям:
 *  - warmupActivator-блоки вне рабочего объёма (не входят в упражнения/сеты/тоннаж/RIR/e1RM);
 *  - bodyweight/без веса не входят в tonnage/e1rmMax (null, если весовых сетов нет);
 *  - reps строкой ('8-10', 'AMRAP') → первое целое /\d+/; без цифр сет не идёт в тоннаж/e1RM;
 *  - RIR только числовой (`typeof === 'number'`);
 *  - e1RM — Epley+RIR по канону DUP/прогрессии: w*(1+(reps+rir)/30), при отсутствии
 *    числового RIR — дефолт 2 (w*(1+(reps+2)/30), как `rir ?? 2` у потребителей),
 *    не 0 («до отказа»);
 *  - tonnage округляется до 0.1, e1rmMax — до 0.1;
 *  - hybrid формы 2 (bbWeeks — только ББ-часть, сила в plRef.sourceCycleId): partial=true.
 */
import type { UserProgram, UserWeek } from '../user-program/user-program.types';
import { hybridPlEmbeddedInBbWeeks } from './hybrid-export.shared';

export interface WeeklyProgressionRow {
  week: number;
  phase: string;
  deload: boolean;
  exercises: number;
  sets: number;
  /** кг·повт по сетам с weight>0 (и reps числом/первым целым), иначе null. */
  tonnage: number | null;
  /** Средний RIR по сета́м с числовым rir, иначе null. */
  avgRir: number | null;
  /** max Epley+RIR w*(1+(reps+rir)/30) по сетам weight>0 (rir нет → 2), иначе null. */
  e1rmMax: number | null;
}

export interface WeeklyProgressionMetrics {
  rows: WeeklyProgressionRow[];
  totalTonnage: number;
  bestE1rm: number | null;
  /** true — гибрид формы 2: посчитана только ББ-часть, ПЛ-сила живёт в plRef-цикле. */
  partial?: boolean;
}

function parseReps(reps: unknown): number | null {
  if (typeof reps === 'number') {
    return Number.isFinite(reps) && reps > 0 ? reps : null;
  }
  if (typeof reps === 'string') {
    const m = reps.match(/\d+/);
    if (!m) return null;
    const n = parseInt(m[0], 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

function sourceWeeks(program: UserProgram): UserWeek[] {
  return program.bb?.weeks ?? program.arm?.weeks ?? program.combat?.weeks ?? program.hybrid?.bbWeeks ?? [];
}

/** Гибрид формы 2: bbWeeks без встроенной ПЛ-силы + отдельный ПЛ-цикл в plRef. */
function isPartialHybrid(program: UserProgram): boolean {
  const hybrid = program.hybrid;
  if (!hybrid || program.meta.direction !== 'hybrid') return false;
  const hasCycle = Boolean(hybrid.plRef?.sourceCycleId);
  return hasCycle && !hybridPlEmbeddedInBbWeeks(hybrid);
}

export function computeWeeklyProgressionMetrics(program: UserProgram): WeeklyProgressionMetrics {
  const weeks = sourceWeeks(program);
  const rows: WeeklyProgressionRow[] = [];
  let totalTonnageRaw = 0;
  let bestE1rmRaw: number | null = null;

  for (let wi = 0; wi < weeks.length; wi++) {
    const w = weeks[wi];
    let exercises = 0;
    let sets = 0;
    let tonnageSum = 0;
    let hasWeightedValidSet = false;
    let rirSum = 0;
    let rirCount = 0;
    let e1rmMaxRaw: number | null = null;

    for (const session of w.sessions ?? []) {
      for (const block of session.blocks ?? []) {
        if (block.warmupActivator) continue;
        exercises++;
        for (const set of block.sets ?? []) {
          sets++;
          if (typeof set.rir === 'number' && Number.isFinite(set.rir)) {
            rirSum += set.rir;
            rirCount++;
          }
          const weight =
            typeof set.weight === 'number' && Number.isFinite(set.weight) && set.weight > 0 ? set.weight : 0;
          const reps = parseReps(set.reps);
          if (weight > 0 && reps != null) {
            hasWeightedValidSet = true;
            tonnageSum += weight * reps;
            const rir = typeof set.rir === 'number' && Number.isFinite(set.rir) ? set.rir : 2;
            const e1rm = weight * (1 + (reps + rir) / 30);
            if (e1rmMaxRaw == null || e1rm > e1rmMaxRaw) e1rmMaxRaw = e1rm;
          }
        }
      }
    }

    const tonnage = hasWeightedValidSet ? Math.round(tonnageSum * 10) / 10 : null;
    const avgRir = rirCount > 0 ? rirSum / rirCount : null;
    const e1rmMax = e1rmMaxRaw != null ? Math.round(e1rmMaxRaw * 10) / 10 : null;

    if (tonnage != null) totalTonnageRaw += tonnageSum;
    if (e1rmMaxRaw != null && (bestE1rmRaw == null || e1rmMaxRaw > bestE1rmRaw)) bestE1rmRaw = e1rmMaxRaw;

    rows.push({
      week: typeof w.week === 'number' ? w.week : wi + 1,
      phase: String(w.phase ?? ''),
      deload: !!w.deload || w.phase === 'deload',
      exercises,
      sets,
      tonnage,
      avgRir,
      e1rmMax,
    });
  }

  return {
    rows,
    totalTonnage: Math.round(totalTonnageRaw * 10) / 10,
    bestE1rm: bestE1rmRaw != null ? Math.round(bestE1rmRaw * 10) / 10 : null,
    ...(isPartialHybrid(program) ? { partial: true } : {}),
  };
}
