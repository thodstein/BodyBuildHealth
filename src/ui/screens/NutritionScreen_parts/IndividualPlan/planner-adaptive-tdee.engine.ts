/**
 * planner-adaptive-tdee.engine.ts — непрерывная адаптивная оценка TDEE
 * (MacroFactor / Carbon style): time-weighted EWMA тренд веса с подавлением
 * скачков воды, фильтр неполных дней дневника, импутация пропусков без стыда,
 * байесовский бленд априорного и эмпирического TDEE (без двойного вычета
 * метаболической адаптации) и ограниченный чек-ин дельты калорий.
 *
 * Чистая детерминированная функция — без доступа к localStorage.
 */

import { shiftIsoDate } from '../../../../core/local-date';

export interface AdaptiveWeightPoint {
  date: string;
  weightKg: number;
  isWaterSpikeFlagged?: boolean;
  isRefeed?: boolean;
  isLuteal?: boolean;
}

export interface AdaptiveIntakeDay {
  date: string;
  kcal: number;
  isRefeed?: boolean;
}

export interface AdaptiveTdeeInput {
  weightLog: AdaptiveWeightPoint[];
  intakeDays: AdaptiveIntakeDay[];
  expectedTargetKcal: number;
  formulaPriorTdee?: number;
  goal: string;
  customTargetRatePctPerWeek?: number;
  windowDays?: number;
  windowEndDate?: string;
  flaggedDates?: string[];
}

export interface EwmaWeightPoint {
  date: string;
  rawKg: number;
  trendKg: number;
  dtDays: number;
  isDampened: boolean;
}

export interface AdaptiveTdeeEstimate {
  estimatedTdee: number;
  empiricalTdee: number;
  formulaPriorTdee: number;
  smoothedIntakeKcal: number;
  trendWeightKg: number | null;
  startTrendKg: number | null;
  weeklyDeltaKg: number | null;
  actualRatePctPerWeek: number | null;
  targetRatePctPerWeek: number;
  confidence: number;
  validLogDays: number;
  excludedPartialDays: number;
  imputedDays: number;
  weighInCount: number;
  weightSpanDays: number;
  dampenedSpikeCount: number;
  recommendedDeltaKcal: number;
  allowAutoApply: boolean;
  hasEnoughData: boolean;
  rationale: string;
}

const KCAL_PER_KG = 7700;
const EWMA_TAU_DAYS = 7;
const WATER_SPIKE_REL_THRESHOLD = 0.015;
const OUTLIER_ALPHA_FACTOR = 0.25;
const MAX_CONFIDENCE = 0.85;
const AUTO_APPLY_MIN_CONFIDENCE = 0.45;
const AUTO_APPLY_MIN_LOG_DAYS = 5;
const MAX_CHECKIN_DELTA_KCAL = 250;
const CHECKIN_STEP_KCAL = 25;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const daysBetween = (a: string, b: string): number => {
  const da = new Date(`${a}T00:00:00Z`).getTime();
  const db = new Date(`${b}T00:00:00Z`).getTime();
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 0;
  return Math.round((db - da) / 86400000);
};

/** Целевой темп изменения веса (%/нед) по цели атлета. */
export function targetWeeklyRatePct(goal: string, customTargetRatePctPerWeek?: number): number {
  if (customTargetRatePctPerWeek != null && Number.isFinite(customTargetRatePctPerWeek)) {
    return customTargetRatePctPerWeek;
  }
  const g = String(goal || '').trim().toLowerCase();
  if (g === 'mini_cut' || g === 'minicut') return -0.8;
  if (g === 'cut' || g === 'cutting' || g === 'deficit' || g === 'fat_loss') return -0.5;
  if (g === 'mass' || g === 'bulk' || g === 'lean_bulk' || g === 'surplus') return 0.25;
  if (g === 'strength') return 0.15;
  return 0; // maintenance / recomp / recomposition / health / rehab / post_cut
}

/**
 * Time-weighted EWMA веса:
 * alpha = 1 - exp(-max(1, dtDays) / 7).
 * Разовые скачки воды (|raw - prevEwma| / prevEwma > 0.015 или флаг рефида/лютеиновой фазы)
 * демпфируются коэффициентом 0.25 * alpha.
 */
export function computeEwmaWeightTrend(
  weightLog: AdaptiveWeightPoint[],
  flaggedDates?: string[],
): EwmaWeightPoint[] {
  const flaggedSet = new Set((flaggedDates || []).filter((d) => ISO_DATE_RE.test(d)));
  const byDate = new Map<string, { sumKg: number; count: number; flagged: boolean }>();

  for (const w of Array.isArray(weightLog) ? weightLog : []) {
    if (!w || typeof w.date !== 'string' || !ISO_DATE_RE.test(w.date)) continue;
    if (!Number.isFinite(w.weightKg) || w.weightKg <= 0) continue;
    const prev = byDate.get(w.date);
    const flagged = Boolean(w.isWaterSpikeFlagged || w.isRefeed || w.isLuteal || flaggedSet.has(w.date));
    if (prev) {
      prev.sumKg += w.weightKg;
      prev.count += 1;
      prev.flagged = prev.flagged || flagged;
    } else {
      byDate.set(w.date, { sumKg: w.weightKg, count: 1, flagged });
    }
  }

  const sorted = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, agg]) => ({
      date,
      weightKg: agg.sumKg / agg.count,
      flagged: agg.flagged,
    }));

  if (sorted.length === 0) return [];

  const result: EwmaWeightPoint[] = [];
  let ewma = sorted[0].weightKg;
  result.push({
    date: sorted[0].date,
    rawKg: sorted[0].weightKg,
    trendKg: ewma,
    dtDays: 0,
    isDampened: false,
  });

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const dtDays = Math.max(1, daysBetween(sorted[i - 1].date, cur.date));
    const baseAlpha = 1 - Math.exp(-dtDays / EWMA_TAU_DAYS);
    const relDiff = ewma > 0 ? Math.abs(cur.weightKg - ewma) / ewma : 0;
    const isDampened = relDiff > WATER_SPIKE_REL_THRESHOLD || cur.flagged;
    const effectiveAlpha = isDampened ? OUTLIER_ALPHA_FACTOR * baseAlpha : baseAlpha;
    ewma = ewma + effectiveAlpha * (cur.weightKg - ewma);
    result.push({
      date: cur.date,
      rawKg: cur.weightKg,
      trendKg: ewma,
      dtDays,
      isDampened,
    });
  }

  return result;
}

function buildRationale(params: {
  hasEnoughData: boolean;
  validLogDays: number;
  minValidKcal: number;
  excludedPartialDays: number;
  imputedDays: number;
  weighInCount: number;
  weightSpanDays: number;
  dampenedSpikeCount: number;
  estimatedTdee: number;
  smoothedIntakeKcal: number;
  actualRatePctPerWeek: number | null;
  targetRatePctPerWeek: number;
  confidence: number;
  recommendedDeltaKcal: number;
  allowAutoApply: boolean;
}): string {
  const {
    hasEnoughData,
    validLogDays,
    minValidKcal,
    excludedPartialDays,
    imputedDays,
    weighInCount,
    weightSpanDays,
    dampenedSpikeCount,
    estimatedTdee,
    smoothedIntakeKcal,
    actualRatePctPerWeek,
    targetRatePctPerWeek,
    confidence,
    recommendedDeltaKcal,
    allowAutoApply,
  } = params;

  if (!hasEnoughData) {
    if (validLogDays < 4) {
      return `Недостаточно полных дней дневника (${validLogDays} из ≥4; порог ≥${Math.round(minValidKcal)} ккал исключает неполные записи) — используем расчётную норму TDEE (${estimatedTdee} ккал).`;
    }
    return `Недостаточно данных тренда веса за ≥7 дней (${weighInCount} замеров, охват ${weightSpanDays} дн.) — предварительная оценка TDEE ${estimatedTdee} ккал без автокоррекции.`;
  }

  const parts: string[] = [];
  const rateStr = actualRatePctPerWeek != null ? `${actualRatePctPerWeek > 0 ? '+' : ''}${round1(actualRatePctPerWeek)}%/нед` : '—';
  const targetStr = `${targetRatePctPerWeek > 0 ? '+' : ''}${round1(targetRatePctPerWeek)}%/нед`;
  parts.push(`Тренд веса ${rateStr} при цели ${targetStr}; оценка расхода ${estimatedTdee} ккал/день (приём ~${smoothedIntakeKcal} ккал)`);

  if (dampenedSpikeCount > 0) {
    parts.push(`сглажено ${dampenedSpikeCount} водн. скачк.`);
  }
  if (imputedDays > 0 || excludedPartialDays > 0) {
    parts.push(`дополнено ${imputedDays} пропущ./неполн. дн. средним по ${validLogDays} полным дням`);
  }

  const confPct = Math.round(confidence * 100);
  if (recommendedDeltaKcal === 0) {
    parts.push(`темп в пределах цели — калораж сохраняем (уверенность ${confPct}%).`);
  } else {
    const sign = recommendedDeltaKcal > 0 ? '+' : '';
    const action = recommendedDeltaKcal < 0 ? 'снижение' : 'прибавка';
    const note = allowAutoApply
      ? `уверенность ${confPct}%`
      : `низкая уверенность ${confPct}% — проверьте вручную`;
    parts.push(`${action} ${sign}${recommendedDeltaKcal} ккал/день (${note}).`);
  }

  return parts.join('; ');
}

/**
 * Непрерывный адаптивный оценщик TDEE и недельного чек-ина.
 */
export function estimateAdaptiveTdee(input: AdaptiveTdeeInput): AdaptiveTdeeEstimate {
  const expectedTargetKcal = Math.max(0, Number(input.expectedTargetKcal) || 0);
  const targetRate = targetWeeklyRatePct(input.goal, input.customTargetRatePctPerWeek);
  const minValidKcal = Math.max(400, expectedTargetKcal * 0.35);

  const validIntakeRaw = (Array.isArray(input.intakeDays) ? input.intakeDays : []).filter(
    (d) => d && typeof d.date === 'string' && ISO_DATE_RE.test(d.date) && Number.isFinite(d.kcal) && d.kcal >= 0,
  );
  const validWeightRaw = (Array.isArray(input.weightLog) ? input.weightLog : []).filter(
    (w) => w && typeof w.date === 'string' && ISO_DATE_RE.test(w.date) && Number.isFinite(w.weightKg) && w.weightKg > 0,
  );

  let endDate = input.windowEndDate && ISO_DATE_RE.test(input.windowEndDate) ? input.windowEndDate : '';
  if (!endDate) {
    for (const d of validIntakeRaw) {
      if (!endDate || d.date > endDate) endDate = d.date;
    }
    for (const w of validWeightRaw) {
      if (!endDate || w.date > endDate) endDate = w.date;
    }
  }

  const maxWindowDays = clamp(Math.round(input.windowDays ?? 14), 3, 28);
  const nominalStart = endDate ? shiftIsoDate(endDate, -(maxWindowDays - 1)) : '';

  // Агрегация приёма пищи по датам в пределах окна.
  const intakeByDate = new Map<string, number>();
  for (const d of validIntakeRaw) {
    if (nominalStart && d.date < nominalStart) continue;
    if (endDate && d.date > endDate) continue;
    intakeByDate.set(d.date, (intakeByDate.get(d.date) || 0) + d.kcal);
  }

  const windowIntakeEntries = Array.from(intakeByDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, kcal]) => ({ date, kcal }));

  const validDays = windowIntakeEntries.filter((d) => d.kcal >= minValidKcal);
  const excludedPartialDays = windowIntakeEntries.length - validDays.length;
  const validLogDays = validDays.length;

  // Определяем реальную длину активного окна (не приписываем пропуски до старта дневника).
  let earliestActiveDate = '';
  for (const d of windowIntakeEntries) {
    if (!earliestActiveDate || d.date < earliestActiveDate) earliestActiveDate = d.date;
  }
  for (const w of validWeightRaw) {
    if (nominalStart && w.date < nominalStart) continue;
    if (endDate && w.date > endDate) continue;
    if (!earliestActiveDate || w.date < earliestActiveDate) earliestActiveDate = w.date;
  }
  const activeCalendarDays =
    earliestActiveDate && endDate
      ? clamp(daysBetween(earliestActiveDate, endDate) + 1, 1, maxWindowDays)
      : 0;

  const avgValidKcal =
    validLogDays > 0
      ? validDays.reduce((s, d) => s + d.kcal, 0) / validLogDays
      : expectedTargetKcal;

  // Импутация пропущенных/неполных дней только при validLogDays >= 4.
  const imputedDays = validLogDays >= 4 ? Math.max(0, activeCalendarDays - validLogDays) : 0;
  const smoothedIntakeKcal = Math.round(avgValidKcal);

  // EWMA веса по всей доступной истории до endDate, затем срез по окну.
  const weightUpToEnd = endDate ? validWeightRaw.filter((w) => w.date <= endDate) : validWeightRaw;
  const fullEwma = computeEwmaWeightTrend(weightUpToEnd, input.flaggedDates);
  const windowEwma =
    nominalStart && endDate
      ? fullEwma.filter((p) => p.date >= nominalStart && p.date <= endDate)
      : fullEwma;

  const weighInCount = windowEwma.length;
  const dampenedSpikeCount = windowEwma.filter((p) => p.isDampened).length;
  const lastEwmaPoint = windowEwma[windowEwma.length - 1] || fullEwma[fullEwma.length - 1] || null;
  const firstWindowEwma = windowEwma[0] || null;

  const trendWeightKgRaw = lastEwmaPoint ? lastEwmaPoint.trendKg : null;
  const startTrendKgRaw = firstWindowEwma ? firstWindowEwma.trendKg : null;
  const weightSpanDays =
    windowEwma.length >= 2
      ? Math.max(0, daysBetween(windowEwma[0].date, windowEwma[windowEwma.length - 1].date))
      : 0;

  // Априорный TDEE (если не передан — выводим из expectedTargetKcal и целевого темпа).
  const refWeightKg = startTrendKgRaw ?? trendWeightKgRaw;
  const formulaPriorTdeeRaw =
    input.formulaPriorTdee != null && Number.isFinite(input.formulaPriorTdee) && input.formulaPriorTdee > 0
      ? input.formulaPriorTdee
      : expectedTargetKcal > 0 && refWeightKg != null && refWeightKg > 0
        ? Math.max(800, expectedTargetKcal - (refWeightKg * (targetRate / 100) * KCAL_PER_KG) / 7)
        : Math.max(800, expectedTargetKcal || 2200);

  const hasEnoughData =
    validLogDays >= 4 &&
    weighInCount >= 2 &&
    weightSpanDays >= 7 &&
    startTrendKgRaw != null &&
    trendWeightKgRaw != null;

  let weeklyDeltaKgRaw: number | null = null;
  let actualRatePctPerWeekRaw: number | null = null;
  let empiricalTdeeRaw = formulaPriorTdeeRaw;
  let confidence = 0;
  let estimatedTdee = Math.round(formulaPriorTdeeRaw);
  let recommendedDeltaKcal = 0;

  if (hasEnoughData && startTrendKgRaw != null && trendWeightKgRaw != null) {
    weeklyDeltaKgRaw = ((trendWeightKgRaw - startTrendKgRaw) / weightSpanDays) * 7;
    actualRatePctPerWeekRaw = (weeklyDeltaKgRaw / startTrendKgRaw) * 100;
    // Без двойного вычета метаболической адаптации: эмпирический TDEE уже включает фактический отклик.
    empiricalTdeeRaw = Math.max(800, avgValidKcal - (weeklyDeltaKgRaw * KCAL_PER_KG) / 7);
    confidence = clamp(Math.min(MAX_CONFIDENCE, (validLogDays / 14) * (weighInCount / 7)), 0, MAX_CONFIDENCE);
    estimatedTdee = Math.round(formulaPriorTdeeRaw * (1 - confidence) + empiricalTdeeRaw * confidence);

    const targetDailyOffset = (trendWeightKgRaw * (targetRate / 100) * KCAL_PER_KG) / 7;
    const idealTargetKcal = estimatedTdee + targetDailyOffset;
    const rawDelta =
      expectedTargetKcal > 0
        ? idealTargetKcal - expectedTargetKcal
        : targetDailyOffset - (weeklyDeltaKgRaw * KCAL_PER_KG) / 7;

    if (Math.abs(rawDelta) >= CHECKIN_STEP_KCAL) {
      recommendedDeltaKcal = clamp(
        Math.round(rawDelta / CHECKIN_STEP_KCAL) * CHECKIN_STEP_KCAL,
        -MAX_CHECKIN_DELTA_KCAL,
        MAX_CHECKIN_DELTA_KCAL,
      );
    }
  }

  const allowAutoApply = hasEnoughData && confidence >= AUTO_APPLY_MIN_CONFIDENCE && validLogDays >= AUTO_APPLY_MIN_LOG_DAYS;
  const trendWeightKg = trendWeightKgRaw != null ? round2(trendWeightKgRaw) : null;
  const startTrendKg = startTrendKgRaw != null ? round2(startTrendKgRaw) : null;
  const weeklyDeltaKg = weeklyDeltaKgRaw != null ? round2(weeklyDeltaKgRaw) : null;
  const actualRatePctPerWeek = actualRatePctPerWeekRaw != null ? round2(actualRatePctPerWeekRaw) : null;

  const rationale = buildRationale({
    hasEnoughData,
    validLogDays,
    minValidKcal,
    excludedPartialDays,
    imputedDays,
    weighInCount,
    weightSpanDays,
    dampenedSpikeCount,
    estimatedTdee,
    smoothedIntakeKcal,
    actualRatePctPerWeek,
    targetRatePctPerWeek: targetRate,
    confidence,
    recommendedDeltaKcal,
    allowAutoApply,
  });

  return {
    estimatedTdee,
    empiricalTdee: Math.round(empiricalTdeeRaw),
    formulaPriorTdee: Math.round(formulaPriorTdeeRaw),
    smoothedIntakeKcal,
    trendWeightKg,
    startTrendKg,
    weeklyDeltaKg,
    actualRatePctPerWeek,
    targetRatePctPerWeek: targetRate,
    confidence,
    validLogDays,
    excludedPartialDays,
    imputedDays,
    weighInCount,
    weightSpanDays,
    dampenedSpikeCount,
    recommendedDeltaKcal,
    allowAutoApply,
    hasEnoughData,
    rationale,
  };
}
