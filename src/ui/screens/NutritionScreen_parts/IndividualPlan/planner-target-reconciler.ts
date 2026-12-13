/**
 * planner-target-reconciler.ts — Единый Atwater-реконсилятор дневных целей.
 *
 * Гарантирует инвариант |kcal - (4·P + 9·F + 4·C)| / kcal <= 0.005 (≤ 0.5%)
 * перед передачей целей в солвер (`buildDayPlan` / `assembleRecipeDay`), чтобы
 * внутреннее противоречие целей никогда не делало сходимость ≤ 3% невозможной.
 */

export interface ReconcileTargetsInput {
  kcal: number;
  p: number;
  f: number;
  c: number;
  /** 'kcal' (default): приоритет калорийности дня (periodization/heavy/luteal/deficit) —
   *  пересчитываем остаточные углеводы (или жиры в кето), сохраняя белок;
   *  'macros': приоритет заданных макросов (refeed/carb-load/ручной режим без жёстких ккал) —
   *  выводим kcal ровно по Atwater 4P+9F+4C. */
  priority?: 'kcal' | 'macros';
  dietStyle?: string;
  minProteinG?: number;
  minFatG?: number;
  minCarbG?: number;
  maxFatG?: number;
}

export interface ReconcileTargetsOutput {
  kcal: number;
  p: number;
  f: number;
  c: number;
  adjusted: boolean;
  atwaterKcal: number;
  discrepancyPct: number;
}

export function atwaterKcalOf(p: number, f: number, c: number): number {
  return Math.round(Math.max(0, p) * 4 + Math.max(0, f) * 9 + Math.max(0, c) * 4);
}

export function reconcileDayTargets(input: ReconcileTargetsInput): ReconcileTargetsOutput {
  const minP = Math.max(0, Math.round(input.minProteinG ?? 0));
  const minF = Math.max(0, Math.round(input.minFatG ?? 0));
  const minC = Math.max(0, Math.round(input.minCarbG ?? 0));
  const maxF = input.maxFatG != null ? Math.max(minF, Math.round(input.maxFatG)) : Infinity;

  const p = Math.max(minP, Math.round(Number(input.p) || 0));
  let f = Math.min(maxF, Math.max(minF, Math.round(Number(input.f) || 0)));
  let c = Math.max(minC, Math.round(Number(input.c) || 0));
  let kcal = Math.max(0, Math.round(Number(input.kcal) || 0));

  const initialAtwater = atwaterKcalOf(p, f, c);
  const initialDisc = kcal > 0 ? Math.abs(kcal - initialAtwater) / kcal : 1;

  if (kcal <= 0 || input.priority === 'macros') {
    const atw = atwaterKcalOf(p, f, c);
    return {
      kcal: atw,
      p,
      f,
      c,
      adjusted: atw !== kcal || f !== Math.round(input.f) || c !== Math.round(input.c) || p !== Math.round(input.p),
      atwaterKcal: atw,
      discrepancyPct: 0,
    };
  }

  if (initialDisc <= 0.005) {
    return {
      kcal,
      p,
      f,
      c,
      adjusted: f !== Math.round(input.f) || c !== Math.round(input.c) || p !== Math.round(input.p),
      atwaterKcal: initialAtwater,
      discrepancyPct: Math.round(initialDisc * 1000) / 10,
    };
  }

  if (input.dietStyle === 'keto') {
    // Кето: сохраняем белок и текущую кето-границу углеводов, закрываем калории жирами в пределах [minF, maxF].
    const solvedF = Math.round((kcal - p * 4 - c * 4) / 9);
    f = Math.min(maxF, Math.max(minF, solvedF));
    const afterFatAtw = atwaterKcalOf(p, f, c);
    if (Math.abs(afterFatAtw - kcal) / kcal > 0.005) {
      const remC = Math.max(minC, Math.round((kcal - p * 4 - f * 9) / 4));
      c = remC;
    }
  } else {
    // Стандарт / периодизация / тяжёлый день / лютеиновая фаза: сохраняем белок и безопасный жир,
    // закрываем разницу ккал углеводами (при переборе ниже minC — пропорционально жирами до minF).
    const solvedC = Math.round((kcal - p * 4 - f * 9) / 4);
    if (solvedC >= minC) {
      c = solvedC;
    } else {
      c = minC;
      const solvedF = Math.round((kcal - p * 4 - c * 4) / 9);
      f = Math.min(maxF, Math.max(minF, solvedF));
    }
  }

  // Если физиологические полы (4P + 9F_min + 4C_min) превышают заданную калорийность > 0.5%,
  // честно синхронизируем kcal по Атуотеру, чтобы цель была математически исполнимой.
  const finalAtw = atwaterKcalOf(p, f, c);
  const finalDisc = kcal > 0 ? Math.abs(finalAtw - kcal) / kcal : 0;
  if (finalDisc > 0.005) {
    kcal = finalAtw;
  }

  const outDisc = kcal > 0 ? Math.abs(kcal - finalAtw) / kcal : 0;
  return {
    kcal,
    p,
    f,
    c,
    adjusted: true,
    atwaterKcal: finalAtw,
    discrepancyPct: Math.round(outDisc * 1000) / 10,
  };
}
