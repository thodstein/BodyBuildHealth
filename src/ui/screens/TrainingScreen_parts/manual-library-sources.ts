/**
 * manual-library-sources.ts — единый источник библиотеки ручного планировщика
 * (паритет с ББ-авто) и силовых LMS-циклов для всех пикеров.
 *
 * ББ-авто (`BbAutoConstructor.bbLibraryPrograms`) = FULL_PROGRAM_LIBRARY +
 * WOMENS_PROGRAMS + CUSTOM_PROGRAMS + originalPrograms + BB-циклы LMS (без embed-),
 * причём программы направления `strength` в ББ-библиотеку не попадают. Раньше
 * ручной хаб собирал свой список без BB-циклов и без фильтра strength, а в
 * ПЛ-пикеры (галерея, редактор, drawer, шаблоны циклов) попадали ББ-циклы
 * (`cycle-bb-*`) — теперь источник один.
 */
import type { FullProgram } from '../../../engines/complete-program-library.engine';
import { FULL_PROGRAM_LIBRARY } from '../../../engines/complete-program-library.engine';
import { cycleTemplateToFullProgram } from '../../../engines/bb/cycle-to-plan';
import { getCyclesByDirection } from '../../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { rankCycles, type UserGoal } from '../../../engines/lms/lms-selector.engine';
import { WOMENS_PROGRAMS, CUSTOM_PROGRAMS } from './programs-data';

/**
 * Только пауэрлифтинг-циклы LMS (`direction: 'powerlifting'`).
 * `normalizeCycleDirection === 'strength'` слишком широк: туда попадают
 * bench-циклы (cycle-03/05/…), армрестлинг (cycle-04), выносливость и
 * жим-специализации — в ПЛ-пикеры и ПЛ-шаблоны они попадать не должны.
 */
export function getStrengthLmsCycles(): SRCycleTemplate[] {
  return getCyclesByDirection('powerlifting').filter((c) => c.meta.period !== 'endurance');
}

/** BB-циклы LMS, приведённые к FullProgram (как в ББ-авто); embed-циклы не берём. */
export function getBbCycleLibraryPrograms(): FullProgram[] {
  return getCyclesByDirection('bodybuilding')
    .filter((c) => !c.meta.id.startsWith('embed-'))
    .map((c) => cycleTemplateToFullProgram(c))
    .filter((p): p is FullProgram => Boolean(p && p.id));
}

/**
 * Библиотека ручного планировщика = ББ-авто (`bbLibraryPrograms`) + original:
 * без дублей id и без `direction === 'strength'` (силовые программы живут в ПЛ-циклах).
 */
export function buildManualLibraryPrograms(originalPrograms: FullProgram[] = []): FullProgram[] {
  const all: FullProgram[] = [
    ...FULL_PROGRAM_LIBRARY,
    ...WOMENS_PROGRAMS,
    ...CUSTOM_PROGRAMS,
    ...(originalPrograms ?? []),
    ...getBbCycleLibraryPrograms(),
  ];
  const seen = new Set<string>();
  const out: FullProgram[] = [];
  for (const p of all) {
    if (!p || !p.id || seen.has(p.id)) continue;
    if (String((p as { direction?: unknown }).direction ?? '') === 'strength') continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

/** UI-уровень → уровни LMS-циклов (novice/II-KMS/KMS-MS/…). */
export function lmsLevelsForUiLevel(level: string): string[] {
  const l = String(level || '').toLowerCase();
  if (l === 'beginner' || l === 'novice') return ['novice', 'beginner'];
  if (l === 'intermediate' || l === 'ii-kms') return ['intermediate', 'II-KMS'];
  if (l === 'advanced' || l === 'enhanced') {
    return ['KMS-MS', 'MS-MSMK', 'KMS-MSMK', 'II-MS', 'III-KMS', 'advanced', 'enhanced'];
  }
  return level ? [level] : [];
}

/** Map PL manual goal → UserGoal for LMS selector (speed/new). */
export function plGoalToUserGoal(goal: string): UserGoal {
  const g = (goal || '').toLowerCase();
  if (g === 'pl_endurance' || g === 'endurance') return 'endurance';
  if (g === 'pl_speed' || g === 'speed') return 'speed';
  if (g === 'pl_peaking' || g === 'peaking' || g === 'peak') return 'peak';
  if (g === 'pl_strength' || g === 'strength' || g === 'powerlifting') return 'strength';
  return 'strength';
}

/**
 * Подобрать силовой LMS-цикл под UI-уровень, дни и (желательно) недели.
 * Приоритет: точное число дней/нед → совместимый уровень → ближайшие недели;
 * если точных дней нет — сначала циклы того же уровня, затем любой силовой.
 * Работает только по пауэрлифтинг-циклам (`getStrengthLmsCycles`).
 */
export function pickStrengthLmsCycle(
  level: string,
  days: number,
  preferredWeeks?: number,
): SRCycleTemplate | undefined {
  const cycles = getStrengthLmsCycles();
  if (cycles.length === 0) return undefined;
  const sessCount = Math.max(2, Math.min(6, Math.round(days) || 3));
  const levels = new Set(lmsLevelsForUiLevel(level));
  const exactDays = cycles.filter((c) => c.meta.sessionsPerWeek === sessCount);
  const sameLevel = (list: SRCycleTemplate[]) => list.filter((c) => levels.has(String(c.meta.level)));
  let pool = sameLevel(exactDays);
  if (pool.length === 0) pool = exactDays;
  if (pool.length === 0) pool = sameLevel(cycles);
  if (pool.length === 0) pool = cycles;
  if (preferredWeeks && preferredWeeks > 1) {
    const diff = (c: SRCycleTemplate) => Math.abs((c.meta.weeks || 0) - preferredWeeks);
    return [...pool].sort((a, b) => diff(a) - diff(b))[0];
  }
  return pool[0];
}

export interface PickPlCycleParams {
  goal: string;
  level: string;
  days: number;
  weeks?: number;
}

/**
 * Единый селектор ПЛ-цикла для визарда (превью), `autoFillPLDraft` и
 * ПЛ-шаблонов быстрого старта. Один и тот же вход → один и тот же цикл,
 * поэтому превью (`data-wiz-pl-cycle`, недели/дни) совпадает с тем, что
 * создаёт «⚡ Создать и заполнить».
 *
 * Уровень маппится UI → LMS (`lmsLevelsForUiLevel`), `rankCycles` ранжирует
 * по цели/уровню/дням, затем оставляем только `direction === 'powerlifting'`
 * и приоритетно берём точное число дней; fallback — `pickStrengthLmsCycle`.
 */
export function pickPlCycleForAutoFill(params: PickPlCycleParams): SRCycleTemplate | undefined {
  const { goal, level, days, weeks } = params;
  const sessCount = Math.max(2, Math.min(6, Math.round(days) || 3));
  const plCycles = getStrengthLmsCycles();
  const plIds = new Set(plCycles.map((c) => c.meta.id));
  try {
    const lmsLevel = lmsLevelsForUiLevel(level)[0] ?? level;
    const ranked = rankCycles({
      goal: plGoalToUserGoal(goal),
      level: lmsLevel as any,
      daysPerWeek: sessCount,
      direction: 'powerlifting',
      mode: 'natural',
    });
    const plRanked = ranked.filter((r) => plIds.has(r.cycle.meta.id));
    const exactDays = plRanked.filter((r) => r.cycle.meta.sessionsPerWeek === sessCount);
    const pool = exactDays.length ? exactDays : plRanked;
    let top = pool[0]?.cycle;
    // Длина цикла: среди того же уровня (как у лучшего по rankCycles) предпочитаем
    // ближайшую к запрошенной (шаблон/визард обещают N недель); при равенстве
    // сохраняется порядок rankCycles.
    // weeks=1 — дефолт createBlank, а не пожелание пользователя: не переопределяем
    // порядок rankCycles по нему.
    if (top && weeks && weeks > 1 && pool.length > 1) {
      const topLevel = top.meta.level;
      const sameLevel = pool.filter((r) => r.cycle.meta.level === topLevel);
      if (sameLevel.length > 1) {
        let best = sameLevel[0];
        let bestDiff = Math.abs((best.cycle.meta.weeks || 0) - weeks);
        for (let i = 1; i < sameLevel.length; i += 1) {
          const diff = Math.abs((sameLevel[i].cycle.meta.weeks || 0) - weeks);
          if (diff < bestDiff) {
            best = sameLevel[i];
            bestDiff = diff;
          }
        }
        top = best.cycle;
      }
    }
    if (top) return top;
  } catch {
    /* fallback ниже */
  }
  return pickStrengthLmsCycle(level, days, weeks);
}
