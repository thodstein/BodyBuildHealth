/**
 * strength-sport-ta-annual-bridge.engine.ts — ГОДОВОЙ СИНК ТА (E16 PRO-v2)
 *
 * Annual-training знает kind PL/BB/ARM/MANUAL (чужой модуль — не трогаем),
 * поэтому мост — односторонний overlay: недели ТА спец-блока → фокусы фаз
 * в отдельном ключе `he_ta_annual_sync_v1` (дневник/годовой вид могут читать).
 * Полноценный kind 'TA' в annual-training — задача владельца модуля.
 * Чистый движок + storage-хелперы (try/catch).
 */

import type { TASpecBlock } from './strength-sport-ta-spec-block.engine';
import type { WLWeakPoint } from './strength-sport-weakpoint';

export const TA_ANNUAL_SYNC_KEY = 'he_ta_annual_sync_v1';

export interface TAAnnualWeek {
  week: number; // 1-индекс года
  focus: WLWeakPoint[];
  note: string;
}

export interface TAAnnualSync {
  updatedAt: string;
  startWeek: number;
  weeks: TAAnnualWeek[];
}

/**
 * Раскладка спец-блока по неделям года.
 *
 * ВАЖНО: opts.totalYearWeeks — это КОЛИЧЕСТВО недель оверлея (не абсолютный номер
 * последней недели года). Недели: startWeek..startWeek+count-1, клип по 52-й.
 * Внутри спец-блока — фокус фаз, хвост оверлея — поддержание (пустой фокус).
 * Некорректный старт (< 1 / нечисло) или count <= 0 / нечисло → [].
 */
export function buildTAAnnualOverlay(
  spec: TASpecBlock | null | undefined,
  opts: { startWeek?: number; totalYearWeeks?: number } = {},
): TAAnnualWeek[] | null {
  if (!spec || !Array.isArray(spec.weeks) || spec.weeks.length === 0) return null;
  const start = opts.startWeek === undefined ? 1 : opts.startWeek;
  if (!Number.isInteger(start) || start < 1) return [];
  // totalYearWeeks трактуется как count: хаб передаёт end - start + 1 (см. WLDiagnosticsHub).
  const rawCount = opts.totalYearWeeks === undefined ? spec.totalWeeks : opts.totalYearWeeks;
  if (!Number.isFinite(rawCount)) return [];
  const count = Math.min(52, Math.floor(rawCount));
  if (count <= 0) return [];
  const endWeek = Math.min(52, start + count - 1);
  const out: TAAnnualWeek[] = [];
  for (let w = start; w <= endWeek; w++) {
    const si = w - start;
    const specWeek = spec.weeks[si];
    if (specWeek) {
      out.push({ week: w, focus: [...spec.weakPoints], note: `ТА спец: ${specWeek.note}` });
    } else {
      out.push({ week: w, focus: [], note: 'ТА: поддержание фаз' });
    }
  }
  return out;
}

export function saveTAAnnualOverlay(weeks: TAAnnualWeek[], startWeek = 1): boolean {
  try {
    if (!Array.isArray(weeks) || weeks.length === 0) return false;
    const payload: TAAnnualSync = { updatedAt: new Date().toISOString(), startWeek, weeks };
    localStorage.setItem(TA_ANNUAL_SYNC_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadTAAnnualOverlay(): TAAnnualSync | null {
  try {
    const raw = localStorage.getItem(TA_ANNUAL_SYNC_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (!j || !Array.isArray(j.weeks)) return null;
    return j as TAAnnualSync;
  } catch {
    return null;
  }
}
