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
import {
  PREP_ACCENT_OPTIONS,
  PREP_MINIMAL_OPTIONS,
  PREP_MINIMAL_MODE_LABELS,
  prepSplitProfile,
  type PrepMinimalMode,
} from '../bb/bb-prep-splits';
import type { PrepVolumeStrategy } from '../bb/bb-prep-cycle.engine';
import type { BBTrainingFocus } from '../bb/bb-goal-types';
import type { Injury } from '../manual-plan-builder';
import { createFromBuild } from '../user-program/program-store';
import type { UserProgram } from '../user-program/user-program.types';
import { hybridPlEmbeddedInBbWeeks } from './hybrid-export.shared';
import { icsProperty } from '../ics-format';
import { MANUAL_STORAGE_KEYS, safeGetJSON, safeSetJSON } from './manual-storage';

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

/* ───────────────────────────── Пресеты формы Prep-плана ───────────────────────────── */

export type ManualPrepPresetId = 'classic12' | 'mens_physique10' | 'bikini8';

export interface ManualPrepPresetDef {
  id: ManualPrepPresetId;
  label: string;
  sex: 'male' | 'female';
  category: BBContestCategory;
  weeks: number;
  taperWeeks: number;
  accentMuscles: string[];
  minimalMuscles: string[];
  minimalMode: PrepMinimalMode;
  prepVolumeStrategy: PrepVolumeStrategy;
  prepDeloadEvery: number;
}

/**
 * Готовые валидные пресеты (compact chips в форме): категория/пол/недели/тапер/
 * акцент/минимум/режим/стратегия/делоды. Дата шоу и вес подставляются отдельно
 * (сохраняем введённую дату; иначе — будущая с запасом).
 */
export const MANUAL_PREP_PRESETS: ManualPrepPresetDef[] = [
  {
    id: 'classic12',
    label: '🏛 Классика 12 нед',
    sex: 'male',
    category: 'classic_physique',
    weeks: 12,
    taperWeeks: 3,
    accentMuscles: ['chest', 'back'],
    minimalMuscles: ['arms'],
    minimalMode: 'reduce_direct_to_floor',
    prepVolumeStrategy: 'balanced',
    prepDeloadEvery: 5,
  },
  {
    id: 'mens_physique10',
    label: "📐 Men's Physique 10 нед",
    sex: 'male',
    category: 'mens_physique',
    weeks: 10,
    taperWeeks: 2,
    accentMuscles: ['shoulders', 'back'],
    minimalMuscles: ['quads', 'arms'],
    minimalMode: 'reduce_direct_to_floor',
    prepVolumeStrategy: 'balanced',
    prepDeloadEvery: 5,
  },
  {
    id: 'bikini8',
    label: '🏆 Bikini 8 нед',
    sex: 'female',
    category: 'bikini',
    weeks: 8,
    taperWeeks: 2,
    accentMuscles: ['glutes'],
    minimalMuscles: ['quads', 'arms'],
    minimalMode: 'reduce_direct_to_floor',
    prepVolumeStrategy: 'gentle',
    prepDeloadEvery: 4,
  },
];

export interface ManualPrepPresetOpts {
  /** Введённая пользователем дата шоу — валидная сохраняется как есть. */
  showDate?: string;
  weightKg?: number;
  bodyFatPct?: number;
  enhanced?: boolean;
}

/** Конфиг-часть пресета: валидный набор полей PrepCycleConfig (showDate/вес/%жира — с fallback). */
export function manualPrepPresetConfig(
  id: ManualPrepPresetId,
  opts: ManualPrepPresetOpts = {},
): Partial<PrepCycleConfig> {
  const def = MANUAL_PREP_PRESETS.find((p) => p.id === id) ?? MANUAL_PREP_PRESETS[0];
  const w = finite(opts.weightKg);
  const bf = finite(opts.bodyFatPct);
  const out: Partial<PrepCycleConfig> = {
    category: def.category,
    sex: def.sex,
    weeks: def.weeks,
    taperWeeks: Math.min(def.taperWeeks, Math.max(1, def.weeks - 2)),
    accentMuscles: [...def.accentMuscles],
    minimalMuscles: [...def.minimalMuscles],
    minimalMode: def.minimalMode,
    prepVolumeStrategy: def.prepVolumeStrategy,
    prepDeloadEvery: def.prepDeloadEvery,
    showDate: isValidIsoDate(opts.showDate) ? opts.showDate : isoAddDays(isoToday(), def.weeks * 7),
    weightKg: w != null && w >= 30 && w <= 250 ? w : 80,
    enhanced: Boolean(opts.enhanced),
  };
  if (bf != null && bf >= 3 && bf <= 60) {
    out.bodyFatPct = bf;
    out.bodyFat = bf;
  }
  return out;
}

/* ───────────────────────────── Дельта применения к программе ───────────────────────────── */

export interface PrepApplyDelta {
  target: PrepApplyTarget;
  weeksBefore: number;
  weeksAfter: number;
  sessionsBefore: number;
  sessionsAfter: number;
  blocksBefore: number;
  blocksAfter: number;
  setsBefore: number;
  setsAfter: number;
  phases: string[];
}

function countUserProgramWeeks(weeks: any[]): {
  weeks: number;
  sessions: number;
  blocks: number;
  sets: number;
} {
  const list = Array.isArray(weeks) ? weeks : [];
  let sessions = 0;
  let blocks = 0;
  let sets = 0;
  for (const w of list) {
    const ws = Array.isArray(w?.sessions) ? w.sessions : [];
    sessions += ws.length;
    for (const s of ws) {
      const bs = Array.isArray(s?.blocks) ? s.blocks : [];
      blocks += bs.length;
      for (const b of bs) sets += Array.isArray(b?.sets) ? b.sets.length : 0;
    }
  }
  return { weeks: list.length, sessions, blocks, sets };
}

/**
 * Что изменится после «Заменить недели»: счётчики текущих недель BB/hybrid против
 * недель результата (через prepCycleResultToUserProgram; входы не мутируются).
 * null — применять нельзя/некуда (не BB/hybrid, пустые недели, embedded-гибрид):
 * карточка не обещает дельту, а показывает честное предупреждение.
 */
export function prepApplyDelta(program: UserProgram, result: PrepCycleResult): PrepApplyDelta | null {
  const target = prepApplyTarget(program);
  if (!target) return null;
  if (target === 'hybrid' && prepHybridEmbeddedInBb(program)) return null;

  const beforeWeeks = target === 'bb' ? (program.bb?.weeks ?? []) : (program.hybrid?.bbWeeks ?? []);
  let next: UserProgram;
  try {
    next = prepCycleResultToUserProgram(program, result);
  } catch {
    return null;
  }
  const afterWeeks = target === 'bb' ? (next.bb?.weeks ?? []) : (next.hybrid?.bbWeeks ?? []);
  if (!Array.isArray(afterWeeks) || afterWeeks.length === 0) return null;
  const before = countUserProgramWeeks(beforeWeeks);
  const after = countUserProgramWeeks(afterWeeks);
  const phases = (result?.phases || []).map((p) => String(p?.label || p?.key || '').trim()).filter((s) => s.length > 0);
  return {
    target,
    weeksBefore: before.weeks,
    weeksAfter: after.weeks,
    sessionsBefore: before.sessions,
    sessionsAfter: after.sessions,
    blocksBefore: before.blocks,
    blocksAfter: after.blocks,
    setsBefore: before.sets,
    setsAfter: after.sets,
    phases,
  };
}

/* ───────────────────────────── Варианты Prep-плана ───────────────────────────── */

export const MAX_MANUAL_PREP_VARIANTS = 5;
export const MANUAL_PREP_VARIANTS_KEY = MANUAL_STORAGE_KEYS.PREP_VARIANTS;

export interface ManualPrepVariant {
  id: string;
  name: string;
  createdAt: string;
  form: Record<string, unknown>;
  competitions: ContestEventEntry[];
}

export interface ManualPrepVariantFormValues {
  category: BBContestCategory;
  sex: 'male' | 'female';
  showDate: string;
  weeks: number;
  taperWeeks: number;
  accentMuscles: string[];
  minimalMuscles: string[];
  minimalMode: PrepMinimalMode;
  prepVolumeStrategy: PrepVolumeStrategy;
  prepDeloadEvery: number;
  weightKg: number;
  bodyFatPct: string;
  enhanced: boolean;
  seasonMode: boolean;
}

const VARIANT_FORM_KEYS: Array<keyof ManualPrepVariantFormValues> = [
  'category',
  'sex',
  'showDate',
  'weeks',
  'taperWeeks',
  'accentMuscles',
  'minimalMuscles',
  'minimalMode',
  'prepVolumeStrategy',
  'prepDeloadEvery',
  'weightKg',
  'bodyFatPct',
  'enhanced',
  'seasonMode',
];
const PREP_VOLUME_STRATEGIES: PrepVolumeStrategy[] = ['gentle', 'balanced', 'aggressive'];
const PREP_MINIMAL_MODES: PrepMinimalMode[] = [
  'none',
  'reduce_direct_to_floor',
  'remove_direct_when_indirect_covers_floor',
];
const PREP_DELOAD_VALUES = [0, 4, 5, 6];
const MAX_SEASON_COMPS = 3;

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function safeJsonClone<T>(v: T): T | undefined {
  try {
    return JSON.parse(JSON.stringify(v)) as T;
  } catch {
    return undefined;
  }
}

let variantSeq = 0;
function nextVariantId(): string {
  variantSeq += 1;
  return `prepvar_${Date.now().toString(36)}_${variantSeq.toString(36)}`;
}

/** Валидация/очистка стартов сезона из сохранённого варианта (битые записи игнорируются). */
export function sanitizeManualPrepVariantCompetitions(raw: unknown): ContestEventEntry[] {
  if (!Array.isArray(raw)) return [];
  const usedIds = new Set<string>();
  // Явные id всех валидных записей: сгенерированный comp_N не должен занимать чужой явный id.
  const reservedExplicit = new Set<string>();
  for (const c of raw) {
    if (!isPlainRecord(c)) continue;
    const name = typeof c.name === 'string' ? c.name.trim().slice(0, 120) : '';
    if (!name || !isValidIsoDate(c.date)) continue;
    const explicit = typeof c.id === 'string' ? c.id.trim().slice(0, 60) : '';
    if (explicit) reservedExplicit.add(explicit);
  }
  const nextFreeCompId = (start: number): string => {
    let n = Math.max(1, Math.floor(start));
    while (usedIds.has(`comp_${n}`) || reservedExplicit.has(`comp_${n}`)) n += 1;
    usedIds.add(`comp_${n}`);
    return `comp_${n}`;
  };
  const out: ContestEventEntry[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_SEASON_COMPS; i += 1) {
    const c = raw[i];
    if (!isPlainRecord(c)) continue;
    const name = typeof c.name === 'string' ? c.name.trim().slice(0, 120) : '';
    if (!name) continue;
    if (!isValidIsoDate(c.date)) continue;
    const priority: 'A' | 'B' | 'C' = c.priority === 'A' || c.priority === 'B' || c.priority === 'C' ? c.priority : 'B';
    const explicit = typeof c.id === 'string' ? c.id.trim().slice(0, 60) : '';
    let id: string;
    if (explicit && !usedIds.has(explicit)) {
      id = explicit;
      usedIds.add(id);
    } else {
      id = nextFreeCompId(i + 1);
    }
    out.push({ id, name, date: c.date, priority });
  }
  return out;
}

/**
 * Загрузка формы варианта: каждое поле проверяется, повреждённые/неизвестные
 * игнорируются (подставляется fallback — текущее значение формы). Возвращает
 * сериализуемые копии массивов.
 */
export function sanitizeManualPrepVariantForm(
  raw: unknown,
  fallback: ManualPrepVariantFormValues,
): ManualPrepVariantFormValues {
  const src = isPlainRecord(raw) ? raw : {};
  const fb = fallback;
  const sex: 'male' | 'female' = src.sex === 'female' || src.sex === 'male' ? src.sex : fb.sex;

  let category: BBContestCategory = fb.category;
  if (typeof src.category === 'string' && CATEGORY_PROFILES[src.category as BBContestCategory]?.sex === sex) {
    category = src.category as BBContestCategory;
  } else if (!CATEGORY_PROFILES[fb.category] || CATEGORY_PROFILES[fb.category]?.sex !== sex) {
    category = sex === 'female' ? 'bikini' : 'mens_physique';
  }

  const showDate = isValidIsoDate(src.showDate) ? src.showDate : fb.showDate;

  const weeksRaw = finite(src.weeks);
  const weeks = weeksRaw != null && Number.isInteger(weeksRaw) && weeksRaw >= 4 && weeksRaw <= 26 ? weeksRaw : fb.weeks;
  const taperRaw = finite(src.taperWeeks);
  let taperWeeks =
    taperRaw != null && Number.isInteger(taperRaw) && taperRaw >= 1 && taperRaw <= 4 ? taperRaw : fb.taperWeeks;
  if (Number.isInteger(weeks) && weeks >= 4 && Number.isInteger(taperWeeks) && taperWeeks > weeks - 2) {
    taperWeeks = Math.max(1, weeks - 2);
  }

  const accentMuscles = Array.isArray(src.accentMuscles)
    ? Array.from(
        new Set(src.accentMuscles.filter((m): m is string => typeof m === 'string' && PREP_ACCENT_OPTIONS.includes(m))),
      ).slice(0, 2)
    : [...(Array.isArray(fb.accentMuscles) ? fb.accentMuscles : [])];

  const minimalMuscles = Array.isArray(src.minimalMuscles)
    ? Array.from(
        new Set(
          src.minimalMuscles.filter((m): m is string => typeof m === 'string' && PREP_MINIMAL_OPTIONS.includes(m)),
        ),
      )
    : [...(Array.isArray(fb.minimalMuscles) ? fb.minimalMuscles : [])];

  let minimalMode: PrepMinimalMode =
    typeof src.minimalMode === 'string' && PREP_MINIMAL_MODES.includes(src.minimalMode as PrepMinimalMode)
      ? (src.minimalMode as PrepMinimalMode)
      : fb.minimalMode;
  if (minimalMuscles.length === 0) minimalMode = 'none';

  const prepVolumeStrategy: PrepVolumeStrategy =
    typeof src.prepVolumeStrategy === 'string' &&
    PREP_VOLUME_STRATEGIES.includes(src.prepVolumeStrategy as PrepVolumeStrategy)
      ? (src.prepVolumeStrategy as PrepVolumeStrategy)
      : fb.prepVolumeStrategy;

  const deloadRaw = finite(src.prepDeloadEvery);
  const prepDeloadEvery =
    deloadRaw != null && Number.isInteger(deloadRaw) && PREP_DELOAD_VALUES.includes(deloadRaw)
      ? deloadRaw
      : fb.prepDeloadEvery;

  const weightRaw = finite(src.weightKg);
  const weightKg = weightRaw != null && weightRaw >= 30 && weightRaw <= 250 ? weightRaw : fb.weightKg;

  let bodyFatPct = fb.bodyFatPct;
  if (typeof src.bodyFatPct === 'string') {
    const t = src.bodyFatPct.trim();
    if (t === '') bodyFatPct = '';
    else {
      const n = Number(t.replace(',', '.'));
      bodyFatPct = Number.isFinite(n) && n >= 3 && n <= 60 ? String(n) : fb.bodyFatPct;
    }
  } else if (typeof src.bodyFatPct === 'number') {
    bodyFatPct =
      Number.isFinite(src.bodyFatPct) && src.bodyFatPct >= 3 && src.bodyFatPct <= 60
        ? String(src.bodyFatPct)
        : fb.bodyFatPct;
  }

  const enhanced = typeof src.enhanced === 'boolean' ? src.enhanced : fb.enhanced;
  const seasonMode = typeof src.seasonMode === 'boolean' ? src.seasonMode : fb.seasonMode;

  return {
    category,
    sex,
    showDate,
    weeks,
    taperWeeks,
    accentMuscles,
    minimalMuscles,
    minimalMode,
    prepVolumeStrategy,
    prepDeloadEvery,
    weightKg,
    bodyFatPct,
    enhanced,
    seasonMode,
  };
}

/** Прочитать сохранённые варианты (defensive parse, лимит MAX). Ничего не пишет. */
export function loadManualPrepVariants(): ManualPrepVariant[] {
  let raw: unknown;
  try {
    raw = safeGetJSON<unknown>(MANUAL_PREP_VARIANTS_KEY, []);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const out: ManualPrepVariant[] = [];
  for (const item of raw) {
    if (!isPlainRecord(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 80) : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '';
    if (!id || !name) continue;
    const createdAt = typeof item.createdAt === 'string' ? item.createdAt : '';
    const form: Record<string, unknown> = {};
    if (isPlainRecord(item.form)) {
      for (const key of VARIANT_FORM_KEYS) {
        if (key in item.form) form[key] = item.form[key];
      }
    }
    const competitions = sanitizeManualPrepVariantCompetitions(item.competitions);
    out.push({ id, name, createdAt, form, competitions });
  }
  return out.slice(-MAX_MANUAL_PREP_VARIANTS);
}

export interface SaveManualPrepVariantInput {
  name: string;
  form: Record<string, unknown>;
  competitions?: ContestEventEntry[];
  id?: string;
  createdAt?: string;
}

export interface ManualPrepVariantMutationResult {
  ok: boolean;
  error?: string;
  variant?: ManualPrepVariant;
  variants: ManualPrepVariant[];
}

/** Сохранить вариант (только по явному вызову UI). Лимит MAX — старые вытесняются. */
export function saveManualPrepVariant(input: SaveManualPrepVariantInput): ManualPrepVariantMutationResult {
  const current = loadManualPrepVariants();
  const name = String(input?.name ?? '')
    .trim()
    .slice(0, 80);
  if (!name) {
    return { ok: false, error: 'Укажите имя варианта Prep-плана.', variants: current };
  }
  if (!isPlainRecord(input?.form)) {
    return { ok: false, error: 'Форма варианта заполнена некорректно.', variants: current };
  }
  const rawForm: Record<string, unknown> = {};
  for (const key of VARIANT_FORM_KEYS) {
    if (key in input.form && input.form[key] !== undefined) rawForm[key] = input.form[key];
  }
  const form = safeJsonClone(rawForm);
  if (!form || !isPlainRecord(form)) {
    return { ok: false, error: 'Форма варианта не сериализуется.', variants: current };
  }
  const competitions = sanitizeManualPrepVariantCompetitions(input.competitions);
  const createdAt =
    typeof input.createdAt === 'string' && input.createdAt.trim() ? input.createdAt.trim() : new Date().toISOString();
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 80) : nextVariantId();
  const variant: ManualPrepVariant = { id, name, createdAt, form, competitions };
  let next = current.filter((v) => v.id !== id).concat([variant]);
  if (next.length > MAX_MANUAL_PREP_VARIANTS) next = next.slice(-MAX_MANUAL_PREP_VARIANTS);
  const ok = safeSetJSON(MANUAL_PREP_VARIANTS_KEY, next);
  if (!ok) {
    return { ok: false, error: 'Не удалось сохранить вариант (хранилище недоступно).', variants: current };
  }
  return { ok: true, variant, variants: next };
}

/** Удалить вариант по id. */
export function deleteManualPrepVariant(id: string): { ok: boolean; error?: string; variants: ManualPrepVariant[] } {
  const current = loadManualPrepVariants();
  const key = String(id ?? '');
  const next = current.filter((v) => v.id !== key);
  if (next.length === current.length) return { ok: true, variants: current };
  const ok = safeSetJSON(MANUAL_PREP_VARIANTS_KEY, next);
  if (!ok) {
    return { ok: false, error: 'Не удалось удалить вариант (хранилище недоступно).', variants: current };
  }
  return { ok: true, variants: next };
}

/* ───────────────────────────── Экспорт / печать Prep-цикла ───────────────────────────── */

export interface ManualPrepExportMeta {
  programId?: string;
  programTitle?: string;
  /** Для сезона — подпись выбранного цикла (например, «Сезон · [A] Весна · 2027-03-01»). */
  seasonLabel?: string;
  /** ISO-время экспорта (для детерминированных тестов); по умолчанию — сейчас. */
  exportedAt?: string;
}

function escHtmlText(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveExportIso(meta: ManualPrepExportMeta = {}): string {
  if (typeof meta.exportedAt === 'string' && meta.exportedAt.trim()) return meta.exportedAt.trim();
  return new Date().toISOString();
}

function fmtBodyFat(v: unknown): string {
  const n = finite(v);
  return n != null && n >= 3 && n <= 60 ? `${n}%` : '—';
}

/** JSON-снапшот ручного Prep-плана (без функций/циклов; структурированный, версия 1). */
export function buildManualPrepJson(result: PrepCycleResult, meta: ManualPrepExportMeta = {}): string {
  const summary = prepSummaryForUi(result);
  const plan = result?.prepPlan;
  const exportedAt = resolveExportIso(meta);
  const config = safeJsonClone(result?.config ?? null) ?? null;
  const payload = {
    kind: 'manual-prep-plan',
    version: 1,
    exportedAt,
    programId: meta.programId ?? null,
    programTitle: meta.programTitle ?? null,
    seasonLabel: meta.seasonLabel ?? null,
    result: {
      config,
      phases: summary.phases,
      volumePlan: summary.volumePlan,
      warnings: summary.warnings,
      rationale: summary.rationale,
      summary: {
        category: summary.category,
        categoryLabel: summary.categoryLabel,
        showDate: summary.showDate,
        totalWeeks: summary.totalWeeks,
        prepWeeks: summary.prepWeeks,
        taperWeeks: summary.taperWeeks,
        accentMuscles: summary.accentMuscles,
        minimalMuscles: summary.minimalMuscles,
        minimalMode: summary.minimalMode,
        splitPatternId: summary.splitPatternId ?? null,
        weeks: summary.weeks,
        readiness: summary.readiness,
        cardio: summary.cardio,
        projection: summary.projection,
        nutrition: summary.nutrition,
        posing: summary.posing,
      },
      prepPlan: plan
        ? {
            id: plan.id,
            showDate: plan.showDate,
            category: plan.category,
            sex: plan.sex,
            status: plan.status,
            preparation: plan.preparation,
            taper: plan.taper,
            peakWeek: plan.peakWeek,
            phases: (plan.phases ?? []).map((p) => ({ ...p })),
            safety: plan.safety,
            adjustments: Array.isArray(plan.adjustments) ? plan.adjustments.map((a) => ({ ...a })) : [],
          }
        : null,
    },
  };
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return JSON.stringify({
      kind: 'manual-prep-plan',
      version: 1,
      exportedAt,
      programId: meta.programId ?? null,
      result: null,
    });
  }
}

/** Печатная Prep-сводка (HTML для printHtmlApk / PDF): все блоки ручного Prep-цикла. */
export function buildManualPrepPrintHtml(result: PrepCycleResult, meta: ManualPrepExportMeta = {}): string {
  const summary = prepSummaryForUi(result);
  const cfg = result?.config;
  const exportedAt = resolveExportIso(meta);
  const esc = escHtmlText;
  const list = (items: string[]): string =>
    items.length > 0 ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<div class="muted">—</div>';

  const metaLines: string[] = [];
  if (meta.programTitle) metaLines.push(`Программа: ${esc(meta.programTitle)}`);
  if (meta.programId) metaLines.push(`ID: ${esc(meta.programId)}`);
  if (meta.seasonLabel) metaLines.push(`Сезон: ${esc(meta.seasonLabel)}`);
  metaLines.push(`Экспорт: ${esc(exportedAt)}`);

  const weeksRows = summary.weeks
    .map(
      (w) =>
        `<tr><td>${w.week}</td><td>${esc(w.label)}</td><td>${w.deload ? 'делод' : '—'}</td><td>${esc(w.date ?? '—')}</td></tr>`,
    )
    .join('');

  const phasesRows = summary.phases
    .map(
      (p) =>
        `<tr><td><b>${esc(p.label)}</b></td><td>${p.weekStart}–${p.weekEnd}</td><td>${esc(p.dateStart)} — ${esc(p.dateEnd)}</td><td>${esc(p.note)}</td></tr>`,
    )
    .join('');

  const volumeRows = summary.volumePlan.phases
    .map(
      (ph, i) =>
        `<tr><td>${i + 1}</td><td>${Math.round(ph.fromPct * 100)}–${Math.round(ph.toPct * 100)}%</td><td>×${ph.volumeMult.toFixed(2)}</td><td>RIR ${ph.rir[0]}–${ph.rir[1]}</td></tr>`,
    )
    .join('');

  const readinessHtml = summary.readiness
    ? `<h2>🎯 Готовность</h2><p>Вердикт: ${esc(
        summary.readiness.verdict === 'on_track'
          ? 'по графику'
          : summary.readiness.verdict === 'ahead'
            ? 'уже у цели'
            : 'сушка не дожата',
      )}${summary.readiness.targetBf != null ? ` · цель ~${esc(summary.readiness.targetBf)}%` : ''}${
        summary.readiness.gap != null ? ` · осталось ${esc(summary.readiness.gap)}%` : ''
      }.</p><p>${esc(summary.readiness.note)}</p>`
    : '';
  const cardioHtml = summary.cardio
    ? `<h2>🏃 Кардио подготовки</h2><p>~${esc(summary.cardio.minutesPerWeek)} мин/нед · ~${esc(summary.cardio.stepsPerDay)} шагов/день · ${esc(summary.cardio.zone)}</p><p>${esc(summary.cardio.note)}</p>`
    : '';
  const projectionHtml = summary.projection
    ? `<h2>📉 Прогноз сушки</h2><p>Цель ~${esc(summary.projection.targetBodyFatPct)}% · темп ${esc(summary.projection.weeklyRateKg)} кг/нед · до шоу ${esc(summary.projection.weeksToShow)} нед${
        summary.projection.targetWeightKg != null ? ` · целевой вес ~${esc(summary.projection.targetWeightKg)} кг` : ''
      } · прогноз на шоу ~${esc(summary.projection.projectedShowWeightKg ?? '—')} кг.</p><p>${esc(summary.projection.note)}</p>`
    : '';
  const nutritionHtml = summary.nutrition
    ? `<h2>🍽 Питание подготовки</h2><p>Сегодня по плану: ${esc(summary.nutrition.todayKcal)} ккал · Б ${esc(summary.nutrition.todayProteinG)} г · У ${esc(summary.nutrition.todayCarbsG)} г · Ж ${esc(summary.nutrition.todayFatG)} г${
        summary.nutrition.todayPhaseLabel ? ` · фаза: ${esc(summary.nutrition.todayPhaseLabel)}` : ''
      }.</p><p>${esc(summary.nutrition.note)} ${esc(summary.nutrition.refeedStrategy)} · Кардио-расход ~${esc(summary.nutrition.cardioKcalPerWeek)} ккал/нед.</p>`
    : '';
  const posingHtml = summary.posing
    ? `<h2>🎭 Позирование</h2><p>~${esc(summary.posing.minutesPerDay)} мин/день · ${esc(summary.posing.poses.join(' · '))}</p><p>${esc(summary.posing.note)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8">
<title>Prep-цикл — ${esc(summary.categoryLabel)} — ${esc(summary.showDate)}</title>
<style>
  body{font-family:system-ui,sans-serif;margin:24px;color:#111;font-size:12px;line-height:1.5}
  h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;margin:16px 0 6px;border-bottom:1px solid #ddd;padding-bottom:3px}
  table{border-collapse:collapse;width:100%;margin:6px 0}
  th,td{border:1px solid #ccc;padding:4px 8px;text-align:left;font-size:11px}
  th{background:#f4f4f5}.muted{color:#666;font-size:11px}.warn{color:#b91c1c;font-size:11px}
  ul{margin:4px 0 8px;padding-left:18px}li{margin:2px 0}
</style></head><body>
<h1>🏁 Prep-цикл — ${esc(summary.categoryLabel)}</h1>
<div class="muted">${metaLines.join(' · ')}</div>
<div class="muted">Шоу: ${esc(summary.showDate)} · пол: ${esc(cfg?.sex === 'female' ? 'жен' : 'муж')} · ${esc(summary.totalWeeks)} нед (подготовка ${esc(summary.prepWeeks)} + тапер ${esc(summary.taperWeeks)} + пик-неделя) · вес ${esc(cfg?.weightKg ?? '—')} кг · %жира ${esc(fmtBodyFat(cfg?.bodyFatPct ?? cfg?.bodyFat))}</div>
<div class="muted">Акцент: ${esc(summary.accentMuscles.length ? summary.accentMuscles.join(', ') : 'без акцента')} · минимум: ${esc(summary.minimalMuscles.length ? summary.minimalMuscles.join(', ') : 'не задана')} (${esc(PREP_MINIMAL_MODE_LABELS[summary.minimalMode] ?? summary.minimalMode)}) · стратегия объёма: ${esc(cfg?.prepVolumeStrategy ?? 'balanced')} · делод каждые ${esc(cfg?.prepDeloadEvery ?? '—')} нед</div>

<h2>🗺 Фазы</h2>
<table><tr><th>Фаза</th><th>Недели</th><th>Даты</th><th>Задача</th></tr>${phasesRows}</table>

<h2>📅 Недели</h2>
<table><tr><th>Неделя</th><th>Фаза</th><th>Делод</th><th>Дата</th></tr>${weeksRows}</table>

<h2>📉 Объём подготовки (каскад на весь цикл)</h2>
<table><tr><th>#</th><th>Доля подготовки</th><th>Множитель</th><th>RIR</th></tr>${volumeRows}</table>
<p class="muted">Целевой объём: ${esc(summary.volumePlan.targetSetsPerMusclePerWeek[0])}–${esc(summary.volumePlan.targetSetsPerMusclePerWeek[1])} → ~${esc(summary.volumePlan.scaledTargetSetsPerMusclePerWeek[0])}–${esc(summary.volumePlan.scaledTargetSetsPerMusclePerWeek[1])} сетов/мышцу/нед. ${esc(summary.volumePlan.note)}</p>

${readinessHtml}
${cardioHtml}
${projectionHtml}
${nutritionHtml}
${posingHtml}

<h2>💡 Обоснование</h2>
${list(summary.rationale)}
<h2>⚠️ Предупреждения</h2>
${list(summary.warnings)}
<div class="muted" style="margin-top:16px">Расчёт не заменяет работу с врачом и тренером. Диуретики и фармакология не назначаются.</div>
</body></html>`;
}

/** .ics с фазами Prep-цикла, стартом подготовки, тапером и днём шоу (all-day VEVENT, RFC 5545). */
export function buildManualPrepIcs(result: PrepCycleResult, meta: ManualPrepExportMeta = {}): string {
  const summary = prepSummaryForUi(result);
  const plan = result?.prepPlan;
  const now = (() => {
    const iso = resolveExportIso(meta);
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  })();
  const pad2 = (n: number): string => String(n).padStart(2, '0');
  const dtStamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(
    now.getUTCHours(),
  )}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const uidBase =
    String(meta.programId || plan?.id || summary.showDate || 'prep')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .slice(0, 64) || 'prep';

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//ManualPrep//RU',
    'CALSCALE:GREGORIAN',
    icsProperty('X-WR-CALNAME', `Prep-цикл ${summary.categoryLabel} — ${summary.showDate}`),
  ];

  const pushEvent = (
    uidPart: string,
    startIso: string,
    endIsoInclusive: string,
    summaryText: string,
    description: string,
  ): void => {
    if (!isValidIsoDate(startIso)) return;
    const endIso = isValidIsoDate(endIsoInclusive) ? endIsoInclusive : startIso;
    const dtStart = startIso.replace(/-/g, '');
    const dtEnd = isoAddDays(endIso, 1).replace(/-/g, '');
    const safeUidPart = uidPart.replace(/[^A-Za-z0-9_-]/g, '_');
    const desc = String(description || '').trim();
    lines.push(
      'BEGIN:VEVENT',
      icsProperty('UID', `manual-prep-${uidBase}-${safeUidPart}-${dtStart}@bodybuildhealth`),
      `DTSTAMP:${dtStamp}`,
      `DTSTART;VALUE=DATE:${dtStart}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      icsProperty('SUMMARY', summaryText),
      ...(desc ? [icsProperty('DESCRIPTION', desc)] : []),
      'END:VEVENT',
    );
  };

  const planShowDate = plan?.showDate;
  const showDate = isValidIsoDate(planShowDate) ? planShowDate : summary.showDate;
  const planStart = plan?.preparation?.startDate;
  const prepStart =
    (isValidIsoDate(planStart) ? planStart : '') ||
    (result.phases || []).find((p) => p.key === 'preparation')?.dateStart ||
    (result.phases || [])[0]?.dateStart ||
    '';
  if (prepStart) {
    const descParts = [
      `${summary.categoryLabel} · ${summary.prepWeeks} нед подготовки + ${summary.taperWeeks} нед тапер + пик-неделя`,
      `Шоу: ${showDate}`,
      meta.programTitle ? `Программа: ${meta.programTitle}` : '',
      meta.seasonLabel ? `Сезон: ${meta.seasonLabel}` : '',
    ].filter(Boolean);
    pushEvent('start', prepStart, prepStart, '🏁 Старт подготовки', descParts.join('\n'));
  }

  for (const p of result.phases || []) {
    if (!p || p.key === 'show_day') continue;
    const weekInfo =
      p.key === 'peak_week' || p.key === 'post_show' ? `нед ${p.weekStart}` : `нед ${p.weekStart}–${p.weekEnd}`;
    pushEvent(
      `phase-${p.key}`,
      p.dateStart,
      p.dateEnd,
      `🏁 ${p.label}`,
      `${p.note || ''}${p.note ? ' · ' : ''}${weekInfo}`,
    );
  }
  if (showDate) {
    pushEvent('show', showDate, showDate, '🎬 День шоу', `${summary.categoryLabel} — выход на сцену`);
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
