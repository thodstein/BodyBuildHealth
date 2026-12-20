/**
 * manual-bb-prep.engine.ts — адаптер «Prep-цикл / Prep-сезон» ББ-авто в ручной контур
 * (BB/hybrid UserProgram).
 *
 * Переиспользует готовые движки без дублирования формул:
 *   - bb-prep-cycle.engine: validatePrepCycle / buildPrepCycle / buildPrepSeason,
 *     prepCardioPlan / prepCutProjection / buildPrepNutritionPlan / recommendMinimalMode;
 *   - bb-contest-prep.engine: CATEGORY_PROFILES / PREP_PHASE_LABELS / computeReadiness /
 *     configFromPlan / nutritionTargetsForPrepDate / posingPlanForCategory;
 *   - program-store.createFromBuild: BBPlan → UserProgram (недели/сессии/блоки/сеты).
 *
 * Чистые функции: без записи в storage (запись плана в профиль — только явным
 * действием UI через bb-contest-prep-sync.storeContestPrepPlan), входы не мутируются.
 */
import {
  validatePrepCycle,
  buildPrepCycle,
  buildPrepSeason,
  recommendMinimalMode,
  prepCardioPlan,
  prepCutProjection,
  buildPrepNutritionPlan,
  posingPlanForCategory,
  type PrepCycleConfig,
  type PrepCycleResult,
  type PrepCycleBuildOpts,
  type PrepCycleValidation,
  type PrepSeasonConfig,
  type PrepSeasonResult,
  type PrepVolumePlan,
} from '../bb/bb-prep-cycle.engine';
import {
  CATEGORY_PROFILES,
  PREP_PHASE_LABELS,
  PREP_PHASE_COLORS,
  computeReadiness,
  configFromPlan,
  nutritionTargetsForPrepDate,
  isoAddDays,
  isoToday,
  type BBContestCategory,
  type BBContestPrepConfig,
  type BBContestPrepPlan,
  type ContestEventEntry,
  type ExperienceLevel,
  type PrepPhaseKey,
  type PrepPhaseRange,
} from '../bb/bb-contest-prep.engine';
import { PREP_ACCENT_OPTIONS, prepSplitProfile, type PrepMinimalMode } from '../bb/bb-prep-splits';
import type { PrepVolumeStrategy } from '../bb/bb-prep-cycle.engine';
import type { BBTrainingFocus } from '../bb/bb-goal-types';
import type { Injury } from '../manual-plan-builder';
import { createFromBuild } from '../user-program/program-store';
import type { UserProgram } from '../user-program/user-program.types';
import { hybridPlEmbeddedInBbWeeks } from './hybrid-export.shared';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const finite = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
};

function normalizeBBLevel(raw: unknown): string {
  return raw === 'beginner' || raw === 'intermediate' || raw === 'advanced' || raw === 'enhanced'
    ? raw
    : 'intermediate';
}

function experienceFromLevel(level: string): ExperienceLevel {
  if (level === 'beginner') return 'beginner';
  if (level === 'intermediate') return 'intermediate';
  return 'advanced';
}

function normalizeTrainingFocus(raw: unknown): BBTrainingFocus | undefined {
  return raw === 'strength' || raw === 'hypertrophy' || raw === 'endurance' ? raw : undefined;
}

function normalizeCourseIntensity(raw: unknown): 'mild' | 'moderate' | 'heavy' | undefined {
  return raw === 'mild' || raw === 'moderate' || raw === 'heavy' ? raw : undefined;
}

function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function errorMessage(e: unknown): string {
  return e instanceof Error && e.message ? e.message : String(e || 'Неизвестная ошибка');
}

/* ───────────────────────────── Профиль → дефолты ───────────────────────────── */

/** Структурное подмножество TrainingProfile (без импорта UI-модуля в движок). */
export interface ManualPrepProfileLike {
  bodyWeight?: number;
  level?: string;
  trainingYears?: number;
  daysPerWeek?: number;
  weakPoints?: string[];
  equipment?: string[];
  favoriteExercises?: string[];
  excludedExercises?: string[];
  avoidAxialLoad?: boolean;
  workMax?: Record<string, number>;
  onCourse?: boolean;
  bbPeds?: string[];
  pedDoses?: Record<string, number>;
  courseIntensity?: 'mild' | 'moderate' | 'heavy';
  trainingFocus?: BBTrainingFocus;
  injuries?: Injury[];
  mobilityRestrictions?: string[];
  bodyweightCapability?: PrepCycleConfig['bodyweightCapability'];
  /** Текущий % жира, если передан вызывающим (в TrainingProfile его нет — живёт в UnifiedSettings). */
  bodyFatPct?: number;
  heightCm?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  proteinPerKg?: number;
  calorieSurplus?: number;
}

/** Структурное подмножество UnifiedSettings (только читаемые поля профиля). */
export interface PrepProfileSettingsLike {
  personal?: {
    sex?: string;
    weight?: number;
    height?: number;
    bodyFat?: number;
  };
  training?: {
    level?: string;
    experience?: number;
    daysPerWeek?: number;
    weakPoints?: string[];
    equipment?: string[];
    workMax?: Record<string, number>;
    favoriteExercises?: string[];
    excludedExercises?: string[];
    avoidAxialLoad?: boolean;
    bodyweightCapability?: PrepCycleConfig['bodyweightCapability'];
    onCourse?: boolean;
    bbPeds?: string[];
    pedDoses?: Record<string, number>;
    courseIntensity?: string;
    trainingFocus?: string;
    mobilityRestrictions?: string[];
    injuries?: Injury[];
  };
  lifestyle?: {
    morningHRV?: number;
    sleepHours?: number;
    stressLevel?: number;
  };
  nutrition?: {
    proteinPerKg?: number;
    calorieSurplus?: number;
  };
}

export interface PrepProfileDefaultsInput {
  profile?: ManualPrepProfileLike | null;
  program?: UserProgram | null;
  /** Передавать только если профиль реально сохранён (иначе seeded-демо значения уйдут в форму). */
  settings?: PrepProfileSettingsLike | null;
  category?: BBContestCategory;
  sex?: 'male' | 'female';
}

function pedContextFromDoses(doses?: Record<string, number>): BBContestPrepConfig['pedContext'] | undefined {
  if (!doses || typeof doses !== 'object') return undefined;
  const pick = (...keys: string[]): number | undefined => {
    for (const k of keys) {
      const v = finite(doses[k]);
      if (v != null && v > 0) return v;
    }
    return undefined;
  };
  const ghIU = pick('GH', 'gh', 'ghIU');
  const trenMg = pick('tren', 'Tren', 'trenbolone', 'trenMg');
  const insulinIU = pick('insulin', 'insulinIU');
  if (ghIU == null && trenMg == null && insulinIU == null) return undefined;
  return {
    ...(ghIU != null ? { ghIU } : {}),
    ...(trenMg != null ? { trenMg } : {}),
    ...(insulinIU != null ? { insulinIU } : {}),
  };
}

/**
 * Дефолты Prep-цикла из профиля тренированности / UnifiedSettings / программы.
 * Не мутирует входы; возвращает только сериализуемые копии массивов/объектов.
 */
export function prepProfileDefaults(input: PrepProfileDefaultsInput = {}): Partial<PrepCycleConfig> {
  const profile = input.profile ?? null;
  const settings = input.settings ?? null;
  const program = input.program ?? null;

  const sex: 'male' | 'female' =
    input.sex === 'female' || input.sex === 'male'
      ? input.sex
      : settings?.personal?.sex === 'female' || settings?.personal?.sex === 'male'
        ? settings.personal.sex
        : 'male';

  const category: BBContestCategory =
    input.category && CATEGORY_PROFILES[input.category]?.sex === sex
      ? input.category
      : sex === 'female'
        ? 'bikini'
        : 'mens_physique';

  const level = normalizeBBLevel(profile?.level ?? settings?.training?.level ?? program?.meta?.level);
  const programPedDoses = Array.isArray(program?.meta?.pedDoses) ? program.meta.pedDoses : [];
  const enhanced =
    profile?.onCourse === true ||
    (Array.isArray(profile?.bbPeds) && profile.bbPeds.length > 0) ||
    settings?.training?.onCourse === true ||
    (Array.isArray(settings?.training?.bbPeds) && settings.training.bbPeds.length > 0) ||
    level === 'enhanced' ||
    program?.meta?.level === 'enhanced' ||
    programPedDoses.length > 0;

  const trainingYears = finite(profile?.trainingYears) ?? finite(settings?.training?.experience) ?? undefined;

  const pedDosesRaw =
    profile?.pedDoses && typeof profile.pedDoses === 'object'
      ? profile.pedDoses
      : settings?.training?.pedDoses && typeof settings.training.pedDoses === 'object'
        ? settings.training.pedDoses
        : undefined;
  const pedDoses = pedDosesRaw ? { ...pedDosesRaw } : undefined;

  const bodyFatCandidate =
    finite(settings?.personal?.bodyFat) != null &&
    (finite(settings?.personal?.bodyFat) as number) >= 3 &&
    (finite(settings?.personal?.bodyFat) as number) <= 60
      ? (finite(settings?.personal?.bodyFat) as number)
      : finite(profile?.bodyFatPct) != null &&
          (finite(profile?.bodyFatPct) as number) >= 3 &&
          (finite(profile?.bodyFatPct) as number) <= 60
        ? (finite(profile?.bodyFatPct) as number)
        : undefined;

  const weightCandidate =
    finite(settings?.personal?.weight) != null && (finite(settings?.personal?.weight) as number) > 0
      ? (finite(settings?.personal?.weight) as number)
      : finite(profile?.bodyWeight) != null && (finite(profile?.bodyWeight) as number) > 0
        ? (finite(profile?.bodyWeight) as number)
        : 80;

  const programWeeks = finite(program?.meta?.weeks);
  const weeks = programWeeks != null && programWeeks > 0 ? clamp(Math.round(programWeeks), 4, 26) : 12;
  const taperWeeks = clamp(3, 1, Math.max(1, weeks - 2));

  // Категория → дефолтные акцент/минимум; weakPoints профиля (если валидны) важнее.
  const weakRaw = Array.isArray(profile?.weakPoints)
    ? profile.weakPoints
    : Array.isArray(settings?.training?.weakPoints)
      ? settings.training.weakPoints
      : [];
  const accentFromWeak = Array.from(
    new Set(weakRaw.filter((m) => typeof m === 'string' && PREP_ACCENT_OPTIONS.includes(m))),
  ).slice(0, 2);
  const categoryProfile = prepSplitProfile(category);
  const accentMuscles = accentFromWeak.length > 0 ? accentFromWeak : [...categoryProfile.defaultAccent];
  const minimalMuscles = [...categoryProfile.defaultMinimal];
  const minimalMode: PrepMinimalMode =
    minimalMuscles.length > 0
      ? recommendMinimalMode({ category, enhanced, trainingYears, level, minimalMuscles }).mode
      : 'none';

  const out: Partial<PrepCycleConfig> = {
    category,
    sex,
    accentMuscles,
    minimalMuscles,
    minimalMode,
    weeks,
    taperWeeks,
    showDate: isoAddDays(isoToday(), weeks * 7),
    level,
    enhanced,
    experienceLevel: experienceFromLevel(level),
    weightKg: weightCandidate,
    prepVolumeStrategy: 'balanced',
    prepDeloadEvery: 5,
  };

  if (trainingYears != null) out.trainingYears = trainingYears;

  const trainingFocus = normalizeTrainingFocus(profile?.trainingFocus ?? settings?.training?.trainingFocus);
  if (trainingFocus) out.trainingFocus = trainingFocus;

  const equipmentRaw =
    profile?.equipment && profile.equipment.length > 0
      ? profile.equipment
      : settings?.training?.equipment && settings.training.equipment.length > 0
        ? settings.training.equipment
        : program?.bb?.constraints?.equipment && program.bb.constraints.equipment.length > 0
          ? program.bb.constraints.equipment
          : null;
  if (equipmentRaw) out.equipment = [...equipmentRaw];

  const injuriesRaw =
    profile?.injuries && profile.injuries.length > 0
      ? profile.injuries
      : settings?.training?.injuries && settings.training.injuries.length > 0
        ? settings.training.injuries
        : null;
  if (injuriesRaw) {
    out.injuries = injuriesRaw.map((i) => ({ ...i }));
  } else if (program?.bb?.constraints?.injuries && program.bb.constraints.injuries.length > 0) {
    out.injuries = program.bb.constraints.injuries.map((i) => ({
      muscle: i.muscle,
      from: '',
      exclude: i.grade === 'excluded',
    }));
  }

  const mobilityRaw =
    profile?.mobilityRestrictions && profile.mobilityRestrictions.length > 0
      ? profile.mobilityRestrictions
      : settings?.training?.mobilityRestrictions && settings.training.mobilityRestrictions.length > 0
        ? settings.training.mobilityRestrictions
        : null;
  if (mobilityRaw) out.mobilityRestrictions = [...mobilityRaw];

  const workMaxRaw =
    profile?.workMax && Object.keys(profile.workMax).length > 0
      ? profile.workMax
      : settings?.training?.workMax && Object.keys(settings.training.workMax).length > 0
        ? settings.training.workMax
        : null;
  if (workMaxRaw) out.workMax = { ...workMaxRaw };

  const favoriteRaw =
    profile?.favoriteExercises && profile.favoriteExercises.length > 0
      ? profile.favoriteExercises
      : settings?.training?.favoriteExercises && settings.training.favoriteExercises.length > 0
        ? settings.training.favoriteExercises
        : program?.bb?.constraints?.favoriteExercises && program.bb.constraints.favoriteExercises.length > 0
          ? program.bb.constraints.favoriteExercises
          : null;
  if (favoriteRaw) out.favoriteExercises = [...favoriteRaw];

  const excludedRaw =
    profile?.excludedExercises && profile.excludedExercises.length > 0
      ? profile.excludedExercises
      : settings?.training?.excludedExercises && settings.training.excludedExercises.length > 0
        ? settings.training.excludedExercises
        : program?.bb?.constraints?.excludedExercises && program.bb.constraints.excludedExercises.length > 0
          ? program.bb.constraints.excludedExercises
          : null;
  if (excludedRaw) out.excludedExercises = [...excludedRaw];

  out.avoidAxialLoad = Boolean(
    profile?.avoidAxialLoad ?? settings?.training?.avoidAxialLoad ?? program?.bb?.constraints?.avoidAxialLoad ?? false,
  );

  const bodyweightCapabilityRaw =
    profile?.bodyweightCapability ?? settings?.training?.bodyweightCapability ?? undefined;
  if (bodyweightCapabilityRaw) out.bodyweightCapability = { ...bodyweightCapabilityRaw };

  const splitPatternId = program?.meta?.splitPattern;
  if (typeof splitPatternId === 'string' && splitPatternId.trim()) {
    out.splitPatternId = splitPatternId.trim();
  }

  if (bodyFatCandidate != null) {
    out.bodyFatPct = bodyFatCandidate;
    out.bodyFat = bodyFatCandidate;
  }

  const height = finite(settings?.personal?.height) ?? finite(profile?.heightCm);
  if (height != null && height >= 120 && height <= 230) out.heightCm = height;

  const hrvMs = finite(settings?.lifestyle?.morningHRV) ?? finite(profile?.hrvMs);
  if (hrvMs != null && hrvMs > 0) out.hrvMs = hrvMs;

  const sleepHours = finite(settings?.lifestyle?.sleepHours) ?? finite(profile?.sleepHours);
  if (sleepHours != null && sleepHours > 0 && sleepHours <= 24) out.sleepHours = sleepHours;

  const stressLevel = finite(settings?.lifestyle?.stressLevel) ?? finite(profile?.stressLevel);
  if (stressLevel != null && stressLevel >= 1 && stressLevel <= 10) out.stressLevel = stressLevel;

  const proteinPerKg = finite(settings?.nutrition?.proteinPerKg) ?? finite(profile?.proteinPerKg);
  if (proteinPerKg != null && proteinPerKg > 0) out.proteinPerKg = proteinPerKg;

  const calorieSurplus = finite(settings?.nutrition?.calorieSurplus) ?? finite(profile?.calorieSurplus);
  if (calorieSurplus != null) out.calorieSurplus = calorieSurplus;

  const courseIntensity = normalizeCourseIntensity(profile?.courseIntensity ?? settings?.training?.courseIntensity);
  if (courseIntensity) out.courseIntensity = courseIntensity;

  if (pedDoses && Object.keys(pedDoses).length > 0) {
    out.pedDoses = pedDoses;
    const pedContext = pedContextFromDoses(pedDoses);
    if (pedContext) out.pedContext = pedContext;
  }

  return out;
}

/* ───────────────────────────── Валидация / сборка ───────────────────────────── */

export type ManualPrepBuildResult<T> = { ok: true; result: T } | { ok: false; errors: string[]; warnings: string[] };

/** Обёртка validatePrepCycle: без throw, копии массивов. */
export function validateManualPrepConfig(cfg: PrepCycleConfig): PrepCycleValidation {
  try {
    const v = validatePrepCycle(cfg);
    return {
      ok: Boolean(v?.ok) && (v?.errors?.length ?? 0) === 0,
      errors: [...(v?.errors ?? [])],
      warnings: [...(v?.warnings ?? [])],
    };
  } catch (e) {
    return { ok: false, errors: [errorMessage(e)], warnings: [] };
  }
}

/** Собрать Prep-цикл без throw: ошибки валидации/движка → { ok:false, errors }. */
export function buildManualPrepCycle(
  cfg: PrepCycleConfig,
  opts: PrepCycleBuildOpts = {},
): ManualPrepBuildResult<PrepCycleResult> {
  const v = validateManualPrepConfig(cfg);
  if (!v.ok) {
    return {
      ok: false,
      errors: v.errors.length > 0 ? v.errors : ['Проверьте параметры Prep-цикла.'],
      warnings: v.warnings,
    };
  }
  try {
    const result = buildPrepCycle(cfg, opts);
    if (!result || !Array.isArray(result.bbPlan?.weeks) || result.bbPlan.weeks.length === 0) {
      return { ok: false, errors: ['Движок вернул пустой план подготовки.'], warnings: v.warnings };
    }
    return { ok: true, result };
  } catch (e) {
    return { ok: false, errors: [errorMessage(e)], warnings: v.warnings };
  }
}

/** Собрать Prep-сезон (несколько стартов) без throw. */
export function buildManualPrepSeason(
  cfg: PrepSeasonConfig,
  opts: PrepCycleBuildOpts = {},
): ManualPrepBuildResult<PrepSeasonResult> {
  const warnings: string[] = [];
  try {
    const comps = Array.isArray(cfg?.competitions) ? cfg.competitions : [];
    if (comps.length === 0) {
      return {
        ok: false,
        errors: ['Сезон: добавьте хотя бы одно соревнование с названием и датой.'],
        warnings,
      };
    }
    for (let i = 0; i < comps.length; i += 1) {
      const raw = comps[i] as unknown;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {
          ok: false,
          errors: [`Сезон: соревнование №${i + 1} заполнено некорректно (нужен объект с названием и датой).`],
          warnings,
        };
      }
      const c = raw as { name?: unknown; date?: unknown };
      const name = String(c.name ?? '').trim();
      if (!name) {
        return {
          ok: false,
          errors: [`Сезон: у соревнования №${i + 1} не указано название.`],
          warnings,
        };
      }
      if (!isValidIsoDate(c.date)) {
        return {
          ok: false,
          errors: [`Сезон: дата старта «${name}» («${String(c.date ?? '')}») некорректна (ISO yyyy-mm-dd).`],
          warnings,
        };
      }
    }
    const result = buildPrepSeason(cfg, opts);
    if (!result || !Array.isArray(result.cycles) || result.cycles.length === 0) {
      return { ok: false, errors: ['Движок вернул пустой сезон подготовки.'], warnings };
    }
    return { ok: true, result };
  } catch (e) {
    return { ok: false, errors: [errorMessage(e)], warnings };
  }
}

/** Маппинг PrepCycleConfig → PrepSeasonConfig (сезон использует те же параметры + список стартов). */
export function prepCycleConfigToSeasonConfig(
  cfg: PrepCycleConfig,
  competitions: ContestEventEntry[],
  opts: { prepWeeksPerComp?: number; taperWeeks?: number } = {},
): PrepSeasonConfig {
  const {
    weeks,
    taperWeeks,
    showDate: _showDate,
    competitions: _competitions,
    mainCompetitionId: _mainCompetitionId,
    hrvBaseline: _hrvBaseline,
    hrvBaselineZ: _hrvBaselineZ,
    experience: _experience,
    glycogenLevel: _glycogenLevel,
    ...common
  } = cfg;
  return {
    ...common,
    competitions: (competitions || []).map((c) => ({ ...c })),
    prepWeeksPerComp: opts.prepWeeksPerComp ?? weeks,
    taperWeeks: opts.taperWeeks ?? taperWeeks,
  };
}

/* ───────────────────────────── Применение к UserProgram ───────────────────────────── */

export type PrepApplyTarget = 'bb' | 'hybrid';

/**
 * Куда ляжет Prep-цикл в программе:
 *  - 'bb' — тело bb с непустыми неделями;
 *  - 'hybrid' — тело hybrid, где уже есть BB-недели или выбранные ПЛ-сессии plRef
 *    (PL-only гибрид: prep добавляет BB-недели, не трогая plRef);
 *  - null — направление не BB/hybrid или в программе нет недель (карточка не рендерится).
 */
export function prepApplyTarget(program: UserProgram | null | undefined): PrepApplyTarget | null {
  if (!program || !program.meta) return null;
  const dir = program.meta.direction;
  if (dir === 'bb') {
    return program.bb && Array.isArray(program.bb.weeks) && program.bb.weeks.length > 0 ? 'bb' : null;
  }
  if (dir === 'hybrid') {
    const hybrid = program.hybrid;
    if (!hybrid || !Array.isArray(hybrid.bbWeeks)) return null;
    const hasBbWeeks = hybrid.bbWeeks.length > 0;
    const hasPlSessions = Array.isArray(hybrid.plRef?.sessionIndices) && hybrid.plRef.sessionIndices.length > 0;
    return hasBbWeeks || hasPlSessions ? 'hybrid' : null;
  }
  return null;
}

/**
 * Гибрид хранит ПЛ-дни внутри BB-недель (`plInBbWeeks: true` или legacy по focus
 * сессий). Замена `bbWeeks` целиком удалила бы ПЛ-дни, поэтому Prep-цикл к такой
 * программе не применяется.
 */
export function prepHybridEmbeddedInBb(program: UserProgram | null | undefined): boolean {
  if (!program || !program.meta || program.meta.direction !== 'hybrid' || !program.hybrid) return false;
  return hybridPlEmbeddedInBbWeeks(program.hybrid);
}

/**
 * Конвертировать результат Prep-цикла в новую программу: недели результата становятся
 * неделями текущей программы BB (bb.weeks) или BB-частью гибрида (hybrid.bbWeeks).
 *
 * Сохраняет meta.id / title / createdAt / direction / level / author / goal / tags,
 * прочие поля тела и PL-часть гибрида; input `program` не мутируется. Для гибрида
 * обновляет `hybrid.weeksOverride` до длины bbWeeks (иначе HYBRID_WEEKS_MISMATCH).
 * Бросает Error, если программу нельзя применить (не BB/hybrid, нет недель,
 * embedded-гибрид с ПЛ-днями внутри BB-недель) — UI обязан поймать и показать
 * ошибку, не вызывая onChange.
 */
export function prepCycleResultToUserProgram(program: UserProgram, result: PrepCycleResult): UserProgram {
  const target = prepApplyTarget(program);
  if (!target) {
    throw new Error('Prep-цикл: программа не BB/hybrid или не содержит недель для замены.');
  }
  if (target === 'hybrid' && prepHybridEmbeddedInBb(program)) {
    throw new Error(
      'Prep-цикл: гибрид хранит ПЛ-дни внутри BB-недель (plInBbWeeks) — замена BB-недель удалила бы ПЛ-дни. Примените Prep к чистой BB-программе или переключите гибрид в форму с отдельными ПЛ-днями.',
    );
  }
  if (!result || !result.bbPlan || !Array.isArray(result.bbPlan.weeks) || result.bbPlan.weeks.length === 0) {
    throw new Error('Prep-цикл: в результате нет недель плана.');
  }

  const built = createFromBuild(result.bbPlan, {
    title: program.meta.title,
    goal: program.meta.goal,
    level: result.config?.level || program.meta.level,
    weakPoints: Array.isArray(result.accentMuscles) ? [...result.accentMuscles] : [],
    equipment: result.config?.equipment ? [...result.config.equipment] : undefined,
  });
  const weeks = built.bb?.weeks ?? [];
  if (weeks.length === 0) {
    throw new Error('Prep-цикл: не удалось преобразовать недели плана в ручную программу.');
  }

  const daysPerWeek = weeks[0]?.sessions?.length || program.meta.daysPerWeek;
  // meta.id/title/createdAt/direction/level/author/goal/source сохраняем от исходной
  // программы (редактор/undo/baseline завязаны на id); mapLevel(enhanced→advanced)
  // из createFromBuild сюда не протекает.
  const meta = {
    ...program.meta,
    weeks: weeks.length,
    daysPerWeek,
  };

  if (target === 'bb') {
    if (!program.bb) {
      throw new Error('Prep-цикл: у BB-программы отсутствует тело bb.');
    }
    return {
      ...program,
      meta,
      bb: {
        ...program.bb,
        weeks,
      },
    };
  }

  if (!program.hybrid) {
    throw new Error('Prep-цикл: у гибридной программы отсутствует тело hybrid.');
  }
  return {
    ...program,
    meta,
    hybrid: {
      ...program.hybrid,
      bbWeeks: weeks,
      // Длина гибрида = длине bbWeeks (validateProgram: HYBRID_WEEKS_MISMATCH).
      weeksOverride: weeks.length,
    },
  };
}

/* ───────────────────────────── Синхронизация с питанием ───────────────────────────── */

export interface ManualPrepContestSyncPayload {
  plan: BBContestPrepPlan;
  config: BBContestPrepConfig;
  opts: { source: BBContestPrepPlan['source'] };
}

/**
 * Payload для storeContestPrepPlan(plan, cfg, opts): план уже собран buildPrepCycle,
 * конфиг — BBContestPrepConfig (configFromPlan), как в ББ-авто (savePrepToProfile).
 * Сама запись в профиль выполняется ТОЛЬКО в UI по явному действию пользователя.
 */
export function prepCycleResultToContestSync(result: PrepCycleResult): ManualPrepContestSyncPayload {
  const plan = result.prepPlan;
  const config = configFromPlan(plan);
  return {
    plan,
    config,
    opts: { source: plan.source ?? 'bb_auto' },
  };
}

/* ───────────────────────────── Сводка для превью UI ───────────────────────────── */

export interface ManualPrepWeekSummary {
  week: number;
  phase: PrepPhaseKey;
  label: string;
  color: string;
  deload: boolean;
  date?: string;
}

export interface ManualPrepReadinessSummary {
  targetBf: number | null;
  gap: number | null;
  verdict: 'on_track' | 'behind' | 'ahead';
  note: string;
}

export interface ManualPrepCardioSummary {
  minutesPerWeek: number;
  stepsPerDay: number;
  zone: string;
  note: string;
}

export interface ManualPrepProjectionSummary {
  targetBodyFatPct: number;
  targetWeightKg: number | null;
  weeklyRateKg: number;
  weeksToShow: number;
  weeksToTarget: number | null;
  canReachByShow: boolean;
  projectedShowWeightKg: number | null;
  note: string;
}

export interface ManualPrepNutritionSummary {
  note: string;
  refeedStrategy: string;
  cardioKcalPerWeek: number;
  hydration: string;
  todayKcal: number;
  todayProteinG: number;
  todayCarbsG: number;
  todayFatG: number;
  todayWaterMl?: number;
  todaySodiumMg?: number;
  todayPhaseLabel: string;
  todayNote: string;
}

export interface ManualPrepSummary {
  category: BBContestCategory;
  categoryLabel: string;
  showDate: string;
  totalWeeks: number;
  prepWeeks: number;
  taperWeeks: number;
  accentMuscles: string[];
  minimalMuscles: string[];
  minimalMode: PrepMinimalMode;
  splitPatternId?: string;
  phases: PrepPhaseRange[];
  weeks: ManualPrepWeekSummary[];
  volumePlan: PrepVolumePlan;
  warnings: string[];
  rationale: string[];
  readiness: ManualPrepReadinessSummary | null;
  cardio: ManualPrepCardioSummary | null;
  projection: ManualPrepProjectionSummary | null;
  nutrition: ManualPrepNutritionSummary | null;
  posing: { minutesPerDay: number; poses: string[]; note: string } | null;
}

/** Безопасная сводка результата Prep-цикла для карточки (каждый блок — в try/catch). */
export function prepSummaryForUi(result: PrepCycleResult): ManualPrepSummary {
  const cfg = result.config;
  const plan = result.prepPlan;
  const category: BBContestCategory = CATEGORY_PROFILES[cfg?.category]
    ? cfg.category
    : (plan?.category ?? 'mens_physique');
  const categoryLabel = CATEGORY_PROFILES[category]?.label ?? String(category);

  const phases: PrepPhaseRange[] = (result.phases || []).map((p) => ({ ...p }));

  const weeks: ManualPrepWeekSummary[] = (result.bbPlan?.weeks || []).map((w: any) => {
    const phaseKey = (w?.contestPhase ?? 'preparation') as PrepPhaseKey;
    const wk = Number(w?.week) || 0;
    const phase = (plan?.phases || []).find((p) => wk >= p.weekStart && wk <= p.weekEnd);
    const date =
      phase?.dateEnd && phase.weekEnd >= wk ? isoAddDays(phase.dateEnd, -7 * (phase.weekEnd - wk)) : undefined;
    return {
      week: wk,
      phase: phaseKey,
      label: PREP_PHASE_LABELS[phaseKey] ?? String(w?.contestPhase ?? ''),
      color: PREP_PHASE_COLORS[phaseKey] ?? '#94a3b8',
      deload: w?.deload === true || String(w?.phase || '').toLowerCase() === 'deload',
      ...(date ? { date } : {}),
    };
  });

  let readiness: ManualPrepReadinessSummary | null = null;
  try {
    const rd = computeReadiness({
      ...configFromPlan(plan, null),
      bodyFatPct: cfg.bodyFatPct,
    });
    readiness = {
      targetBf: rd.targetBf,
      gap: rd.gap,
      verdict: rd.verdict,
      note: rd.note,
    };
  } catch {
    readiness = null;
  }

  let cardio: ManualPrepCardioSummary | null = null;
  try {
    const cp = prepCardioPlan(cfg);
    cardio = {
      minutesPerWeek: cp.minutesPerWeek,
      stepsPerDay: cp.stepsPerDay,
      zone: cp.zone,
      note: cp.note,
    };
  } catch {
    cardio = null;
  }

  let projection: ManualPrepProjectionSummary | null = null;
  try {
    const p = prepCutProjection(plan, cfg.weightKg, cfg.bodyFatPct);
    projection = {
      targetBodyFatPct: p.targetBodyFatPct,
      targetWeightKg: p.targetWeightKg,
      weeklyRateKg: p.weeklyRateKg,
      weeksToShow: p.weeksToShow,
      weeksToTarget: p.weeksToTarget,
      canReachByShow: p.canReachByShow,
      projectedShowWeightKg: p.projectedShowWeightKg,
      note: p.note,
    };
  } catch {
    projection = null;
  }

  let nutrition: ManualPrepNutritionSummary | null = null;
  try {
    const np = buildPrepNutritionPlan(plan, cfg);
    const w = plan.preparation?.startingWeightKg || cfg.weightKg || 80;
    const isFemale = cfg.sex === 'female';
    const base = {
      kcal: Math.round(w * 31),
      proteinG: Math.round(w * 2.2),
      fatG: Math.round(w * (isFemale ? 0.8 : 0.6)),
      carbsG: 0,
      waterMl: 3000,
      sodiumMg: 2800,
    };
    const nt = nutritionTargetsForPrepDate(isoToday(), plan, base);
    nutrition = {
      note: np.note,
      refeedStrategy: np.refeedStrategy,
      cardioKcalPerWeek: np.cardioKcalPerWeek,
      hydration: np.hydration,
      todayKcal: nt.kcal,
      todayProteinG: nt.proteinG,
      todayCarbsG: nt.carbsG,
      todayFatG: nt.fatG,
      ...(nt.waterMl ? { todayWaterMl: nt.waterMl } : {}),
      ...(nt.sodiumMg ? { todaySodiumMg: nt.sodiumMg } : {}),
      todayPhaseLabel: nt.phaseLabel || '',
      todayNote: nt.note || '',
    };
  } catch {
    nutrition = null;
  }

  let posing: ManualPrepSummary['posing'] = null;
  try {
    const pp = posingPlanForCategory(category);
    posing = {
      minutesPerDay: pp.minutesPerDay,
      poses: [...pp.poses],
      note: pp.note,
    };
  } catch {
    posing = null;
  }

  return {
    category,
    categoryLabel,
    showDate: plan?.showDate ?? cfg?.showDate ?? '',
    totalWeeks: result.bbPlan?.weeks?.length ?? 0,
    prepWeeks: result.prepWeeks,
    taperWeeks: result.taperWeeks,
    accentMuscles: [...(result.accentMuscles || [])],
    minimalMuscles: [...(result.minimalMuscles || [])],
    minimalMode: result.minimalMode,
    ...(cfg?.splitPatternId ? { splitPatternId: cfg.splitPatternId } : {}),
    phases,
    weeks,
    volumePlan: result.volumePlan,
    warnings: [...(result.warnings || [])],
    rationale: [...(result.rationale || [])],
    readiness,
    cardio,
    projection,
    nutrition,
    posing,
  };
}
