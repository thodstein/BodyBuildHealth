/**
 * hybrid-export.shared.ts — общие правила экспорта hybrid-программ
 * (powerbuilder: ПЛ-цикл + ББ-часть).
 *
 * У hybrid две легальные формы:
 *  1) `bbWeeks` уже содержат развёрнутые тяжёлые ПЛ-дни + аксессуары
 *     (`HybridPlanPanel.apply`, `plInBbWeeks: true`) — тогда `plRef` нужен
 *     только для прогрессии/рантайма, а экспорт не должен повторно разворачивать
 *     цикл (иначе каждое событие/тренировка дублируются);
 *  2) `bbWeeks` несут только ББ-часть (авто-заполнение / шаблоны), а сила живёт
 *     в `plRef.sourceCycleId` — тогда экспорт обязан добавить недели LMS-цикла.
 *
 * Старые сохранённые гибриды из панели не имеют флага — для них форма
 * определяется по `focus` сессий (`HybridPlanPanel.apply` пишет туда
 * `squat|bench|deadlift|other`, ББ-билдер — мышечный фокус).
 */
import type { HybridProgramBody } from '../user-program/user-program.types';

const PL_LIFT_FOCUS = new Set(['squat', 'bench', 'deadlift', 'other']);

/** true — `bbWeeks` уже включают тяжёлые ПЛ-дни (разворачивать `plRef` не нужно). */
export function hybridPlEmbeddedInBbWeeks(hybrid: HybridProgramBody | null | undefined): boolean {
  if (!hybrid) return false;
  if (hybrid.plInBbWeeks === true) return true;
  if (hybrid.plInBbWeeks === false) return false;
  return (hybrid.bbWeeks ?? []).some((week) =>
    (week.sessions ?? []).some((session) => PL_LIFT_FOCUS.has(String((session as { focus?: unknown }).focus ?? ''))),
  );
}

function validDow(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6;
}

/**
 * Дни недели для ПЛ-части гибрида формы (2), когда `bbWeeks` — отдельные
 * ББ-дни: ПЛ-сессии ставим на свободные дни недели после занятых ББ, чтобы
 * события календаря не сталкивались в один день. Занятые дни считаются
 * по-недельному (ББ-дни могут отличаться от недели к неделе); если свободных
 * дней меньше, чем сессий цикла, остальные циклично используют свободные дни,
 * а при полностью занятой неделе — идут по `i % 7`.
 */
export function hybridPlDowBySession(
  hybrid: HybridProgramBody | null | undefined,
  cycleSessions: number,
  weekNumber = 1,
): Record<number, number> {
  const count = Math.max(1, Math.min(7, Math.round(cycleSessions) || 1));
  const bbWeeks = hybrid?.bbWeeks ?? [];
  const week = bbWeeks.find((w) => w.week === weekNumber) ?? bbWeeks[weekNumber - 1];
  const used = new Set<number>();
  (week?.sessions ?? []).forEach((session, si) => {
    const dow = (session as { dayOfWeek?: unknown }).dayOfWeek;
    // Как в ICS: без валидного dayOfWeek сессия встаёт на `si % 7`.
    used.add(validDow(dow) ? dow : si % 7);
  });
  const free: number[] = [];
  for (let day = 0; day < 7; day += 1) {
    if (!used.has(day)) free.push(day);
  }
  const out: Record<number, number> = {};
  for (let i = 0; i < count; i += 1) {
    if (i < free.length) out[i] = free[i];
    else out[i] = free.length ? free[i % free.length] : i % 7;
  }
  return out;
}
