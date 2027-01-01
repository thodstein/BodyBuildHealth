/**
 * health-3d-map.ts — P1 «3D-организм» студии «Здоровье» (HS-1).
 *
 * Маппинг 8 систем здоровья (`health-system-status.engine.ts`) на органы
 * анатомического пака `public/organs/risk-anatomy-{male,female}.glb` (ключи
 * `ORGAN_SYSTEM`/`ORGAN_COLORS` из `risk-3d-anatomy.ts`). Цвет органа = статус
 * его системы (6 статусов → 4 цвета + серый «нет данных»; цвета — `getRiskColor`,
 * как в 3D-рисках). Органы без системы здоровья остаются анатомическими.
 *
 * Своих порогов модуль не вводит: только перевод статуса в цвет/процент для 3D.
 */
import type { HealthSystemId, HealthSystemStatus } from './health-system-status.engine';
import { getRiskColor } from '../../core/utils/risk-colors';

/** Орган (ключ GLB) → система здоровья. Органы вне таблицы — нейтральные. */
export const HEALTH_ORGAN_SYSTEM: Record<string, HealthSystemId> = {
  // Сердце и сосуды
  heart: 'cardio',
  // Печень / желчный
  liver: 'hepatic',
  gallbladder: 'hepatic',
  // Почки и мочевыделение
  kidney_l: 'renal',
  kidney_r: 'renal',
  ureter_l: 'renal',
  ureter_r: 'renal',
  bladder: 'renal',
  // Гормоны и эндокрины (включая HPG-ось)
  pituitary: 'endocrine',
  adrenal_l: 'endocrine',
  adrenal_r: 'endocrine',
  reproductive: 'endocrine',
  prostate: 'endocrine',
  uterus: 'endocrine',
  ovary_l: 'endocrine',
  ovary_r: 'endocrine',
  fallopian_tubes: 'endocrine',
  vagina: 'endocrine',
  breast_l: 'endocrine',
  breast_r: 'endocrine',
  // Метаболизм / ЖКТ
  pancreas: 'metabolic',
  stomach: 'metabolic',
  small_intestine: 'metabolic',
  colon: 'metabolic',
  appendix: 'metabolic',
  esophagus: 'metabolic',
  tongue: 'metabolic',
  salivary_glands: 'metabolic',
  // Кровь / иммунитет
  spleen: 'hematologic',
  thymus: 'inflammation',
};

/** Нейтральный цвет органа без системы / без данных (как в TZ 3D). */
export const HEALTH_3D_NEUTRAL_COLOR = '#64748b';

/** Статус → условный процент для шкалы `getRiskColor` (не диагноз, только цвет). */
export function healthStatusPercent(status: HealthSystemStatus): number | null {
  switch (status) {
    case 'unknown':
      return null;
    case 'optimal':
      return 10;
    case 'normal':
      return 22;
    case 'watch':
      return 45;
    case 'elevated':
      return 65;
    case 'high':
      return 85;
    default:
      return null;
  }
}

/** Цвет органа по статусу системы: серый — нет данных, иначе шкала getRiskColor. */
export function healthStatus3DColor(status: HealthSystemStatus): string {
  const pct = healthStatusPercent(status);
  return pct == null ? HEALTH_3D_NEUTRAL_COLOR : getRiskColor(pct);
}

/** Система здоровья для ключа органа (или null). */
export function healthSystemForOrgan(key: string | null | undefined): HealthSystemId | null {
  if (!key) return null;
  return HEALTH_ORGAN_SYSTEM[key] || null;
}

/** Ключи органов, относящиеся к системе здоровья. */
export function organsOfHealthSystem(system: HealthSystemId): string[] {
  return Object.keys(HEALTH_ORGAN_SYSTEM).filter((k) => HEALTH_ORGAN_SYSTEM[k] === system);
}

/**
 * Цвет конкретного органа по статусу его системы: `null` — орган нейтральный
 * (нет системы здоровья) или статус «нет данных» (тогда анатомический цвет).
 */
export function organStatusColor(
  key: string,
  statusBySystem: Partial<Record<HealthSystemId, HealthSystemStatus>>,
): {
  mapped: boolean;
  color: string | null;
} {
  const sys = healthSystemForOrgan(key);
  if (!sys) return { mapped: false, color: null };
  const st = statusBySystem[sys];
  if (!st || st === 'unknown') return { mapped: true, color: null };
  return { mapped: true, color: healthStatus3DColor(st) };
}

/** Все органы пака, у которых есть система здоровья (для подсчёта покрытия 3D). */
export function mappedHealthOrgans(organKeys: string[]): { mapped: number; total: number; systems: HealthSystemId[] } {
  const sys = new Set<HealthSystemId>();
  let mapped = 0;
  for (const k of organKeys) {
    const s = HEALTH_ORGAN_SYSTEM[k];
    if (s) {
      mapped += 1;
      sys.add(s);
    }
  }
  return { mapped, total: organKeys.length, systems: [...sys] };
}
