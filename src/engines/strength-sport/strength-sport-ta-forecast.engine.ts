/**
 * strength-sport-ta-forecast.engine.ts — прогноз пика и шумовая полоса прогресса.
 *
 * Прогноз строится той же кривой pmForWeek, что и сам план (strength-sport-progression),
 * и НЕ является гарантией: соревновательная вариативность элиты ~2.3–2.7% (McGuigan &
 * Kane 2004, PMID 15320651), у женщин в 1.3–1.5 раза выше. Диапазоны прироста —
 * планировочная эвристика (McGuigan 2004 + Chaabene 2019, PMID 31801283), а не норма.
 */

import { pmForWeek } from './strength-sport-progression';
import type { StrengthSportInput, StrengthSportProgressForecast, StrengthSportWorkMax } from './strength-sport.types';

type Sex = 'male' | 'female';

const NOISE_PCT: Record<Sex, number> = { male: 2.5, female: 3.5 };

const BLOCK_RANGE: Record<string, [number, number]> = {
  beginner: [3, 10],
  intermediate: [2, 5],
  advanced: [0.5, 2.5],
  enhanced: [1, 3],
};

const SOURCE =
  'шум: McGuigan & Kane 2004, PMID 15320651; диапазоны: McGuigan 2004 + Chaabene 2019, PMID 31801283 (планировочная эвристика)';

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function roundHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

export function progressExpectation(
  level: string,
  sex: Sex = 'male',
): { noisePct: number; blockRangePct: [number, number]; note: string; source: string } {
  const noisePct = NOISE_PCT[sex] ?? NOISE_PCT.male;
  const blockRangePct = BLOCK_RANGE[level] ?? BLOCK_RANGE.intermediate;
  return {
    noisePct,
    blockRangePct,
    note: `Планировочная эвристика за 8 недель, не гарантия: ${blockRangePct[0]}–${blockRangePct[1]}% прироста ПМ; шум соревновательного результата ±${noisePct}%.`,
    source: SOURCE,
  };
}

export function forecastPeak(
  wm: StrengthSportWorkMax,
  input: { weeks: number; level: string; goal?: string; sex?: Sex; peds?: string[]; courseIntensity?: string },
): StrengthSportProgressForecast | null {
  const snatch0 = num(wm?.snatch);
  const cj0 = num(wm?.cleanJerk);
  if (!(snatch0 > 0) || !(cj0 > 0)) return null;

  const weeks = Math.max(1, Math.round(num(input.weeks) || 1));
  const pInput = {
    weeks,
    level: input.level,
    goal: input.goal,
    sex: input.sex,
    peds: input.peds,
    courseIntensity: input.courseIntensity,
  } as StrengthSportInput;

  const projectedMax: StrengthSportWorkMax = {};
  const lifts: Array<{ key: keyof StrengthSportWorkMax; liftId: string }> = [
    { key: 'snatch', liftId: 'snatch' },
    { key: 'cleanJerk', liftId: 'clean_and_jerk' },
    { key: 'backSquat', liftId: 'back_squat' },
    { key: 'frontSquat', liftId: 'front_squat' },
    { key: 'deadlift', liftId: 'deadlift' },
  ];
  for (const { key, liftId } of lifts) {
    const pm0 = num(wm?.[key]);
    if (!(pm0 > 0)) continue;
    const projected = pmForWeek(pm0, weeks, pInput, liftId);
    if (projected > 0) (projectedMax as Record<string, number>)[key] = projected;
  }

  const projectedSnatch = num(projectedMax.snatch);
  const projectedCj = num(projectedMax.cleanJerk);
  if (!(projectedSnatch > 0) || !(projectedCj > 0)) return null;

  const noisePct = NOISE_PCT[input.sex === 'female' ? 'female' : 'male'];
  const total = projectedSnatch + projectedCj;
  const totalRange: [number, number] = [
    roundHalf(total * (1 - noisePct / 100)),
    roundHalf(total * (1 + noisePct / 100)),
  ];

  return {
    projectedMax,
    totalRange,
    noisePct,
    note: `прогноз — эвристика на основе pmForWeek, не гарантия; шумовая полоса ${noisePct}%.`,
    source: SOURCE,
  };
}
