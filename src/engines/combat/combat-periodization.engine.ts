/**
 * combat-periodization.engine.ts — периодизация для единоборств.
 * ATR (Issurin) 5/3/2, Linear 12, Conjugate — short notice.
 * Изолировано.
 * Источники: Issurin ATR 10нед, Vitruve Off/Pre/Camp, Performance MMA 4 фазы.
 */
import type { CombatPhase } from './combat.types';
import { fightWeekIndex, validateTaperConfig } from './combat-taper.engine';
export type { CombatPhase };
export type CombatPeriodizationModel = 'atr_10' | 'linear_12' | 'conjugate' | 'camp_8' | 'linear';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

// ── G11: в сезоне + переход после боя ────────────────────────────────────────
// Доли объёма — параметры движка (не физиологический порог): в сезоне зал
// поддержанческий, после боя идёт разгрузочная переходная неделя.
/** Доля недельного бюджета сетов для недели «в сезоне». */
export const IN_SEASON_SET_SHARE = 0.4;
/** Доля тапер-пика для переходной недели после боя. */
export const POST_FIGHT_SET_SHARE = 0.4;

/** G11: 1–2 зальные сессии в сезоне; всё остальное — 2 (дефолт поддержания). */
export function clampInSeasonSessions(v: number | null | undefined): 1 | 2 {
  return v === 1 ? 1 : 2;
}

/**
 * G11: индекс переходной недели после боя = fight week + 1. `null`, если боя нет,
 * даты невалидны (validateTaperConfig) или бой заканчивает план — неделю после
 * боя не выдумываем.
 */
export function postFightWeekIndex(
  fightDate: string | null | undefined,
  startDate: string | null | undefined,
  totalWeeks: number,
): number | null {
  if (!fightDate) return null;
  if (validateTaperConfig(fightDate, startDate).length > 0) return null;
  const fw = fightWeekIndex(fightDate, startDate, totalWeeks);
  if (!(fw < totalWeeks)) return null;
  return fw + 1;
}

// ATR: для totalWeeks >=8 — 50%/30%/20% (5/3/2 на 10нед)
// для <8 — линейная 40%/40%/20% с делодом 3/1
// Использует метод наибольшего остатка для точного распределения целых недель
function largestRemainder(total: number, ratios: number[]): number[] {
  const exact = ratios.map((r) => total * r);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = total - floors.reduce((a, b) => a + b, 0);
  const fractions = exact.map((v, i) => ({ i, frac: v - floors[i] })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < fractions.length && remainder > 0; k++) {
    floors[fractions[k].i] += 1;
    remainder--;
  }
  // гарантия минимум 1 для real (последний)
  if (floors[floors.length - 1] < 1) {
    // забрать у максимального
    const maxIdx = floors.indexOf(Math.max(...floors.slice(0, -1)));
    if (maxIdx >= 0 && floors[maxIdx] > 1) {
      floors[maxIdx] -= 1;
      floors[floors.length - 1] = 1;
    }
  }
  return floors;
}
function atrBounds(totalWeeks: number): { accum: number; trans: number; real: number } {
  if (totalWeeks >= 9) {
    const [accum, trans, real] = largestRemainder(totalWeeks, [0.5, 0.3, 0.2]);
    return { accum, trans, real: Math.max(1, real) };
  }
  if (totalWeeks >= 6) {
    // короткие <8нед — линейная логика, не чистый ATR (Issurin <8нед → linear)
    if (totalWeeks < 8) {
      const accum = Math.round(totalWeeks * 0.5);
      const real = 1;
      const trans = Math.max(0, totalWeeks - accum - real);
      return { accum, trans, real };
    }
    const [accum, trans, real] = largestRemainder(totalWeeks, [0.4, 0.4, 0.2]);
    return { accum, trans, real: Math.max(1, real) };
  }
  const accum = Math.round(totalWeeks * 0.5);
  return { accum, trans: 0, real: Math.max(1, totalWeeks - accum) };
}

export function isDeloadWeekATR(
  week: number,
  totalWeeks: number,
  model: CombatPeriodizationModel,
  goal: string,
): boolean {
  // делод не ставится в тапер-недели — иначе 3 недели подряд низкий объём (deload 0.60 × taper 0.45 = 0.27)
  if (isTaperWeek(week, totalWeeks, model, goal)) return false;
  // короткие циклы <8нед — Issurin: linear, не ATR — делод реже
  if (totalWeeks < 8 && model === 'atr_10') {
    return week % 4 === 0 && week !== totalWeeks;
  }
  // camp/conjugate — делод чаще: каждые 3 недели (2/1)
  if (goal === 'camp' || model === 'conjugate' || model === 'camp_8') {
    return week % 3 === 0 && week !== totalWeeks; // последняя — taper, не deload
  }
  // ATR/linear — 3/1 внутри Accum/Trans
  return week % 4 === 0 && week !== totalWeeks;
}

export function isTaperWeek(week: number, totalWeeks: number, model: CombatPeriodizationModel, goal: string): boolean {
  if (model === 'atr_10' || goal === 'camp') {
    const { real } = atrBounds(totalWeeks);
    return week > totalWeeks - real;
  }
  // linear: последние 2 недели — taper
  if (totalWeeks <= 3) return false;
  if (week === totalWeeks) return true;
  if (week === totalWeeks - 1 && totalWeeks >= 8) return true;
  return false;
}

export function phaseForCombatWeekATR(
  week: number,
  totalWeeks: number,
  goal: string,
  model: CombatPeriodizationModel = 'linear',
): CombatPhase {
  const w = clamp(Math.round(week), 1, totalWeeks);
  // weight_cut — особый: taper всегда последние 2 нед
  if (goal === 'weight_cut') {
    if (w === totalWeeks) return 'deload';
    // P1-2: тапер только при ≥3 неделях — на 2-недельном плане не было рабочих фаз
    if (totalWeeks >= 3 && w >= totalWeeks - 1) return 'taper';
    if (w <= Math.round(totalWeeks * 0.4)) return 'gpp';
    return 'power';
  }
  if (model === 'conjugate') {
    if (isDeloadWeekATR(w, totalWeeks, model, goal)) return 'deload';
    if (isTaperWeek(w, totalWeeks, model, goal)) return 'taper';
    return 'conjugate';
  }
  if (model === 'atr_10') {
    if (isDeloadWeekATR(w, totalWeeks, model, goal)) return 'deload';
    if (isTaperWeek(w, totalWeeks, model, goal)) return 'realization';
    const { accum } = atrBounds(totalWeeks);
    if (w <= accum) return 'accumulation';
    if (w <= accum + atrBounds(totalWeeks).trans) return 'transmutation';
    return 'realization';
  }
  // linear / linear_12 / camp_8 — совместимость со старой логикой, но с делодом 3/1
  if (isDeloadWeekATR(w, totalWeeks, model, goal)) return 'deload';
  if (isTaperWeek(w, totalWeeks, model, goal)) return 'taper';
  if (goal === 'camp' && totalWeeks >= 6) {
    if (w <= Math.round(totalWeeks * 0.5)) return 'gpp';
    if (w <= totalWeeks - 2) return 'power';
    return 'taper';
  }
  if (totalWeeks <= 3) return 'gpp';
  if (w <= Math.round(totalWeeks * 0.4)) return 'gpp';
  if (w <= Math.round(totalWeeks * 0.8)) return 'power';
  return 'taper';
}

// Conjugate внутри-недельная ротация (для builder)
// max effort / dynamic effort / repetition
export type ConjugateMethod = 'max_effort' | 'dynamic_effort' | 'repetition_method';
export function conjugateMethodForSession(tag: string, week: number): ConjugateMethod {
  const isUpper = tag.includes('upper');
  const isLower = tag.includes('lower');
  const mod = week % 3;
  if (isUpper) {
    if (mod === 1) return 'max_effort';
    if (mod === 2) return 'dynamic_effort';
    return 'repetition_method';
  }
  if (isLower) {
    if (mod === 1) return 'dynamic_effort';
    if (mod === 2) return 'max_effort';
    return 'repetition_method';
  }
  // full
  if (mod === 1) return 'max_effort';
  if (mod === 2) return 'repetition_method';
  return 'dynamic_effort';
}

export function rirForCombatPhase(phase: CombatPhase, character: 'тяж' | 'памп' | 'лёг', goal: string): number {
  if (goal === 'weight_cut') return 4;
  if (goal === 'maintenance') return 3;
  if (phase === 'deload' || phase === 'taper' || phase === 'realization') return 4;
  if (phase === 'accumulation' || phase === 'gpp') return character === 'тяж' ? 2 : 3;
  if (phase === 'transmutation' || phase === 'power') return character === 'тяж' ? 1 : 2;
  if (phase === 'conjugate') return character === 'тяж' ? 2 : 3;
  return 2;
}

export function repsForCombatPhase(
  phase: CombatPhase,
  character: 'тяж' | 'памп' | 'лёг',
  goal: string,
): [number, number] {
  if (phase === 'conjugate') {
    if (character === 'тяж') return [1, 3]; // max effort
    return [8, 12];
  }
  // Э2.3: у делода собственный профиль (было: фолбэк [5,8] для всех характеров)
  if (phase === 'deload') return character === 'тяж' ? [5, 8] : [10, 15];
  if (goal === 'weight_cut') return character === 'тяж' ? [5, 8] : [10, 15];
  if (phase === 'accumulation' || phase === 'gpp') return character === 'тяж' ? [6, 10] : [12, 20];
  if (phase === 'transmutation' || phase === 'power') return character === 'тяж' ? [3, 6] : [8, 12];
  if (phase === 'realization' || phase === 'taper') return character === 'тяж' ? [3, 5] : [8, 12];
  return [5, 8];
}
