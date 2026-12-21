/**
 * arm-input-contract.ts — ARM-R01: нормализация и валидация входа ARM-планировщика.
 *
 * Чистые функции без localStorage/Date.now/random. Возвращает нормализованную копию
 * входа, применённые правила, предупреждения и вычисленные производные (оборудование
 * из профиля зала, весовая категория, запрос авто-сплита и т.д.). Builder использует
 * resolved-значения, сохраняя исходный inputSnapshot для обратной совместимости.
 */
import type { ArmBuilderInput, ArmPlannerMode, ArmPlannerPath } from './arm-types';
import { wafSeniorClassFor } from './arm-norms-table.engine';
import { ARM_INPUT_REGISTRY, armInputRegistryMissing } from './arm-input-registry';

export interface ArmResolvedInput {
  /** Нормализованная копия входа (не мутирует исходный объект). */
  input: ArmBuilderInput;
  mode: ArmPlannerMode;
  path: ArmPlannerPath;
  autoSplitRequested: boolean;
  effectiveEquipment: string[];
  excludedFromConstraints: string[];
  derivedWeightClass?: string;
  appliedRules: string[];
  warnings: string[];
  issues: Array<{ field: string; level: 'error' | 'warning'; message: string }>;
  inputRefs: string[];
}

const GYM_PROFILE_EQUIPMENT: Record<string, string[]> = {
  full_gym: ['barbell', 'dumbbell', 'cable', 'band', 'grip_tool', 'machine', 'bodyweight'],
  home_minimal: ['dumbbell', 'band', 'bodyweight', 'grip_tool'],
  travel: ['band', 'bodyweight'],
};

const AXIAL_PATTERN =
  /squat|deadlift|good_morning|rdl|leg_press|hip_thrust|back_ext|legs_core|anchor|carry|yoke|farmers?/i;

function shallowCloneInput(input: ArmBuilderInput): ArmBuilderInput {
  const src: any = input && typeof input === 'object' ? input : {};
  const out: any = { ...src };
  if (src.workMax && typeof src.workMax === 'object') out.workMax = { ...src.workMax };
  if (src.workMaxByExercise && typeof src.workMaxByExercise === 'object')
    out.workMaxByExercise = { ...src.workMaxByExercise };
  if (Array.isArray(src.equipment)) out.equipment = [...src.equipment];
  if (Array.isArray(src.excludedExercises)) out.excludedExercises = [...src.excludedExercises];
  if (Array.isArray(src.favoriteExercises)) out.favoriteExercises = [...src.favoriteExercises];
  if (Array.isArray(src.injuries)) out.injuries = src.injuries.map((x: any) => ({ ...x }));
  if (Array.isArray(src.peaks)) out.peaks = src.peaks.map((x: any) => ({ ...x }));
  return out as ArmBuilderInput;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function armModeDefaults(mode: ArmPlannerMode = 'standard'): Partial<ArmBuilderInput> {
  if (mode === 'fast') {
    return { level: 'intermediate', goal: 'strength', weeks: 8, daysPerWeek: 3, technique: 'balanced' };
  }
  if (mode === 'pro') return {};
  return { level: 'intermediate', goal: 'strength', weeks: 8, daysPerWeek: 4 };
}

export function armModeFields(mode: ArmPlannerMode): string[] {
  return Object.values(ARM_INPUT_REGISTRY)
    .filter((s) => s.modes.includes(mode))
    .map((s) => s.field);
}

/**
 * Нормализует вход и возвращает resolved-контекст. Никогда не бросает на частичном входе.
 * Для обратной совместимости значения по умолчанию для НОВЫХ полей не меняют поведение
 * существующего builder, если они не заданы пользователем.
 */
export function resolveArmInput(input: ArmBuilderInput): ArmResolvedInput {
  const src: ArmBuilderInput = (input && typeof input === 'object' ? input : {}) as ArmBuilderInput;
  const next = shallowCloneInput(src);
  const appliedRules: string[] = [];
  const warnings: string[] = [];
  const issues: Array<{ field: string; level: 'error' | 'warning'; message: string }> = [];
  const inputRefs: string[] = [];

  // Реестр должен покрывать все известные поля входа (защита от забытого поля).
  const missing = armInputRegistryMissing(Object.keys(next));
  if (missing.length) {
    for (const f of missing) {
      warnings.push(`Поле «${f}» отсутствует в реестре входов — проверьте контракт.`);
    }
  }

  const mode: ArmPlannerMode = next.mode || 'standard';
  const path: ArmPlannerPath = next.path || (next.readyProgramId ? 'ready' : 'data');
  if (next.mode && next.mode !== 'standard') appliedRules.push(`mode:${next.mode}`);
  if (next.path) appliedRules.push(`path:${next.path}`);

  // Базовая валидация диапазонов (мягкая: builder сам клампит, но UI получает ошибки).
  const weeks = Number(next.weeks);
  if (!Number.isFinite(weeks) || weeks < 1 || weeks > 52) {
    issues.push({ field: 'weeks', level: 'error', message: 'Недели должны быть от 1 до 52.' });
  }
  if (next.daysPerWeek != null) {
    const d = Number(next.daysPerWeek);
    if (!Number.isFinite(d) || d < 1 || d > 7) {
      issues.push({ field: 'daysPerWeek', level: 'warning', message: 'Дней в неделю: 1–7 (будет ограничено).' });
      next.daysPerWeek = Number.isFinite(d) ? clamp(Math.round(d), 1, 7) : undefined;
    }
  }
  if (next.planStartWeek && !/^\d{4}-\d{2}-\d{2}$/.test(String(next.planStartWeek))) {
    issues.push({ field: 'planStartWeek', level: 'warning', message: 'Дата старта должна быть YYYY-MM-DD.' });
  }

  // Профиль зала → оборудование (только если equipment не задан явно).
  let effectiveEquipment: string[] = Array.isArray(next.equipment) ? [...next.equipment] : [];
  if (effectiveEquipment.length === 0 && next.gymProfileId && GYM_PROFILE_EQUIPMENT[next.gymProfileId]) {
    effectiveEquipment = [...GYM_PROFILE_EQUIPMENT[next.gymProfileId]];
    appliedRules.push(`gymProfile:${next.gymProfileId}`);
    inputRefs.push('gymProfileId');
  }

  // Ограничения выбора: осевая нагрузка (исключаем осевые упражнения; безопасно и явно).
  const excludedFromConstraints: string[] = [];
  if (next.avoidAxialLoad) {
    appliedRules.push('avoidAxialLoad');
    inputRefs.push('avoidAxialLoad');
  }
  if (next.fewerCompound) {
    appliedRules.push('fewerCompound');
    inputRefs.push('fewerCompound');
  }

  // Весовая категория: если не задана и есть вес — вычисляем WAF-класс (нормативный вывод).
  let derivedWeightClass: string | undefined = next.weightClass;
  if (!derivedWeightClass && Number.isFinite(Number(next.bodyWeightKg)) && Number(next.bodyWeightKg) > 0) {
    try {
      const info = wafSeniorClassFor(Number(next.bodyWeightKg), next.sex === 'female' ? 'female' : 'male');
      derivedWeightClass = String((info as any)?.label ?? (info as any)?.class ?? (info as any)?.kg ?? '');
      if (derivedWeightClass) {
        appliedRules.push('weightClass:auto');
        inputRefs.push('bodyWeightKg');
      }
    } catch {
      /* вне WAF-сетки — оставляем без класса */
    }
  }

  // Новые числовые поля: клампы и правила.
  if (next.volumeGoal && ['mev', 'mav', 'mrv'].includes(next.volumeGoal)) {
    appliedRules.push(`volumeGoal:${next.volumeGoal}`);
    inputRefs.push('volumeGoal');
  } else if (next.volumeGoal) {
    issues.push({ field: 'volumeGoal', level: 'warning', message: 'volumeGoal: ожидается mev|mav|mrv.' });
    delete next.volumeGoal;
  }
  if (next.volumeRamp && ['standard', 'preloaded', 'flat'].includes(next.volumeRamp)) {
    appliedRules.push(`volumeRamp:${next.volumeRamp}`);
    inputRefs.push('volumeRamp');
  }
  if (next.volumeWave) {
    appliedRules.push('volumeWave');
    inputRefs.push('volumeWave');
  }
  if (next.maxSessionMinutes != null) {
    const m = Number(next.maxSessionMinutes);
    if (!Number.isFinite(m) || m <= 0) {
      delete next.maxSessionMinutes;
    } else {
      next.maxSessionMinutes = clamp(Math.round(m), 15, 240);
      appliedRules.push(`maxSessionMinutes:${next.maxSessionMinutes}`);
      inputRefs.push('maxSessionMinutes');
    }
  }
  if (next.loadStrategy) {
    appliedRules.push(`loadStrategy:${next.loadStrategy}`);
    inputRefs.push('loadStrategy');
  }
  if (next.autoDeload) {
    appliedRules.push('autoDeload');
    inputRefs.push('autoDeload');
  }
  if (next.deloadType) {
    appliedRules.push(`deloadType:${next.deloadType}`);
    inputRefs.push('deloadType');
  }
  if (next.trainingYears != null) {
    const ty = Number(next.trainingYears);
    if (Number.isFinite(ty)) {
      next.trainingYears = clamp(ty, 0, 60);
      appliedRules.push(`trainingYears:${next.trainingYears}`);
      inputRefs.push('trainingYears');
    } else {
      delete next.trainingYears;
    }
  }
  if (next.recoveryMultOverride != null) {
    const r = Number(next.recoveryMultOverride);
    if (Number.isFinite(r)) {
      const clamped = clamp(r, 0.6, 1.5);
      if (clamped !== r) warnings.push('recoveryMultOverride ограничен диапазоном 0.6–1.5.');
      next.recoveryMultOverride = clamped;
      appliedRules.push(`recoveryMultOverride:${clamped}`);
      inputRefs.push('recoveryMultOverride');
    } else delete next.recoveryMultOverride;
  }
  if (next.hrvBaselineMs != null && !(Number(next.hrvBaselineMs) > 0)) delete next.hrvBaselineMs;
  if (next.hrvBaselineZ != null) {
    const z = Number(next.hrvBaselineZ);
    if (Number.isFinite(z)) {
      next.hrvBaselineZ = clamp(z, -5, 5);
      appliedRules.push(`hrvBaselineZ:${next.hrvBaselineZ}`);
      inputRefs.push('hrvBaselineZ');
    } else delete next.hrvBaselineZ;
  }
  if (next.soreness010 != null) {
    const s = Number(next.soreness010);
    if (Number.isFinite(s)) {
      next.soreness010 = clamp(s, 0, 10);
      if (next.soreness010 >= 7) {
        appliedRules.push('soreness010:high');
        warnings.push('Высокая болезненность (≥7/10): объём первой недели будет снижен (эвристика/практика).');
      }
      inputRefs.push('soreness010');
    } else delete next.soreness010;
  }
  if (next.vbt && Number.isFinite(Number(next.vbt.velocityLossPct))) {
    next.vbt = { ...next.vbt, velocityLossPct: clamp(Number(next.vbt.velocityLossPct), 0, 100) };
    appliedRules.push('vbt');
    inputRefs.push('vbt');
  }
  if (next.loadIncrementKg != null) {
    const inc = Number(next.loadIncrementKg);
    if (Number.isFinite(inc) && inc > 0) {
      next.loadIncrementKg = clamp(inc, 0.1, 25);
      appliedRules.push(`loadIncrementKg:${next.loadIncrementKg}`);
      inputRefs.push('loadIncrementKg');
    } else delete next.loadIncrementKg;
  }
  if (next.targetWeeks != null) {
    const w = Number(next.targetWeeks);
    if (Number.isFinite(w) && w > 0) {
      next.targetWeeks = clamp(Math.round(w), 1, 52);
      appliedRules.push(`targetWeeks:${next.targetWeeks}`);
      inputRefs.push('targetWeeks');
    } else delete next.targetWeeks;
  }
  if (next.pedStatus) appliedRules.push(`pedStatus:${next.pedStatus}`);
  if (next.pharmaPhase) appliedRules.push(`pharmaPhase:${next.pharmaPhase}`);
  if (next.pedContext) appliedRules.push('pedContext');
  if (next.avoidAxialLoad) next.avoidAxialLoad = true;
  if (next.fewerCompound) next.fewerCompound = true;
  if (next.patternId && next.patternId !== 'auto' && next.patternId !== 'auto_split') inputRefs.push('patternId');
  if (next.daysPerWeek != null) inputRefs.push('daysPerWeek');
  if (next.autoSplit) inputRefs.push('autoSplit');

  const autoSplitRequested =
    next.autoSplit === true || !next.patternId || next.patternId === 'auto' || next.patternId === 'auto_split';

  return {
    input: next,
    mode,
    path,
    autoSplitRequested,
    effectiveEquipment,
    excludedFromConstraints,
    derivedWeightClass,
    appliedRules,
    warnings,
    issues,
    inputRefs: Array.from(new Set(inputRefs)),
  };
}

/** Быстрая проверка: есть ли критические ошибки входа. */
export function armInputHasErrors(resolved: ArmResolvedInput): boolean {
  return resolved.issues.some((i) => i.level === 'error');
}
