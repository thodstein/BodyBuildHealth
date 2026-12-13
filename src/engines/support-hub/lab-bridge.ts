/**
 * engines/support-hub/lab-bridge.ts — «по анализам»: бланк → ступени, титрации, стопы.
 *
 * Новых порогов здесь нет: единицы приводит `readFlatLabs` (`engines/lab-flat.ts`),
 * ступени/титрации/добавки/алерты — `computeTierAdjustments`
 * (`data/lab-tier-recommendations.ts`), сторона шкалы — `LAB_TIERS` и
 * `tierMarkerKey` (`data/lab-tier-ranges.ts`). Модуль чистый: localStorage и React
 * не трогает.
 *
 * `Rx_IDS` — вещества, которые нельзя префиллить без врача (план
 * `docs/SUPPORT-CALC-HUB-MASTER-PLAN-2026-12.md` §5.3): в `addIds` они не попадают.
 * Их титрации остаются в `titrations`/`factors` для показа «только через врача», но
 * вызывающий не должен применять их к дозе автоматически.
 */
import { readFlatLabs } from '../lab-flat';
import { computeTierAdjustments } from '../../data/lab-tier-recommendations';
import { LAB_TIERS, deriveTier, tierMarkerKey } from '../../data/lab-tier-ranges';

export interface LabLike {
  code?: string;
  name?: string;
  value?: number;
  unit?: string;
  date?: string;
}

export interface LabTitration {
  id: string;
  factor: number;
  reason: string;
  marker: string;
  tier: number;
}

export interface LabStop {
  marker: string;
  value: number;
  message: string;
  stopCourse: boolean;
  blockedIds: string[];
}

export interface LabBridgeResult {
  used: number;
  unread: Array<{ code: string; value: number; unit: string }>;
  titrations: LabTitration[];
  addIds: string[];
  stops: LabStop[];
  tierSummary: Array<{ marker: string; value: number; tier: number }>;
  factors: Map<string, number>;
  oldestDate?: string;
  flags: Array<'no_labs' | 'partial_labs'>;
}

/** Rx: показывать, но не префиллить и не применять без врача (§5.3). */
const RX_IDS = new Set(['anastrozole', 'cabergoline', 'telmisartan', 'metoprolol', 'letrozole', 'exemestane']);

/** Id каталога хаба отличается от id ступеней: `iron_bisglycinate` → `iron`. */
const ADD_ID_ALIAS: Record<string, string> = {
  iron_bisglycinate: 'iron',
};

/**
 * Высокая сторона → что не добавляем (зеркало существующих high-веток
 * `TIER_RULES`, а не новые дозы).
 */
const HIGH_BLOCK: Record<string, readonly string[]> = {
  FERRITIN: ['iron'],
  HCT: ['iron'],
  HGB: ['iron'],
  HEMOGLOBIN: ['iron'],
  VITAMIN_D: ['vitamin_d3'],
  ZINC: ['zinc'],
  MAGNESIUM: ['magnesium'],
  B12: ['vitamin_b12'],
  POTASSIUM: ['potassium'],
};

/** Низкая сторона → что противопоказано (гипогликемия: берберин/ALA не добавляем). */
const LOW_BLOCK: Record<string, readonly string[]> = {
  GLUCOSE: ['berberine', 'alpha_lipoic'],
};

/**
 * Что заблокировать по стопу этого маркера.
 *
 * Сторона берётся из `LAB_TIERS` (`value > normal[1]` — высокая, `value < normal[0]`
 * — низкая), id маркера приводится `tierMarkerKey`. Блокировка выдаётся только при
 * ступени >= 1: «не добавлять» — решение ступени, а не догадка по одному числу.
 */
function blockedIdsFor(marker: string, value: number, sex?: 'male' | 'female'): string[] {
  if (deriveTier(marker, value, sex) < 1) return [];
  const key = tierMarkerKey(marker);
  const def = LAB_TIERS[key] ?? LAB_TIERS[marker.toUpperCase()];
  if (!def) return [];
  if (value > def.normal[1]) return [...(HIGH_BLOCK[key] ?? HIGH_BLOCK[marker.toUpperCase()] ?? [])];
  if (value < def.normal[0]) return [...(LOW_BLOCK[key] ?? LOW_BLOCK[marker.toUpperCase()] ?? [])];
  return [];
}

/** Самая ранняя валидная дата бланка; нераспознанная дата не участвует. */
function earliestDate(labs: LabLike[]): string | undefined {
  let best: string | undefined;
  let bestTime = Infinity;
  for (const lab of labs) {
    if (typeof lab.date !== 'string' || lab.date.trim() === '') continue;
    const time = Date.parse(lab.date);
    if (!Number.isFinite(time)) continue;
    if (time < bestTime) {
      bestTime = time;
      best = lab.date;
    }
  }
  return best;
}

export function buildLabBridge(labs: LabLike[] | null | undefined, sex?: 'male' | 'female'): LabBridgeResult {
  const list = Array.isArray(labs) ? labs : [];
  const read = readFlatLabs(list);

  // Только конечные числа: `used` — это «сколько реально прочитано», и та же карта
  // уходит в ступени, чтобы счётчик и расчёт не расходились.
  const values: Record<string, number> = {};
  for (const [code, value] of Object.entries(read.values)) {
    if (Number.isFinite(value)) values[code] = value;
  }
  const used = Object.keys(values).length;

  const adjustments = computeTierAdjustments(values, sex);

  const titrations: LabTitration[] = adjustments.titrations.map((t) => ({
    id: t.id,
    factor: t.factor,
    reason: t.reason,
    marker: t.marker,
    tier: t.tier,
  }));

  // Один id — один множитель. Сильнейший выигрывает: если два маркера просят
  // ×1.5 и ×2, применять меньший значило бы недотитровать.
  const factors = new Map<string, number>();
  for (const t of titrations) {
    const previous = factors.get(t.id);
    if (previous === undefined || t.factor > previous) factors.set(t.id, t.factor);
  }

  const addIds: string[] = [];
  for (const sub of adjustments.addSubs) {
    const id = ADD_ID_ALIAS[sub.id] ?? sub.id;
    if (RX_IDS.has(id) || addIds.includes(id)) continue;
    addIds.push(id);
  }

  const tierSummary = adjustments.tierSummary.map((row) => ({
    marker: row.marker,
    value: row.value,
    tier: row.tier as number,
  }));

  // Стопы из алертов: `stopCourse` или ⛔ — это экстренная ступень.
  const stops: LabStop[] = [];
  const stopped = new Set<string>();
  for (const alert of adjustments.alerts) {
    const stopCourse = alert.stopCourse === true;
    if (!stopCourse && !alert.message.startsWith('⛔')) continue;
    stops.push({
      marker: alert.marker,
      value: alert.value,
      message: alert.message,
      stopCourse,
      blockedIds: blockedIdsFor(alert.marker, alert.value, sex),
    });
    stopped.add(tierMarkerKey(alert.marker));
  }

  // Ступень 1–2 без ⛔ тоже запрещает добавку: высокий ферритин/HCT стоп-курсом не
  // является, но железо не назначают — это `high`-ветки `TIER_RULES`, которые в
  // `alerts` не попадают. Сторона — из `LAB_TIERS` (тех же порогов, что читает
  // `blockedIdsFor`), новых чисел здесь нет. Один маркер — один стоп.
  for (const row of tierSummary) {
    if (row.tier < 1) continue;
    const key = tierMarkerKey(row.marker);
    if (stopped.has(key)) continue;
    const blockedIds = [...new Set(blockedIdsFor(row.marker, row.value, sex))];
    if (blockedIds.length === 0) continue;
    const def = LAB_TIERS[key] ?? LAB_TIERS[row.marker.toUpperCase()];
    if (!def) continue;
    const side = row.value > def.normal[1] ? 'высокое значение' : row.value < def.normal[0] ? 'низкое значение' : '';
    if (!side) continue;
    stopped.add(key);
    stops.push({
      marker: row.marker,
      value: row.value,
      message: `${side} — не добавлять`,
      stopCourse: false,
      blockedIds,
    });
  }

  const flags: Array<'no_labs' | 'partial_labs'> = [];
  if (used === 0) flags.push('no_labs');
  if (read.unread.length > 0) flags.push('partial_labs');

  return {
    used,
    unread: read.unread,
    titrations,
    addIds,
    stops,
    tierSummary,
    factors,
    oldestDate: earliestDate(list),
    flags,
  };
}
