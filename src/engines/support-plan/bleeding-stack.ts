/**
 * support-plan/bleeding-stack.ts — единый детектор фибринолитической /
 * антиагрегантной нагрузки плана поддержки (включая высокодозную омега-3).
 *
 * Зачем: список из 12 id дублировался в `CalcMapperCard` и `tz-mapper-engine`, а
 * омега-3 в нём не было — комбинация «омега-3 >3 г/сут + аспирин» молчала и в
 * UI, и в `protocolWarnings`. Порог >3 г/сут — существующее правило приложения
 * (`src/engines/training-methodology.engine.ts:1542`: «Омега-3 >3 г/день — риск
 * кровотечений»), не новое медицинское число. Доза приходит из плана
 * (`resolvePlanDoseDisplay('omega3', weight)`), а не задаётся здесь.
 */
import { canonId } from './shared-constants';

export const FIBRINOLYTIC_STACK_IDS = [
  'nattokinase',
  'serrapeptase',
  'bromelain',
  'lumbrokinase',
  'aspirin',
  'dipyridamole',
  'pentoxifylline',
  'warfarin',
  'enoxaparin',
  'sulodexide',
  'ginkgo',
  'garlic',
] as const;

export const OMEGA3_BLEEDING_DOSE_MG = 3000;

export function isBleedingOmega3Dose(omega3DoseMg?: number): boolean {
  return typeof omega3DoseMg === 'number' && Number.isFinite(omega3DoseMg) && omega3DoseMg > OMEGA3_BLEEDING_DOSE_MG;
}

/**
 * Возвращает канонические id факторов из плана в порядке `FIBRINOLYTIC_STACK_IDS`;
 * `omega3` добавляется в конец, только если она есть в плане и её доза из плана
 * `> 3000 мг/сут`.
 */
export function bleedingStackHits(substanceIds: Array<string | null | undefined>, omega3DoseMg?: number): string[] {
  const inPlan = new Set(substanceIds.map((id) => canonId(String(id || ''))));
  const hits = FIBRINOLYTIC_STACK_IDS.filter((id) => inPlan.has(id)) as string[];
  if (inPlan.has('omega3') && isBleedingOmega3Dose(omega3DoseMg)) {
    hits.push('omega3');
  }
  return hits;
}
