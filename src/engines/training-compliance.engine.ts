/**
 * training-compliance.engine.ts — единый канон compliance дня плана.
 *
 * Зачем отдельный модуль:
 *  - хаб проведения (`training-heat.engine`) считал выполнение по подходам,
 *    а календарь (`training-calendar.engine`) — по тоннажу; один и тот же
 *    частично выполненный день мог быть `done` в хабе и `partial` в календаре;
 *  - пороги 80/30 были продублированы в обоих движках.
 *
 * Метрика:
 *  - ручная отметка («✓ Отм.») → 100: факт подтверждён, объём не вводился;
 *  - нет факта → 0;
 *  - основной показатель — ПОДХОДЫ (`actual.sets / planned.sets`): число
 *    подходов не зависит от единиц веса и остаётся осмысленным для
 *    bodyweight-плана, где вес не указан и `volume = 0`;
 *  - если плановых подходов нет или в факте нет подходов — тоннаж
 *    (`actual.volume / planned.volume`), чтобы данные без sets не терялись;
 *  - иначе факт с любой работой (sets > 0 или volume > 0) → 100, пустой факт → 0.
 *
 * Модуль чистый: без React/DOM/localStorage.
 */

export type ComplianceStatus = 'done' | 'partial' | 'missed';

export interface CompliancePlanned {
  sets?: number;
  volume?: number;
}

export interface ComplianceActual {
  sets?: number;
  volume?: number;
  /** День закрыт вручную: факт подтверждён без введённых подходов/тоннажа. */
  manual?: boolean;
}

export const COMPLIANCE_DONE_MIN = 80;
export const COMPLIANCE_PARTIAL_MIN = 30;

function positive(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function clampPercent(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Статус по шкале 0..100: >=80 — done, >=30 — partial, иначе missed. */
export function complianceStatus(value: unknown): ComplianceStatus {
  const pct = clampPercent(Number(value));
  return pct >= COMPLIANCE_DONE_MIN ? 'done' : pct >= COMPLIANCE_PARTIAL_MIN ? 'partial' : 'missed';
}

/** Compliance дня плана 0..100 по плану и факту (с учётом ручной отметки). */
export function calcCompliance(
  planned: CompliancePlanned | null | undefined,
  actual: ComplianceActual | null | undefined,
): number {
  if (!actual) return 0;
  if (actual.manual) return 100;
  const plannedSets = positive(planned?.sets);
  const actualSets = positive(actual.sets);
  // Основная метрика — подходы: стабильна между единицами веса и работает
  // для bodyweight-дней, где плановый тоннаж равен 0.
  if (plannedSets > 0 && actualSets > 0) {
    return clampPercent((actualSets / plannedSets) * 100);
  }
  const plannedVolume = positive(planned?.volume);
  const actualVolume = positive(actual.volume);
  if (plannedVolume > 0 && actualVolume > 0) {
    return clampPercent((actualVolume / plannedVolume) * 100);
  }
  return actualSets > 0 || actualVolume > 0 ? 100 : 0;
}
