/**
 * strength-sport-ped-adaptation.ts — ПЭД-политика объёма для силового планировщика
 * (изолированно, не трогает bb-ped-adaptation).
 *
 * P0-1 (PED-LAYER §4.3): ПЭД-контекст НЕ меняет объём. Специфических РКИ по
 * объёму/интенсивности/восстановлению у пользователей ААС нет, поэтому
 * dose-aware кривые, tEq и скрытые дефолты доз удалены. Множитель всегда 1.00,
 * дозы не назначаются и не запрашиваются; профиль — только для предупреждений
 * и дисклеймера (ПЭД-слой, W6).
 */

export type PedDoses = Record<string, number>;

export interface PedAdaptationSS {
  mrvMult: number;
  details: string;
  label: 'none';
}

const PED_NEUTRAL_DETAILS =
  'ПЭД-контекст не меняет объём: нет ААС-специфичных исследований по нагрузке; дозы не применяются.';

export function adaptForPEDsSS(
  _peds?: string[],
  _pedDoses?: PedDoses,
  _courseIntensity?: string,
  _isWeightCut?: boolean,
): PedAdaptationSS {
  return { mrvMult: 1, details: PED_NEUTRAL_DETAILS, label: 'none' };
}
