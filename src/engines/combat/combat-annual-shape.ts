/**
 * combat-annual-shape.ts — листовая проверка формы AnnualCB.
 *
 * Вынесена из `combat-annual.ts`, чтобы `combat-fight-journal.ts` (и через него
 * граф уведомлений `combat-reminders.ts`) могли валидировать год без статической
 * загрузки builder/finalize/taper. Импорт типа `AnnualCB` стирается при сборке —
 * рантайм-граф листа пуст.
 */
import type { AnnualCB } from './combat-annual';

/** P0-11: валидация формы — битый стор больше не роняет print/ICS/Gantt. */
export function isAnnualCBShape(v: unknown): v is AnnualCB {
  if (!v || typeof v !== 'object') return false;
  const a = v as Partial<AnnualCB>;
  if (typeof a.totalWeeks !== 'number' || !Number.isFinite(a.totalWeeks) || a.totalWeeks < 1) return false;
  if (!Array.isArray(a.blocks) || !Array.isArray(a.competitions)) return false;
  return a.blocks.every(
    (b) =>
      !!b &&
      typeof b.weeks === 'number' &&
      Number.isFinite(b.weeks) &&
      b.weeks >= 1 &&
      typeof b.startWeek === 'number' &&
      Number.isFinite(b.startWeek),
  );
}
