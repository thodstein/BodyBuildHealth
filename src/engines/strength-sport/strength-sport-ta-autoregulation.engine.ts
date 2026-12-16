/**
 * strength-sport-ta-autoregulation.engine.ts — сводный слой авторегуляции ТА.
 *
 * Только СОБИРАЕТ уже существующие сигналы и объясняет, что билдер с ними сделал:
 * ACWR (эвристика проекта + сводка 21 д, PMID 33276325), VBT-потеря скорости >20%
 * (Pareja-Blanco 2017, PMID 27038416; VL≤25% → 1RM, PMID 35038063), дневник e1RM −5%/28д
 * (эвристика; VBT-прогноз 1RM рывка PMID 41710435), HRV (advisory; SR/MA PMID 34639599
 * + наблюдения PMID 33383719, PMID 21273908).
 * Веса задним числом не меняет: срезы уже применены в builder/cycle, если данные
 * были переданы. HRV намеренно не является автоправкой веса.
 */

import type { StrengthSportAutoregulationInfo } from './strength-sport.types';
import { EVIDENCE_ACWR, EVIDENCE_E1RM, EVIDENCE_HRV, EVIDENCE_VBT20 } from './strength-sport-evidence';

export interface TaAutoregulationInput {
  acwr?: { ratio: number; zone: string } | null;
  hrv?: { zone?: string | null; ewma?: number | null; last?: number | null } | null;
  velocityLossPct?: number | null;
  diaryTrend?: Array<{ lift: string; changePct: number }> | null;
}

const SOURCE =
  'ACWR — правило билдера (эвристика), сводка нагрузки 21 д PMID 33276325 (наблюдательное); ' +
  'VBT 20% — Pareja-Blanco 2017 PMID 27038416, VL≤25%→1RM PMID 35038063, низкий VL→прыжки/спринт PMID 36178597; ' +
  'e1RM — тренд дневника (эвристика), VBT-прогноз 1RM рывка PMID 41710435; ' +
  'HRV — SR/MA PMID 34639599 (выносливость) + наблюдения PMID 33383719 (n=12), PMID 21273908 (n=7), advisory.';

export function buildAutoregulation(input: TaAutoregulationInput): StrengthSportAutoregulationInfo | null {
  const flags: string[] = [];
  const advice: string[] = [];
  const acwrZone = String(input.acwr?.zone || '').toLowerCase();
  const hrvZone = String(input.hrv?.zone || '').toLowerCase();
  const vLoss = Number(input.velocityLossPct);
  const trends = Array.isArray(input.diaryTrend) ? input.diaryTrend : [];
  const worstTrend = trends.reduce<number | null>(
    (min, t) =>
      Number.isFinite(Number(t?.changePct)) && (min == null || Number(t.changePct) < min) ? Number(t.changePct) : min,
    null,
  );
  let level: 'ok' | 'caution' | 'high' = 'ok';

  if (acwrZone === 'dangerous') {
    level = 'high';
    flags.push(`ACWR dangerous${input.acwr?.ratio != null ? ` (${input.acwr.ratio})` : ''}`);
    advice.push('ACWR dangerous: объём ×0.60, RIR+2 — правило билдера.');
  } else if (acwrZone === 'caution') {
    if (level === 'ok') level = 'caution';
    flags.push(`ACWR caution${input.acwr?.ratio != null ? ` (${input.acwr.ratio})` : ''}`);
    advice.push('ACWR caution: объём ×0.85, RIR+1 — правило билдера.');
  }

  if (Number.isFinite(vLoss) && vLoss > 20) {
    if (vLoss > 30) level = 'high';
    else if (level === 'ok') level = 'caution';
    flags.push(`VBT потеря ${Math.round(vLoss)}%`);
    advice.push('VBT потеря >20%: объём ×0.90; >30% — усилить разгрузку (Pareja-Blanco 2017).');
  }

  if (worstTrend != null && worstTrend < -5) {
    if (level === 'ok') level = 'caution';
    flags.push(`e1RM ${worstTrend.toFixed(1)}% за 28д`);
    advice.push('Дневник e1RM −5%+: объём ×0.85, RIR+1 (тренд 28 дней).');
  }

  if (hrvZone === 'dangerous') {
    level = 'high';
    flags.push('HRV dangerous');
    advice.push(
      'HRV dangerous: рассмотрите разгрузку (объём/интенсивность ниже или RIR+1) — advisory, не автоправка веса (SR/MA 2021 + малые наблюдения; уровень низкий).',
    );
  } else if (hrvZone === 'caution') {
    if (level === 'ok') level = 'caution';
    flags.push('HRV caution');
    advice.push(
      'HRV caution: рассмотрите небольшое снижение объёма или RIR+1 — advisory, не автоправка веса (уровень низкий).',
    );
  }

  if (!flags.length) return null;

  return {
    level,
    flags,
    advice,
    note: 'Слой только советует: если эти данные переданы в сборку, билдер уже применил срезы. HRV — не автоправка веса.',
    source: SOURCE,
    evidence: {
      acwr: EVIDENCE_ACWR,
      vbt: EVIDENCE_VBT20,
      hrv: EVIDENCE_HRV,
      e1rm: EVIDENCE_E1RM,
    },
  };
}
