/**
 * strength-sport-plates.engine.ts — раскладка дисков на штангу для соревновательных весов.
 *
 * Оборудование (IWF TCRR 2025, раздел оборудования; те же правила уже используются
 * в strength-sport-attempts.engine для шага 1 кг):
 * - гриф: мужской 20 кг, женский 15 кг;
 * - диски: 25 / 20 / 15 / 10 / 5 / 2.5 / 1.5 / 1 / 0.5 кг;
 * - замки: 2.5 кг каждый (пара — 5 кг).
 *
 * Модель не «угадывает»: если вес меньше грифа или не раскладывается в шаг 0.5 кг,
 * возвращается фактическая сумма и честный остаток. Подбор жадный по убыванию —
 * для этого набора дисков он даёт точное представление любого кратного 0.5 кг.
 */

export const BAR_MALE_KG = 20;
export const BAR_FEMALE_KG = 15;
export const COLLAR_KG = 2.5;
export const IWF_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.5, 1, 0.5] as const;

export interface PlatePerSide {
  kg: number;
  count: number;
}

export interface PlateLoadResult {
  targetKg: number;
  barKg: number;
  collarsKg: number;
  /** Диски на одну сторону (по убыванию). */
  perSide: PlatePerSide[];
  loadedKg: number;
  /** target − loaded (0 — точно; отрицательный — цель меньше грифа). */
  remainderKg: number;
  note: string;
}

export function barWeightFor(sex?: 'male' | 'female' | string | null): number {
  return sex === 'female' ? BAR_FEMALE_KG : BAR_MALE_KG;
}

/**
 * Диски на одну сторону для соревновательного веса.
 * `plates` — доступный набор (по умолчанию IWF); `barKg` — переопределение грифа.
 */
export function platesFor(
  targetKg: number,
  opts?: { sex?: 'male' | 'female' | string | null; barKg?: number; plates?: number[]; collars?: boolean },
): PlateLoadResult {
  const target = Math.max(0, Math.round((Number(targetKg) || 0) * 2) / 2);
  const barKg = Number(opts?.barKg) > 0 ? Number(opts?.barKg) : barWeightFor(opts?.sex);
  const useCollars = opts?.collars !== false;
  const set = (
    Array.isArray(opts?.plates) && opts!.plates!.length ? opts!.plates! : (IWF_PLATES_KG as readonly number[])
  )
    .slice()
    .sort((a, b) => b - a);
  if (target <= barKg) {
    return {
      targetKg: target,
      barKg,
      collarsKg: 0,
      perSide: [],
      loadedKg: barKg,
      remainderKg: target - barKg,
      note: target < barKg ? `вес ${target} кг меньше грифа ${barKg} кг` : `пустой гриф ${barKg} кг`,
    };
  }
  // Замки нужны, когда есть диски; если цель меньше «гриф + замки», считаем без них.
  let collarsKg = useCollars ? COLLAR_KG * 2 : 0;
  let perSideKg = (target - barKg - collarsKg) / 2;
  if (perSideKg < 0) {
    collarsKg = 0;
    perSideKg = Math.max(0, (target - barKg) / 2);
  }
  const perSide: PlatePerSide[] = [];
  let rest = perSideKg;
  for (const kg of set) {
    const count = Math.floor((rest + 1e-9) / kg);
    if (count > 0) {
      perSide.push({ kg, count });
      rest -= count * kg;
    }
  }
  const loadedKg = barKg + collarsKg + 2 * (perSideKg - rest);
  const remainderKg = Math.round((target - loadedKg) * 10) / 10;
  return {
    targetKg: target,
    barKg,
    collarsKg,
    perSide,
    loadedKg: Math.round(loadedKg * 10) / 10,
    remainderKg,
    note:
      remainderKg === 0
        ? `гриф ${barKg}${collarsKg ? ` + замки ${collarsKg}` : ''} + диски на сторону`
        : `не раскладывается точно: загружено ${Math.round(loadedKg * 10) / 10} из ${target} кг (остаток ${remainderKg})`,
  };
}

/** Компактная подпись: «25+10+2.5+1» или «—» для пустого грифа. */
export function platesLabel(result: PlateLoadResult): string {
  if (!result.perSide.length) return '—';
  return result.perSide.map((p) => (p.count > 1 ? `${p.kg}×${p.count}` : String(p.kg))).join('+');
}
