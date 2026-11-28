/**
 * strength-sport-ta-ratios.engine.ts — мягкий чекер соотношений лифтов ТА.
 *
 * Зачем: планировщик может выдать вес, который не сходится с антропометрией/силой
 * атлета (например, рывок 70% от толчка). Чекер только ПРЕДУПРЕЖДАЕТ и никогда
 * не меняет ПМ: источники дают широкие коридоры, а не формулу.
 *
 * Источники:
 * - G. Everett, «The Relation of Snatch, Clean & Jerk and Squat Weights», Catalyst Athletics 2013:
 *   https://www.catalystathletics.com/article/1786/The-Relation-of-Snatch-Clean-Jerk-and-Squat-Weights/
 * - Bondarenko 2016 (Catalyst): универсального «магического» отношения фронт/бэк нет.
 * - Zecchin et al. 2023 (JSCR): фронт-присед и жим объясняют ~60% дисперсии классики — PMID 36728004.
 */

import type { StrengthSportLiftRatioWarning, StrengthSportWorkMax } from './strength-sport.types';

export const RATIO_BANDS: Record<string, { label: string; lo: number; hi: number; source: string; hint: string }> = {
  snatch_cj: {
    label: 'Рывок / толчок',
    lo: 0.75,
    hi: 0.9,
    hint: 'типично 0.80–0.85 (80–85% от толчка)',
    source:
      'G. Everett, Catalyst Athletics 2013 — https://www.catalystathletics.com/article/1786/The-Relation-of-Snatch-Clean-Jerk-and-Squat-Weights/ ; Zecchin 2023 PMID 36728004',
  },
  cj_squat: {
    label: 'Толчок / присед',
    lo: 0.7,
    hi: 0.9,
    hint: 'типично 0.74–0.85',
    source: 'G. Everett, Catalyst Athletics 2013; Zecchin 2023 PMID 36728004',
  },
  front_back: {
    label: 'Фронт-присед / присед',
    lo: 0.8,
    hi: 0.95,
    hint: 'типично 0.85–0.93; единого «магического» отношения нет',
    source: 'Bondarenko 2016, Catalyst Athletics; Zecchin 2023 PMID 36728004',
  },
  cj_deadlift: {
    label: 'Толчок / становая',
    lo: 0.6,
    hi: 0.85,
    hint: 'типично 0.70–0.75',
    source: 'G. Everett, Catalyst Athletics 2013; Zecchin 2023 PMID 36728004',
  },
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function makeWarning(
  id: string,
  a: number,
  b: number,
  band: { label: string; lo: number; hi: number; source: string; hint: string },
): StrengthSportLiftRatioWarning | null {
  if (!(a > 0) || !(b > 0)) return null;
  const value = Math.round((a / b) * 1000) / 1000;
  if (value >= band.lo && value <= band.hi) return null;
  const dir = value < band.lo ? 'ниже' : 'выше';
  const loPct = Math.round(band.lo * 100);
  const hiPct = Math.round(band.hi * 100);
  const text =
    `${band.label}: ${(value * 100).toFixed(1)}% (${value.toFixed(3)}) — ${dir} коридора ` +
    `${loPct}–${hiPct}% (${band.hint}). Мягкая проверка, ПМ не автокорректируется (${band.source}).`;
  return { id, label: band.label, value, band: [band.lo, band.hi], text, source: band.source };
}

/**
 * Проверить соотношения. Возвращает только выходы за коридор; пустой массив —
 * либо данные в норме, либо меньше двух ПМ (проверять нечего).
 */
export function checkLiftRatios(wm: StrengthSportWorkMax): StrengthSportLiftRatioWarning[] {
  if (!wm) return [];
  const snatch = num(wm.snatch);
  const cj = num(wm.cleanJerk);
  const back = num(wm.backSquat);
  const front = num(wm.frontSquat);
  const dead = num(wm.deadlift);
  const values = [snatch, cj, back, front, dead].filter((v) => v > 0);
  if (values.length < 2) return [];

  const out: StrengthSportLiftRatioWarning[] = [];
  const pairs: Array<[string, number, number]> = [
    ['snatch_cj', snatch, cj],
    ['cj_squat', cj, back],
    ['front_back', front, back],
    ['cj_deadlift', cj, dead],
  ];
  for (const [id, a, b] of pairs) {
    const band = RATIO_BANDS[id];
    if (!band) continue;
    const w = makeWarning(id, a, b, band);
    if (w) out.push(w);
  }
  return out;
}
