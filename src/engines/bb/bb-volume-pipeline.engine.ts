/**
 * bb-volume-pipeline.engine.ts — единый пост-мутационный конвейер объёма BB-Auto.
 *
 * Объединяет повторяющиеся пост-проходы (финальный session-cap трим,
 * переустановку недельной рампы и финальный пересчёт всех производных
 * снимков плана) в один листовой модуль без циклических зависимостей.
 */

import { refreshBBPlanSnapshots, type BBPlanSnapshotOptions } from './bb-plan-snapshot.engine';

export interface BBVolumePipelineOptions {
  /** Потолок рабочих подходов на одну сессию (из `sessionLimitsFor`). */
  maxWorkingSets?: number;
  /** Идентификатор сплит-паттерна (`fullbody_3`, `ppl_6` и т.д.). */
  patternId?: string;
  /** Функция применения недельных потолков рампы (`enforceRampWeeklyCap`). */
  enforceRampFn?: (sessions: any[], caps: Record<string, number>) => void;
  /** Синхронизация формы `sets` ↔ `workSets` (`syncBBPlanSetShape`). */
  syncSetShapeFn?: (plan: any) => void;
  /** Опции пересчёта финальных снимков факта (`refreshBBPlanSnapshots`). */
  snapshotOptions?: BBPlanSnapshotOptions;
}

/**
 * Срезает избыточные рабочие сеты в сессиях FullBody и high-tier курсовых планов
 * (`maxWorkingSets >= 52`) после поздних добавок, сохраняя минимум 2 подхода
 * и защищённые протоколы интенсивности (FST-7 / GVT / Gironda / schemeAssignedSets).
 */
export function enforceSessionWorkingSetCap(
  plan: any,
  maxWorkingSets: number,
  patternId?: string,
): number {
  if (!plan?.weeks || maxWorkingSets <= 0) return 0;
  if (!(/fullbody/i.test(String(patternId || '')) || maxWorkingSets >= 52)) return 0;

  let trimmed = 0;
  for (const w of plan.weeks as any[]) {
    if (w.phase === 'deload' || w.deload) continue;
    for (const s of w.sessions || []) {
      const working = (s.exercises || []).filter((e: any) => !e.warmupActivator);
      let sum = working.reduce((a: number, e: any) => a + (e.sets || 0), 0);
      if (sum <= maxWorkingSets) continue;
      const isProtectedScheme = (e: any) =>
        Number(e.schemeAssignedSets) > 0 || /FST-?7|GVT|Gironda/i.test(String(e.comment || ''));
      const order = [
        ...working.filter((e: any) => (e as any).optional).sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0)),
        ...working
          .filter((e: any) => !(e as any).optional && e.role === 'accessory' && !isProtectedScheme(e))
          .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0)),
        ...working
          .filter((e: any) => !(e as any).optional && e.role === 'primary' && !isProtectedScheme(e))
          .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0)),
      ];
      for (const e of order) {
        if (sum <= maxWorkingSets) break;
        while (sum > maxWorkingSets && (e.sets || 0) > 2) {
          e.sets -= 1;
          if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
          sum -= 1;
          trimmed += 1;
        }
      }
    }
  }
  return trimmed;
}

/**
 * Переустанавливает сохранённые потолки `week.rampCap` после поздних проходов,
 * не трогая недели с назначенной кривой объёма (`taperApplied`, `taper`,
 * `peakWeek`, `contestPhase`, `prepProtocol`).
 */
export function reapplyRampWeeklyCaps(
  weeks: any[] | undefined,
  enforceRampFn: (sessions: any[], caps: Record<string, number>) => void,
): number {
  if (!Array.isArray(weeks)) return 0;
  let applied = 0;
  for (const week of weeks) {
    const caps = (week as any).rampCap as Record<string, number> | undefined;
    if (!caps) continue;
    const wAny = week as any;
    if (
      wAny.taperApplied === true ||
      wAny.taper === true ||
      wAny.peakWeek === true ||
      wAny.contestPhase ||
      (typeof wAny.prepProtocol === 'string' && wAny.prepProtocol)
    ) {
      continue;
    }
    enforceRampFn(week.sessions, caps);
    applied += 1;
  }
  return applied;
}

/**
 * Единая точка финализации объёмов и производных снимков после любых мутаций плана.
 */
export function runPostMutationVolumePipeline(plan: any, opts: BBVolumePipelineOptions): void {
  if (!plan) return;
  if (opts.enforceRampFn) {
    reapplyRampWeeklyCaps(plan.weeks, opts.enforceRampFn);
  }
  if ((opts.maxWorkingSets ?? 0) > 0) {
    enforceSessionWorkingSetCap(plan, opts.maxWorkingSets as number, opts.patternId ?? plan.pattern?.id);
  }
  if (opts.syncSetShapeFn) {
    opts.syncSetShapeFn(plan);
  }
  if (opts.snapshotOptions) {
    refreshBBPlanSnapshots(plan, opts.snapshotOptions);
  }
}
