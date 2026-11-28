/**
 * strength-sport-ta-masters.engine.ts — возрастные группы и ограничения Masters.
 *
 * Источники: IMWA Handbook 2025/26 (IWF Masters — 5-летние группы M35-39 … M90+,
 * W35-39 … W90+; Q-Masters считается IMWA, а не «Sinclair × множитель»):
 * https://www.imwa-reg.com/assets/pdfs/2025_26_IMWA_HANDBOOK.pdf
 * Huebner 2020 (PMID 33275639), Huebner 2022 (PMID 35270401): большинство Masters
 * тренируются 3-4 раза/нед по 1-2 ч; пожилые мужчины чаще 3, женщины 4.
 *
 * Это ориентир по частоте, не медицинский допуск; решение — за тренером/врачом.
 */

import type { StrengthSportMastersInfo } from './strength-sport.types';

const SOURCE =
  'IMWA Handbook 2025/26 — https://www.imwa-reg.com/assets/pdfs/2025_26_IMWA_HANDBOOK.pdf; Huebner 2020 PMID 33275639; Huebner 2022 PMID 35270401';

export function mastersInfo(age?: number | null, sex?: 'male' | 'female'): StrengthSportMastersInfo | null {
  if (age == null || !Number.isFinite(Number(age))) return null;
  const a = Math.floor(Number(age));
  if (a < 35) return null;

  const bandStart = a >= 90 ? 90 : 35 + Math.floor((a - 35) / 5) * 5;
  const ageGroup = bandStart >= 90 ? '90+' : `${bandStart}-${bandStart + 4}`;
  // 50+: мужчины чаще 3, женщины 4 (Huebner 2022); 35-49 — 4 как верхняя граница.
  const frequencyCap = a >= 50 ? (sex === 'female' ? 4 : 3) : 4;

  return {
    ageGroup,
    frequencyCap,
    note: 'IWF Masters — 5-летние группы; 3-4 тренировки/нед, больше восстановления после максимумов; Q-Masters считает IMWA, не Sinclair×множитель.',
    source: SOURCE,
  };
}
