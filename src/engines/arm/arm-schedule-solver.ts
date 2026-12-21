/**
 * arm-schedule-solver.ts — ARM-R02: авто-подбор сплита и бюджет времени сессии.
 *
 * Использует существующий rankArmSplits/ARM_SPLIT_PATTERNS (без дублирования логики).
 * Вызывается builder-ом только при autoSplit/пустом patternId — обычное поведение
 * с явным patternId не меняется (обратная совместимость).
 */
import { ARM_SPLIT_PATTERNS, getArmPattern, type SplitPattern } from './arm-split-patterns';
import { rankArmSplits, selectBestArmSplit, type ArmSelectorInput } from './arm-selector.engine';
import type { ArmBuilderInput } from './arm-types';

export interface ArmScheduleDecision {
  pattern: SplitPattern;
  auto: boolean;
  reason: string;
  warnings: string[];
}

export function isAutoPatternRequest(input: Pick<ArmBuilderInput, 'patternId' | 'autoSplit'>): boolean {
  return input.autoSplit === true || !input.patternId || input.patternId === 'auto' || input.patternId === 'auto_split';
}

export function resolveArmSchedule(input: ArmBuilderInput): ArmScheduleDecision {
  const explicit = input.patternId && !isAutoPatternRequest(input) ? getArmPattern(input.patternId) : undefined;
  if (explicit) {
    return { pattern: explicit, auto: false, reason: 'explicit', warnings: [] };
  }
  const desiredDays = Number(input.daysPerWeek);
  const selector: ArmSelectorInput = {
    level: input.level || 'intermediate',
    goal: input.goal || 'strength',
    technique: input.technique || 'balanced',
    discipline: input.discipline || 'armwrestling',
    daysPerWeek: Number.isFinite(desiredDays) && desiredDays > 0 ? desiredDays : undefined,
    gripFocus: input.gripFocus,
    weakPoints: input.weakPoints,
    equipment: input.equipment,
    injuries: input.injuries,
    mobilityRestrictions: input.mobilityRestrictions,
    specialization: input.specialization,
    shoulderRisk: input.shoulderPriority,
  };
  let pattern: SplitPattern | undefined;
  let warnings: string[] = [];
  try {
    const ranked = rankArmSplits(selector);
    pattern = ranked[0]?.pattern;
    warnings = (ranked[0]?.warnings || []).slice(0, 3);
  } catch {
    pattern = undefined;
  }
  if (!pattern) {
    try {
      pattern = selectBestArmSplit(selector);
    } catch {
      pattern = ARM_SPLIT_PATTERNS[0];
    }
  }
  const reason =
    `авто-сплит по daysPerWeek=${Number.isFinite(desiredDays) && desiredDays > 0 ? desiredDays : '—'}, ` +
    `level=${selector.level}, goal=${selector.goal}, technique=${selector.technique}, discipline=${selector.discipline}`;
  return { pattern: pattern || ARM_SPLIT_PATTERNS[0], auto: true, reason, warnings };
}

/**
 * Бюджет упражнений/сетов под лимит времени. Оценка: ~10–12 минут на упражнение
 * с учётом разминки/отдыха; число упражнений на сессию = clamp(floor(minutes/12), 3, 10).
 * Это эвристика (используется только при явном maxSessionMinutes).
 */
export function armSessionBudget(minutes?: number): { active: boolean; maxExercises: number; maxSets: number } {
  const m = Number(minutes);
  if (!Number.isFinite(m) || m <= 0) return { active: false, maxExercises: 0, maxSets: 0 };
  const maxExercises = Math.max(3, Math.min(10, Math.floor(m / 12)));
  const maxSets = Math.max(8, Math.min(36, Math.floor(m / 2.5)));
  return { active: true, maxExercises, maxSets };
}

/**
 * Подрезка плана под лимит времени сессии (идемпотентно): убирает лишние
 * упражнения (с конца, кроме основного/столового) и лишние сеты сверх бюджета.
 * Вызывается builder-ом и финализатором при явном maxSessionMinutes.
 */
export function trimArmPlanToSessionBudget(plan: any, minutes?: number): any {
  const budget = armSessionBudget(minutes);
  if (!budget.active || !plan || !Array.isArray(plan.weeks)) return plan;
  let trimmedEx = 0;
  let trimmedSets = 0;
  for (const wk of plan.weeks) {
    if (!wk || !Array.isArray(wk.sessions)) continue;
    for (const sess of wk.sessions) {
      if (!sess || !Array.isArray(sess.exercises)) continue;
      // 1) число упражнений
      while (sess.exercises.length > budget.maxExercises) {
        let idx = -1;
        for (let i = sess.exercises.length - 1; i >= 0; i--) {
          const ex = sess.exercises[i];
          if (ex.role !== 'primary' && !ex.isTable) {
            idx = i;
            break;
          }
        }
        if (idx < 0) idx = sess.exercises.length - 1;
        if (idx < 0) break;
        sess.exercises.splice(idx, 1);
        trimmedEx++;
      }
      // 2) общий бюджет сетов сессии
      let total = sess.exercises.reduce((s: number, ex: any) => s + (Number(ex.sets) || 0), 0);
      let guard = 0;
      while (total > budget.maxSets && guard++ < 100) {
        // режем у самого большого упражнения с sets > 1 (приоритет — аксессуары)
        let target: any = null;
        for (const ex of sess.exercises) {
          if ((Number(ex.sets) || 0) <= 1) continue;
          if (
            !target ||
            (ex.role !== 'primary' && target.role === 'primary') ||
            (Number(ex.sets) || 0) > (Number(target.sets) || 0)
          ) {
            target = ex;
          }
        }
        if (!target) break;
        target.sets = Math.max(1, Number(target.sets) - 1);
        if (Array.isArray(target.workSets)) target.workSets = target.workSets.slice(0, target.sets);
        total--;
        trimmedSets++;
      }
    }
  }
  if (trimmedEx || trimmedSets) {
    plan.rationale = [
      ...(Array.isArray(plan.rationale) ? plan.rationale : []),
      `Лимит времени сессии (${minutes} мин): убрано упражнений — ${trimmedEx}, сетов — ${trimmedSets} (эвристика бюджета).`,
    ];
    plan.generationMeta = {
      ...(plan.generationMeta || {}),
      version: 2,
      appliedRules: [...((plan.generationMeta && plan.generationMeta.appliedRules) || []), 'maxSessionMinutes'],
    };
  }
  return plan;
}
