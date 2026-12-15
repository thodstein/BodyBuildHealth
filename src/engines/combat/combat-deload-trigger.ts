/**
 * combat-deload-trigger.ts — G10: чистые триггеры авто-делода для единоборств.
 *
 * Никаких новых порогов и медицинских утверждений: используются только уже
 * существующие зоны ACWR (`optimal/caution/dangerous/undertrained`, `dangerous`
 * = >1.5 в combat-monitoring) и грейды HRV (`optimal/caution/dangerous`).
 * Условия (ровно по спецификации G10):
 *  - ACWR `dangerous` в ДВУХ последних оценках подряд;
 *  - последний HRV-грейд `dangerous`;
 *  - пропущено >= 2 плановые сессии.
 * Пустая/короткая история — повода нет: одна запись ACWR не считается «двумя».
 */

export interface CombatDeloadTriggerInput {
  /** История зон ACWR в хронологическом порядке (последняя — текущая). */
  acwrZones?: string[];
  /** История грейдов HRV в хронологическом порядке (последняя — текущая). */
  hrvGrades?: string[];
  /** Пропущенные плановые сессии (факт план-vs-факт, а не догадка). */
  missedSessions?: number;
}

export interface CombatDeloadTriggerResult {
  trigger: boolean;
  /** Подписи для rationale; пусто, когда триггера нет. */
  reasons: string[];
}

const strings = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
    : [];

export function evaluateCombatDeloadTriggers(input: CombatDeloadTriggerInput = {}): CombatDeloadTriggerResult {
  const reasons: string[] = [];
  const zones = strings(input.acwrZones);
  // Ровно две последние оценки: dangerous должна быть и предыдущая, и текущая.
  if (zones.length >= 2 && zones.slice(-2).every((z) => z === 'dangerous')) {
    reasons.push('ACWR dangerous две оценки подряд');
  }
  const hrv = strings(input.hrvGrades);
  if (hrv.length > 0 && hrv[hrv.length - 1] === 'dangerous') {
    reasons.push('HRV dangerous (последний грейд)');
  }
  const missed = Number(input.missedSessions);
  if (Number.isFinite(missed) && missed >= 2) {
    reasons.push(`пропущено плановых сессий: ${Math.round(missed)}`);
  }
  return { trigger: reasons.length > 0, reasons };
}
