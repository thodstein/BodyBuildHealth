/**
 * planner-ea.engine.ts — Energy Availability (EA) for RED-S screening.
 *
 * Mountjoy 2018 IOC RED-S: EA = (EI - EEE) / FFM
 *   ≥45 optimal, 30-45 reduced/at-risk, <30 RED-S risk, <20 severe
 * Sex-specific notes: female → amenorrhea/bone, male → T/recovery
 * Pure function, testable.
 */

export type EAStatus = 'optimal' | 'reduced' | 'risk' | 'severe' | 'unknown';

export interface EAInput {
  intakeKcal: number;
  weightKg: number;
  lbmKg: number; // if 0, derived from bodyFatPct or 0.85*weight
  bodyFatPct?: number;
  bodyFatEstimated?: boolean;
  isTrainingDay: boolean;
  trainDurationMin?: number; // 0 if rest
  trainIntensity?: 'low' | 'medium' | 'high';
  sex?: 'male' | 'female';
  goalKcal?: number; // optional for context in note
}

export interface EAResult {
  ea: number; // kcal/kg FFM/day
  ffm: number;
  eee: number; // exercise EE kcal (net)
  status: EAStatus;
  note: string | null;
  zoneLabel: string;
}

export function computeEA(input: EAInput): EAResult {
  const w = Math.max(30, Number(input.weightKg) || 80);
  let ffm = Number(input.lbmKg) || 0;
  if (!ffm || ffm <= 0) {
    if (input.bodyFatEstimated) {
      ffm = w;
    } else if (typeof input.bodyFatPct === 'number' && input.bodyFatPct > 3 && input.bodyFatPct < 60) {
      ffm = w * (1 - input.bodyFatPct / 100);
    } else {
      ffm = w * 0.85;
    }
  }
  ffm = Math.max(1, ffm);
  // Net EEE (IOC REDs 2023 / Loucks): (MET - 1) * weightKg * hours
  const grossMets = input.trainIntensity === 'high' ? 6.5 : input.trainIntensity === 'medium' ? 5.0 : 4.0;
  const netMets = Math.max(1, grossMets - 1);
  const hours = input.isTrainingDay ? Math.max(0, Number(input.trainDurationMin) || 0) / 60 : 0;
  const eee = Math.round(netMets * w * hours);
  const _eaRaw = (input.intakeKcal - eee) / ffm;
  const eaFinite = Number.isFinite(_eaRaw);
  const ea = eaFinite ? Math.round(_eaRaw) : 0;
  const isMale = input.sex === 'male';
  // IOC REDs 2023 (Mountjoy et al. BJSM 2023): sex-aware LEA zones
  const severeCut = isMale ? 15 : 20;
  const riskCut = isMale ? 27 : 30;
  const optCut = isMale ? 35 : 45;
  let status: EAStatus = 'optimal';
  let note: string | null = null;
  let zoneLabel = `✅ EA optimal ≥${optCut}`;
  if (!eaFinite) {
    return { ea: 0, ffm: Math.round(ffm), eee, status: 'unknown', note: null, zoneLabel: '⚪ EA нет данных' };
  }
  if (ea < severeCut) {
    status = 'severe';
    zoneLabel = `⛔ EA severe <${severeCut}`;
    note = `⛔ RED-S SEVERE: EA ${ea} ккал/кг FFM/день (<${severeCut}). Критический дефицит — немедленное ↑ккал +500-700 или ↓EEE. Риск: кости, гормоны, иммунитет, MPS.`;
  } else if (ea < riskCut) {
    status = 'risk';
    zoneLabel = `🔴 EA risk <${riskCut}`;
    const eff = isMale
      ? 'снижение тестостерона/восстановления/иммунитета'
      : 'аменорея/потеря костей/метаболическое замедление';
    note = `🔴 RED-S риск: EA ${ea} ккал/кг FFM/день (<${riskCut}). Дефицит слишком глубокий относительно нагрузки — ${eff}. Увеличьте ккал на +300-500 или снизьте объём. Целевой EA ${isMale ? '30–40' : '40–45'}.`;
  } else if (ea < optCut) {
    status = 'reduced';
    zoneLabel = `🟡 EA reduced ${riskCut}–${optCut}`;
    note = `🟡 EA ${ea} ккал/кг FFM/день (${riskCut}–${optCut}, сниженная зона). Контролируйте восстановление/цикл/либидо; не задерживайтесь долго. Цель ≥${optCut}.`;
  }
  if (input.bodyFatEstimated) {
    const caution = '⚪ EA посчитана по весу: % жира не указан, оценка КОНСЕРВАТИВНАЯ (FFM = вес). Укажите % жира для точности.';
    note = note ? `${caution}\n${note}` : caution;
    if (status === 'optimal') zoneLabel = '⚪ EA optimal (оценка по весу)';
  }
  return { ea, ffm: Math.round(ffm), eee, status, note, zoneLabel };
}

/**
 * Безопасный порог калорийности для предотвращения тяжёлого RED-S (<15 M / <20 F ккал/кг FFM).
 * Держит запас +5 ккал/кг FFM поверх жёсткого клинического порога IOC REDs 2023.
 */
export function minSafeKcalForEA(lbmKg: number, eeeKcal: number, sex?: 'male' | 'female' | string): number {
  const ffm = Math.max(25, Number(lbmKg) || 55);
  const severeCut = sex === 'male' ? 15 : 20;
  return Math.round(ffm * (severeCut + 5) + Math.max(0, Number(eeeKcal) || 0));
}
