/**
 * auto-fill-draft.ts — P0-4: Extracted autoFillDraft into per-direction functions.
 *
 * Each direction (BB/PL/Hybrid) has its own function that can be tested in isolation.
 * The dispatcher reads the direction from the program and calls the appropriate handler.
 */
import type { UserProgram, UserWeek, ProgramProgression } from '../../../engines/user-program/user-program.types';
import { newId } from '../../../engines/user-program/user-program.types';
import { autodraftBBPlan, applyPhaseModulation } from '../../../engines/manual-constructor';
import { autodraftBBPlanAsync } from '../../../engines/bb/bb-build-async';
import { createFromBuild } from '../../../engines/user-program/program-store';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { localIsoDate } from '../../../core/local-date';
import type { TrainingProfile } from './training-profile';
import { getStrengthLmsCycles, pickPlCycleForAutoFill, pickStrengthLmsCycle } from './manual-library-sources';
import {
  fitHybridBbWeeksToDays,
  hybridBbDays,
  hybridDaySplit,
  isValidIntensityTechnique,
  resolveHybridBbSplitPattern,
  trainingDayForIndex,
} from './manual-plan-params';

export { getStrengthLmsCycles, pickPlCycleForAutoFill, pickStrengthLmsCycle };

export interface AutoFillCtx {
  program: UserProgram;
  prof: TrainingProfile;
  days: number;
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  labMrvMultiplier: number;
  update: (patch: Partial<UserProgram>) => void;
  showToast: (m: string) => void;
}

export interface BBUserProgramOptions {
  title: string;
  goal: string;
  level: string;
  days: number;
  weeks: number;
  prof: TrainingProfile;
  trainingFocus?: import('../../../engines/bb/bb-goal-types').BBTrainingFocus;
  /** Сплит-паттерн ББ-движка (id из SPLIT_PATTERNS); пусто — авто-подбор. */
  splitPattern?: string;
  /** Стратегия прогрессии нагрузки (double_progression|linear|wave|rpe_based). */
  loadStrategy?: string;
  /** Целевой объём мезоцикла (mev/mav/mrv). */
  volumeGoal?: 'mev' | 'mav' | 'mrv';
  /** Техника интенсивности (id из INTENSITY_TECHNIQUES); пусто — авто-подбор. */
  intensityTechnique?: string;
  /** Классы препаратов (паритет с ББ-авто: пептиды ≠ курс). */
  peds?: string[];
  pedDoses?: Record<string, number>;
  courseIntensity?: string;
  planStartWeek?: string;
  focusGroup?: string;
  specialization?: boolean;
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  labMrvMultiplier?: number;
}

/** Валидная техника интенсивности (id из INTENSITY_TECHNIQUES) или undefined. */
function normalizeIntensityTechnique(value: unknown): string | undefined {
  const v = typeof value === 'string' ? value.trim() : '';
  return isValidIntensityTechnique(v) ? v : undefined;
}

/** Валидная focusGroup-специализация ББ (непустая строка, обрезанная) или undefined. */
function normalizeFocusGroup(value: unknown): string | undefined {
  const v = typeof value === 'string' ? value.trim() : '';
  return v || undefined;
}

/**
 * specialization-флаг из meta/options. В ProgramMeta исторически встречался
 * string[]-вариант (список целевых мышц), поэтому читаем только boolean.
 */
function normalizeSpecializationFlag(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

/** Вход авто-черновика (общий для синхронной и воркерной сборки). */
function bbDraftOptions(options: BBUserProgramOptions) {
  const {
    goal,
    level,
    days,
    weeks,
    prof,
    trainingFocus,
    splitPattern,
    loadStrategy,
    volumeGoal,
    intensityTechnique,
    peds,
    pedDoses,
    courseIntensity,
    planStartWeek,
    focusGroup,
    specialization,
    bodyFat,
    leanMass,
    hrvMs,
    sleepHours,
    stressLevel,
    labMrvMultiplier,
  } = options;
  const profPeds = Array.isArray(prof.bbPeds) && prof.bbPeds.length > 0 ? prof.bbPeds : undefined;
  const profPedDoses = prof.pedDoses && Object.keys(prof.pedDoses).length > 0 ? prof.pedDoses : undefined;
  return {
    level,
    goal,
    daysPerWeek: days,
    weeks,
    equipment: prof.equipment ?? [],
    weakPoints: prof.weakPoints ?? [],
    avoidAxialLoad: prof.avoidAxialLoad ?? false,
    favoriteExercises: prof.favoriteExercises ?? [],
    excludedExercises: prof.excludedExercises ?? [],
    workMax: prof.workMax ?? {},
    onCourse: prof.onCourse ?? false,
    courseIntensity: courseIntensity ?? prof.courseIntensity ?? 'moderate',
    injuries: prof.injuries ?? [],
    trainingFocus,
    splitPattern,
    loadStrategy,
    volumeGoal,
    intensityTechnique: normalizeIntensityTechnique(intensityTechnique),
    peds: peds ?? profPeds,
    pedDoses: pedDoses ?? profPedDoses,
    planStartWeek,
    focusGroup,
    specialization,
    bodyFat,
    leanMass,
    hrvMs,
    sleepHours,
    stressLevel,
    labMrvMultiplier,
  } as any;
}

/**
 * Страховка ручного планировщика: сгенерированная неделя не должна превышать
 * дневной кап validateProgram (10 упражнений) — иначе план нельзя сохранить
 * (DAY_CAP_EXCEEDED). Сначала отбрасываем optional-упражнения, затем хвост.
 */
function capWeekSessionsToDayLimit(weeks: UserWeek[], max = 10): UserWeek[] {
  let changed = false;
  const out = weeks.map((week) => {
    let weekChanged = false;
    const sessions = (week.sessions ?? []).map((session) => {
      const blocks = Array.isArray(session.blocks) ? session.blocks : [];
      if (blocks.length <= max) return session;
      const keep = new Set<unknown>();
      let count = 0;
      for (const b of blocks) {
        if ((b as unknown as { optional?: boolean }).optional) continue;
        if (count < max) {
          keep.add(b);
          count++;
        }
      }
      for (const b of blocks) {
        if (!(b as unknown as { optional?: boolean }).optional) continue;
        if (count < max) {
          keep.add(b);
          count++;
        }
      }
      weekChanged = true;
      return { ...session, blocks: blocks.filter((b) => keep.has(b)) };
    });
    if (!weekChanged) return week;
    changed = true;
    return { ...week, sessions };
  });
  return changed ? out : weeks;
}

/** Пост-обработка готового BB-плана → UserProgram (одинакова для sync и worker). */
function finishBBUserProgram(bbPlan: any, options: BBUserProgramOptions): UserProgram {
  const {
    title,
    goal,
    level,
    days,
    weeks,
    prof,
    trainingFocus,
    splitPattern,
    loadStrategy,
    volumeGoal,
    intensityTechnique,
    focusGroup,
    specialization,
  } = options;
  const userProgram = createFromBuild(bbPlan, {
    title,
    goal,
    level,
    weakPoints: prof.weakPoints ?? [],
    equipment: prof.equipment ?? [],
  });
  userProgram.meta.title = title;
  // Цель программы не теряем: createFromBuild канонизирует goal по-своему,
  // а cut/strength_mass должны остаться теми, что выбрал пользователь.
  if (goal) userProgram.meta.goal = goal;
  userProgram.meta.weeks = weeks;
  userProgram.meta.daysPerWeek = days;
  if (trainingFocus) userProgram.meta.trainingFocus = trainingFocus;
  if (splitPattern) userProgram.meta.splitPattern = splitPattern;
  if (loadStrategy) userProgram.meta.loadStrategy = loadStrategy;
  if (volumeGoal) userProgram.meta.volumeGoal = volumeGoal;
  const validIntensity = normalizeIntensityTechnique(intensityTechnique);
  if (validIntensity) userProgram.meta.intensityTechnique = validIntensity;
  // Специализация ББ (focusGroup-шаблоны) переживает сборку и повторный auto-fill.
  const validFocusGroup = normalizeFocusGroup(focusGroup);
  if (validFocusGroup) userProgram.meta.focusGroup = validFocusGroup;
  if (normalizeSpecializationFlag(specialization) === true) {
    userProgram.meta.specializationMode = true;
  }
  if (userProgram.bb && userProgram.bb.weeks.length >= 4) {
    userProgram.bb.weeks = applyPhaseModulation(userProgram.bb.weeks, {
      goal,
      level,
      weeksTotal: weeks,
      ...(trainingFocus ? { trainingFocus } : {}),
    });
  }
  if (userProgram.bb) {
    userProgram.bb.weeks = capWeekSessionsToDayLimit(userProgram.bb.weeks);
  }
  return userProgram;
}

/** Shared BB builder for quick templates and profile-based editor filling. */
export function buildBBUserProgramFromProfile(options: BBUserProgramOptions): UserProgram {
  return finishBBUserProgram(autodraftBBPlan(bbDraftOptions(options)), options);
}

/**
 * То же, но сборка плана (~240 мс) считается в воркере — для КНОПОК, где
 * заморозка интерфейса заметна. Ошибки пробрасываются как раньше.
 */
export async function buildBBUserProgramFromProfileAsync(options: BBUserProgramOptions): Promise<UserProgram> {
  return finishBBUserProgram(await autodraftBBPlanAsync(bbDraftOptions(options)), options);
}

const VALID_LOAD_STRATEGIES = new Set(['double_progression', 'linear', 'wave', 'rpe_based']);

/** Legacy-значения стратегий профиля/старых программ → валидные для ProgramProgression. */
const LEGACY_LOAD_STRATEGY_ALIASES: Record<string, string> = {
  top_set_backoff: 'double_progression',
  dynamic_double: 'double_progression',
  rep_goal: 'double_progression',
  step_loading: 'linear',
};

function normalizeLoadStrategy(value: unknown): string | undefined {
  const strategy = typeof value === 'string' ? value.trim() : '';
  if (VALID_LOAD_STRATEGIES.has(strategy)) return strategy;
  return LEGACY_LOAD_STRATEGY_ALIASES[strategy];
}

/** Стратегия прогрессии: выбранная в meta → профиль (legacy нормализуется) → double_progression. */
function resolveLoadStrategy(metaValue: unknown, profValue: unknown): string {
  return normalizeLoadStrategy(metaValue) ?? normalizeLoadStrategy(profValue) ?? 'double_progression';
}

/** Вход авто-черновика ББ из контекста редактора (общий для sync и worker). */
function bbDraftOptionsFromCtx(ctx: AutoFillCtx): BBUserProgramOptions {
  const { program, prof, days, bodyFat, leanMass, hrvMs, sleepHours, stressLevel, labMrvMultiplier } = ctx;
  const meta = program.meta;
  const injuries = Array.isArray(prof.injuries) ? prof.injuries : [];
  const peds = Array.isArray(prof.bbPeds) && prof.bbPeds.length > 0 ? prof.bbPeds : undefined;
  const pedDoses = prof.pedDoses && Object.keys(prof.pedDoses).length > 0 ? prof.pedDoses : undefined;
  return {
    title: '[Черновик] ' + (meta.title || 'Моя программа'),
    // Legacy 'bodybuilding' движок читает как hypertrophy — для авто-заполнения это cut.
    goal: meta.goal === 'bodybuilding' ? 'cut' : meta.goal,
    level: meta.level,
    days,
    weeks: Math.max(1, meta.weeks || 4),
    prof,
    trainingFocus: meta.trainingFocus,
    splitPattern: meta.splitPattern || undefined,
    loadStrategy: resolveLoadStrategy(meta.loadStrategy, prof.loadStrategy),
    volumeGoal: meta.volumeGoal,
    intensityTechnique: normalizeIntensityTechnique(meta.intensityTechnique),
    focusGroup: normalizeFocusGroup(meta.focusGroup),
    specialization: normalizeSpecializationFlag(meta.specializationMode),
    peds,
    pedDoses,
    courseIntensity: prof.courseIntensity,
    planStartWeek: injuries.length > 0 ? localIsoDate() : undefined,
    bodyFat,
    leanMass,
    hrvMs,
    sleepHours,
    stressLevel,
    labMrvMultiplier,
  };
}

/** Записать готовый ББ-черновик в программу (общая часть sync/async). */
function applyBBDraft(ctx: AutoFillCtx, userProg: UserProgram): boolean {
  const { prof, program, update } = ctx;
  if (program.meta.goal) userProg.meta.goal = program.meta.goal;
  // Специализация, уже записанная в программе, не теряется при повторной сборке.
  const existingFocusGroup = normalizeFocusGroup(program.meta.focusGroup);
  if (existingFocusGroup) userProg.meta.focusGroup = existingFocusGroup;
  const existingSpecialization = normalizeSpecializationFlag(program.meta.specializationMode);
  if (existingSpecialization !== undefined) {
    userProg.meta.specializationMode = existingSpecialization;
  }
  if (userProg.bb) {
    userProg.bb.constraints = {
      equipment: (prof.equipment ?? []) as string[],
      avoidAxialLoad: prof.avoidAxialLoad ?? false,
      injuries: (prof.injuries ?? []).map((inj) => ({
        muscle: inj.muscle,
        grade: inj.exclude ? 'excluded' : 'graded',
      })),
      favoriteExercises: (prof.favoriteExercises ?? []) as string[],
      excludedExercises: (prof.excludedExercises ?? []) as string[],
    };
    userProg.bb.progression = {
      loadStrategy: resolveLoadStrategy(
        program.meta.loadStrategy,
        prof.loadStrategy,
      ) as ProgramProgression['loadStrategy'],
      deloadProtocol: 'pump',
      intensityTechniques: ['none'],
    };
  }
  update({ meta: userProg.meta, bb: userProg.bb });
  return true;
}

/** Заготовка, если авто-сборка упала (общая часть sync/async). */
function applyBBFallbackDraft(ctx: AutoFillCtx, err: unknown): boolean {
  const { program, days, update, showToast } = ctx;
  if (!program.bb) return false;
  console.error('autodraftBBPlan failed:', err);
  showToast('⚠ Авто-сборка не удалась: ' + (err as Error)?.message + ' — создана заготовка, заполните вручную');
  const weeks: UserWeek[] = Array.from({ length: Math.max(1, program.meta.weeks || 4) }, (_, wi) => ({
    week: wi + 1,
    phase: 'accumulation' as const,
    deload: false,
    sessions: Array.from({ length: days }, (_, si) => ({
      id: newId('ses'),
      name: 'День ' + (si + 1),
      focus: '',
      blocks: [
        {
          id: newId('blk'),
          type: 'compound' as const,
          exerciseName: '',
          muscle: '',
          role: 'primary' as const,
          sets: [{ reps: 8, rir: 2, weight: 0, restSec: 120 }],
        },
        {
          id: newId('blk'),
          type: 'accessory' as const,
          exerciseName: '',
          muscle: '',
          role: 'accessory' as const,
          sets: [{ reps: 12, rir: 2, weight: 0, restSec: 90 }],
        },
      ],
    })),
  }));
  update({ bb: { ...program.bb, weeks } });
  return false;
}

/** BB direction: autodraftBBPlan + createFromBuild + applyPhaseModulation. */
export function autoFillBBDraft(ctx: AutoFillCtx): boolean {
  if (!ctx.program.bb) return false;
  try {
    return applyBBDraft(ctx, buildBBUserProgramFromProfile(bbDraftOptionsFromCtx(ctx)));
  } catch (err) {
    return applyBBFallbackDraft(ctx, err);
  }
}

/** То же, но сборка плана идёт в воркере (кнопка «автозаполнить» не морозит UI). */
export async function autoFillBBDraftAsync(ctx: AutoFillCtx): Promise<boolean> {
  if (!ctx.program.bb) return false;
  try {
    return applyBBDraft(ctx, await buildBBUserProgramFromProfileAsync(bbDraftOptionsFromCtx(ctx)));
  } catch (err) {
    return applyBBFallbackDraft(ctx, err);
  }
}

/** PL direction: auto-select LMS cycle by level, days и цели (speed/coordin). */
export function autoFillPLDraft(ctx: AutoFillCtx): boolean {
  const { program, prof, days, update, showToast } = ctx;
  if (!program.pl) return false;
  const sessCount = Math.max(2, Math.min(6, days));
  // Единый селектор с превью визарда и ПЛ-шаблонами: только powerlifting-циклы,
  // точное число дней, цель speed/endurance/peak учитывается rankCycles.
  const foundCycle = pickPlCycleForAutoFill({
    goal: program.meta.goal,
    level: program.meta.level,
    days: sessCount,
    weeks: program.meta.weeks || undefined,
  });
  // Дни/недели/расписание честно берём из выбранного цикла (как cloneFromCycle),
  // а не из входа: иначе meta.daysPerWeek и schedule расходятся с рантаймом.
  const cycleDays = foundCycle ? foundCycle.meta.sessionsPerWeek : sessCount;
  update({
    ...(foundCycle ? { meta: { ...program.meta, daysPerWeek: cycleDays, weeks: foundCycle.meta.weeks } } : {}),
    pl: {
      ...program.pl,
      sourceCycleId: foundCycle ? foundCycle.meta.id : program.pl.sourceCycleId,
      schedule: Array.from({ length: cycleDays }, (_, i) => ({ sessionIdx: i, dayOfWeek: trainingDayForIndex(i) })),
      workMax: { squat: prof.pmSquat, bench: prof.pmBench, dead: prof.pmDead },
      weakPoints: (prof.weakPoints ?? []) as string[],
      notes: foundCycle
        ? `Цикл: ${foundCycle.meta.title} (${foundCycle.meta.weeks} нед, ${foundCycle.meta.sessionsPerWeek}д/нед). Процентки неизменны — ваш оверлей.`
        : 'Цикл не выбран. Нажмите «🔍 ПЛ-циклы» чтобы подключить.',
    },
  });
  if (foundCycle) showToast('🏆 ПЛ-цикл подобран: ' + foundCycle.meta.title);
  return Boolean(foundCycle);
}

/** Hybrid: ПЛ-цикл из LMS + ББ-недели. Общая запись результата для sync/async. */
function applyHybridDraft(
  ctx: AutoFillCtx,
  bbWeeks: UserWeek[],
  foundCycle: SRCycleTemplate | undefined,
  bbDays: number,
): boolean {
  const { program, prof, update, showToast } = ctx;
  if (!program.hybrid) return false;
  const plDays = foundCycle ? foundCycle.meta.sessionsPerWeek : 0;
  const weeksOverride = bbWeeks.length > 0 ? bbWeeks.length : undefined;
  update({
    hybrid: {
      ...program.hybrid,
      plRef: {
        sourceCycleId: foundCycle?.meta.id ?? '',
        sessionIndices: foundCycle ? Array.from({ length: foundCycle.meta.sessionsPerWeek }, (_, i) => i) : [],
      },
      bbWeeks,
      ...(weeksOverride !== undefined ? { weeksOverride } : {}),
      workMax: { squat: prof.pmSquat ?? 120, bench: prof.pmBench ?? 100, deadlift: prof.pmDead ?? 140 },
    },
    // Синк meta с фактическими днями: всего = ПЛ-сессии цикла + ББ-дни
    // (как в шаблоне и шапке редактора), недели — при weeksOverride.
    meta: {
      ...program.meta,
      daysPerWeek: Math.max(1, Math.min(7, plDays + bbDays)),
      ...(weeksOverride !== undefined ? { weeks: weeksOverride } : {}),
    },
  });
  if (foundCycle) showToast('⚡ Hybrid: ПЛ=' + foundCycle.meta.title + ' + ББ=' + bbDays + 'д/нед');
  return Boolean(foundCycle && bbWeeks.length > 0);
}

/** Общие опции ББ-части гибрида (sync/async): те же параметры, что у превью визарда. */
function hybridBBOptions(ctx: AutoFillCtx, bbDays: number): BBUserProgramOptions {
  const { program, prof, bodyFat, leanMass, hrvMs, sleepHours, stressLevel, labMrvMultiplier } = ctx;
  const meta = program.meta;
  // Маппинг ПБ-цели гибрида → ББ-цель для bb-части (powerbuilding blend: Helms/Israetel)
  const hybGoal = (meta.goal || '').toLowerCase();
  const bbGoalForHybrid =
    hybGoal === 'pb_strength'
      ? 'strength_mass'
      : hybGoal === 'pb_mass'
        ? 'hypertrophy'
        : hybGoal === 'pb_peaking'
          ? 'strength_mass'
          : 'hypertrophy';
  return {
    title: 'hybrid-bb',
    goal: bbGoalForHybrid,
    level: meta.level,
    days: bbDays,
    weeks: Math.max(1, meta.weeks || 4),
    prof,
    // Несовместимый с днями сплит не передаём — иначе движок молча меняет дни;
    // при пустом выборе сплит подбирается ровно под ББ-дни (не шире).
    splitPattern: resolveHybridBbSplitPattern(meta.splitPattern, bbDays, meta.level),
    trainingFocus: meta.trainingFocus,
    loadStrategy: normalizeLoadStrategy(meta.loadStrategy),
    volumeGoal: meta.volumeGoal,
    intensityTechnique: normalizeIntensityTechnique(meta.intensityTechnique),
    bodyFat,
    leanMass,
    hrvMs,
    sleepHours,
    stressLevel,
    labMrvMultiplier,
  };
}

/**
 * Дни hybrid-части для авто-заполнения: ББ — фактическая ББ-часть сохранённой
 * программы (bbWeeks), ПЛ — сохранённые sessionIndices цикла. Иначе после
 * powerbuilder-шаблона (meta.daysPerWeek = ПЛ+ББ = 6) hybridDaySplit(6) давал
 * 3 ББ-дня вместо 2 и раздувал неделю до 7 тренировок.
 */
function hybridDraftDays(program: UserProgram, days: number): { plDays: number; bbDays: number } {
  const savedPlDays = program.hybrid?.plRef?.sessionIndices?.length ?? 0;
  const plDays = savedPlDays > 0 ? savedPlDays : hybridDaySplit(days).plDays;
  return { plDays, bbDays: hybridBbDays(program, days) };
}

/** Hybrid direction: PL from LMS + BB from bb-builder. */
export function autoFillHybridDraft(ctx: AutoFillCtx): boolean {
  const { program, days } = ctx;
  if (!program.hybrid) return false;
  const { plDays, bbDays } = hybridDraftDays(program, days);
  const foundCycle = pickStrengthLmsCycle(program.meta.level, plDays, program.meta.weeks || undefined);
  let bbWeeks: UserWeek[] = [];
  try {
    const bbUserProg = buildBBUserProgramFromProfile(hybridBBOptions(ctx, bbDays));
    bbWeeks = fitHybridBbWeeksToDays(bbUserProg.bb?.weeks ?? [], bbDays);
  } catch {
    bbWeeks = [];
  }
  return applyHybridDraft(ctx, bbWeeks, foundCycle, bbDays);
}

/** То же, но ББ-часть (полная сборка плана) идёт в воркере. */
export async function autoFillHybridDraftAsync(ctx: AutoFillCtx): Promise<boolean> {
  const { program, days } = ctx;
  if (!program.hybrid) return false;
  const { plDays, bbDays } = hybridDraftDays(program, days);
  const foundCycle = pickStrengthLmsCycle(program.meta.level, plDays, program.meta.weeks || undefined);
  let bbWeeks: UserWeek[] = [];
  try {
    const bbUserProg = await buildBBUserProgramFromProfileAsync(hybridBBOptions(ctx, bbDays));
    bbWeeks = fitHybridBbWeeksToDays(bbUserProg.bb?.weeks ?? [], bbDays);
  } catch {
    bbWeeks = [];
  }
  return applyHybridDraft(ctx, bbWeeks, foundCycle, bbDays);
}

/** Dispatcher: calls the appropriate direction handler based on program.meta.direction. */
export function autoFillDraftDispatch(ctx: AutoFillCtx): void {
  const dir = ctx.program.meta.direction;
  const success =
    dir === 'bb'
      ? autoFillBBDraft(ctx)
      : dir === 'pl'
        ? autoFillPLDraft(ctx)
        : dir === 'hybrid'
          ? autoFillHybridDraft(ctx)
          : false;
  if (success) ctx.showToast('⚡ Черновик создан из профиля — заполните упражнения и ПМ');
}

/** Как `autoFillDraftDispatch`, но ББ-сборка считается в воркере (без фриза UI). */
export async function autoFillDraftDispatchAsync(ctx: AutoFillCtx): Promise<void> {
  const dir = ctx.program.meta.direction;
  const success =
    dir === 'bb'
      ? await autoFillBBDraftAsync(ctx)
      : dir === 'pl'
        ? autoFillPLDraft(ctx)
        : dir === 'hybrid'
          ? await autoFillHybridDraftAsync(ctx)
          : false;
  if (success) ctx.showToast('⚡ Черновик создан из профиля — заполните упражнения и ПМ');
}
