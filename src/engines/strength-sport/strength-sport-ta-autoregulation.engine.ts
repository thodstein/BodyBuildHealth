/**
 * strength-sport-ta-autoregulation.engine.ts — сводный слой авторегуляции ТА.
 *
 * Только СОБИРАЕТ уже существующие сигналы и объясняет, что билдер с ними сделал:
 * ACWR (зоны проекта), VBT-потеря скорости >20% (Pareja-Blanco 2017, PMID 27038416),
 * дневник e1RM −5%/28д, HRV (advisory; мета-анализ 2021, PMID 34639599).
 * Веса задним числом не меняет: срезы уже применены в builder/cycle, если данные
 * были переданы. HRV намеренно не является автоправкой веса.
 */

import type { StrengthSportAutoregulationInfo } from './strength-sport.types';

export interface TaAutoregulationInput {
  acwr?: { ratio: number; zone: string } | null;
  hrv?: { zone?: string | null; ewma?: number | null; last?: number | null } | null;
  velocityLossPct?: number | null;
  diaryTrend?: Array<{ lift: string; changePct: number }> | null;
}

const SOURCE =
  'ACWR/VBT/HRV — существующие пороги strength-sport (паритет builder); VBT 20% — Pareja-Blanco 2017 PMID 27038416; HRV — мета-анализ 2021 PMID 34639599 (advisory).';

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
    advice.push('HRV dangerous: вес ×0.85 — advisory, не автоправка (мета-анализ 2021).');
  } else if (hrvZone === 'caution') {
    if (level === 'ok') level = 'caution';
    flags.push('HRV caution');
    advice.push('HRV caution: вес ×0.94 — advisory.');
  }

  if (!flags.length) return null;

  return {
    level,
    flags,
    advice,
    note: 'Слой только советует: если эти данные переданы в сборку, билдер уже применил срезы. HRV — не автоправка веса.',
    source: SOURCE,
  };
}
