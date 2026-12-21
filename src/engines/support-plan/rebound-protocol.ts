/**
 * support-plan/rebound-protocol.ts — выбор ПКТ-протокола для прогноза ребаунда.
 *
 * Раньше `CalcMapperCard` жёстко выбирал `hcg+clomid` по флагу hasTest и
 * `clomid+nolva` иначе — без учёта эфира/длины курса. Здесь используется уже
 * существующее правило ветвления `pctVariantFor` (`support-phase-labs.engine.ts`:
 * длинный эфир T½ >100 ч → hCG-мост, короткий/орал → SERM-сразу) и готовые
 * ключи `PCT_ENHANCEMENT` модели ребаунда. Это выбор допущения модели для
 * прогноза, а не назначение схемы ПКТ; новых доз/схем не вводится.
 */
import { PHARMA_DB } from '../../core/pharma-database';
import { isLongEsterHalfLife, pctVariantFor } from '../support-phase-labs.engine';
import type { ReboundInput } from '../rebound-modeling.engine';

export type ReboundPctProtocol = NonNullable<ReboundInput['pctProtocol']>;

export interface ReboundProtocolPed {
  id?: string | null;
  pClass?: string | null;
}

function pedHalfLifeHours(id: string): number | null {
  const raw = String(id || '').trim();
  if (!raw) return null;
  const ph =
    (PHARMA_DB as Record<string, { pk?: { halfLifeHours?: number } }>)[raw] ||
    (PHARMA_DB as Record<string, { pk?: { halfLifeHours?: number } }>)[raw.toLowerCase()];
  const hl = ph?.pk?.halfLifeHours;
  return typeof hl === 'number' && Number.isFinite(hl) ? hl : null;
}

/** Есть ли в списке ПКТ длинный эфир (T½ > 100 ч) по данным PHARMA_DB. */
export function hasLongEsterPed(peds: Array<ReboundProtocolPed | null | undefined>): boolean {
  return (peds || []).some((p) => {
    if (!p) return false;
    return isLongEsterHalfLife(pedHalfLifeHours(String(p.id || '')));
  });
}

/**
 * Ключ протокола для `calculateReboundTrajectory`:
 * длинный эфир → `hcg+clomid` (hCG-мост + SERM), короткий эфир/орал → `clomid+nolva`
 * (SERM сразу). При отсутствии данных об эфире — прежний SERM-дефолт, не `none`.
 */
export function selectReboundPctProtocol(peds: Array<ReboundProtocolPed | null | undefined>): ReboundPctProtocol {
  const hasLong = hasLongEsterPed(peds);
  const variant = pctVariantFor(hasLong);
  if (variant === 'hcg-bridge') return 'hcg+clomid';
  return 'clomid+nolva';
}

export function reboundPctProtocolLabel(protocol?: string | null): string {
  switch (protocol) {
    case 'hcg+clomid':
      return 'hCG-мост + кломифен (длинный эфир, T½ >100 ч)';
    case 'clomid+nolva':
      return 'кломифен + тамоксифен (короткий эфир/орал)';
    case 'clomid':
      return 'кломифен';
    case 'nolva':
      return 'тамоксифен';
    case 'hcg+nolva':
      return 'hCG-мост + тамоксифен';
    case 'none':
      return 'без ПКТ (модель)';
    default:
      return protocol || 'не указан';
  }
}
