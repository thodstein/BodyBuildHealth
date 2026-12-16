/**
 * manual-draft.engine.ts — авто-сборка ББ-планов и подбор упражнений.
 * F4.2: вынесено из manual-constructor.engine.ts.
 */
import { selectExercisesSmart, type SelectedExercise, isAxialLoadExercise } from '../exercise-selector.engine';
import type { Exercise } from '../../core/types';
import { localIsoDate } from '../../core/local-date';
import { getExercisesByGroup } from '../../core/exercise-catalog';
import type { UserProgram, BBProgramBody } from '../user-program/user-program.types';
import { buildBBPlan, type BBBuilderInput, type BBPlan, type BBGoal } from '../bb/bb-builder.engine';
import { adaptForPEDs, type PED, type PEDAdaptation, type CourseIntensity } from '../bb/bb-ped-adaptation.engine';
import { volumeRegimeOf } from '../bb/bb-ped-profile';
import { selectBestBBSplit } from '../bb/bb-selector.engine';
import { createFromBuild } from '../user-program/program-store';
import type { Injury } from '../manual-plan-builder';
import type { BBTrainingFocus } from '../bb/bb-goal-types';
import { toBBGoal, BB_GOALS_CANON } from '../goals';
import { suggestExercisesPro } from './manual-selection.engine';

export interface MuscleGroupPlan {
  muscle: string;
  primary: SelectedExercise[];
  secondary: SelectedExercise[];
}

export interface AutoDraftOptions {
  level: string;
  goal: string;
  weakPoints?: string[];
  /** Группа специализации → MAV×1.3, primary-boost во всех сессиях. */
  focusGroup?: string;
  /** True = слабые на MAV+10%, остальные на MEV×1.5 (специализация). */
  specialization?: boolean;
  equipment?: string[];
  avoidAxialLoad?: boolean;
  daysPerWeek: number;
  weeks: number;
  splitPattern?: string;
  favoriteExercises?: string[];
  excludedExercises?: string[];
  workMax?: Record<string, number>;
  onCourse?: boolean;
  /** Проход 17: классы препаратов и дозы — режим объёма (пептиды ≠ курс)
   *  решает общее правило `bb-ped-profile`, а не булев флаг вызывающего. */
  peds?: string[];
  pedDoses?: Record<string, number>;
  courseIntensity?: string;
  injuries?: {
    muscle: string;
    from?: string;
    to?: string;
    exclude?: boolean;
    volumePct?: number;
    weightPct?: number;
    repsCap?: number;
  }[];
  /**
   * Цель объёма (mev/mav/mrv). Аудит 2026-10: было захардкожено 'mav' внутри
   * `autodraftBBPlan` — вызывающий не мог передать выбор пользователя. Теперь
   * опционально; без поля поведение БАЙТ-В-БАЙТ ('mav'), чтобы не менять планы
   * ручного конструктора и годовых сборок. UI ручного пути выбора объёма пока
   * не имеет — это опция на будущее, а не восстановление потерянного выбора.
   */
  volumeGoal?: 'mev' | 'mav' | 'mrv';
  /** Техника интенсивности для primary (dropset/rest_pause/myo_rep/etc). */
  intensityTechnique?: import('../bb/bb-autocoach.engine').IntensityTechnique;
  /** Авто-делод по ACWR (true = движок сам режет объём при ACWR>1.3). */
  autoDeload?: boolean;
  /** Тип делода (pump/neural/full_rest/mini). */
  deloadType?: import('../bb/bb-autocoach.engine').DeloadType;
  /** Стратегия прогрессии нагрузки (double_progression/linear/wave/rpe_based). */
  loadStrategy?: import('../bb/bb-autocoach.engine').LoadStrategy;
  /** Пол — для glute-приоритета в ножных днях. */
  sex?: 'male' | 'female';
  /** ISO-дата начала мезоцикла (для per-week оценки травм). */
  planStartWeek?: string;
  /** Training focus для RIR/reps/tempo (Schoenfeld 2021, Roberts 2022). */
  trainingFocus?: BBTrainingFocus;
  /** Recovery-метрики → MRV soft-cap (Helms 2022, Plews 2022, Watson 2022). */
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  /** Lab-based MRV multiplier (ALT/CRP/HCT/гормоны). */
  labMrvMultiplier?: number;
  /** Eccentric overload multiplier (ACSM 2023). */
  eccentricMult?: number;
  /** Nutrition → MRV (calorie surplus/protein intake). */
  calorieSurplus?: number;
  proteinPerKg?: number;
}

/** Подбирает упражнения для одной мышечной группы: 1-2 базовых + 2-3 изоляции. PRO-версия: multi-angle + strict + lengthened (Фаза 2). */
export function suggestExercisesForGroup(
  group: string,
  level: string,
  count: number,
  equipment: string[],
  weakZones: string[] = [],
  injuryProfile: string[] = [],
  avoidAxialLoad = false,
  favoriteIds: string[] = [],
  excludeIds: string[] = [],
  mobilityRestrictions: string[] = [],
  trainingFocus?: 'strength' | 'hypertrophy' | 'endurance',
): SelectedExercise[] {
  // PRO-подбор (ANGLE diversity + strict groups + lengthened bias + mobility)
  try {
    const res = suggestExercisesPro({
      group,
      level,
      count,
      equipment,
      weakZones,
      injuryProfile,
      avoidAxialLoad,
      favoriteIds,
      excludeIds,
      mobilityRestrictions,
      trainingFocus,
    });
    if (res && res.length) return res as SelectedExercise[];
  } catch {
    /* fallback */
  }
  const pool: Exercise[] = getExercisesByGroup(group);
  if (pool.length === 0) return [];
  const wantCompound = count >= 2;
  const primaryCount = Math.min(wantCompound ? 1 : 0, pool.length);
  const secondaryCount = Math.max(0, Math.min(count - primaryCount, pool.length - primaryCount));
  try {
    const primary = selectExercisesSmart({
      candidates: pool,
      muscleGroup: group,
      count: primaryCount,
      selectedIds: [],
      selectedNames: [],
      equipment,
      weakZones,
      level,
      injuryProfile,
      type: 'compound',
      preferEquipment: equipment.slice(0, 3),
      preferBB: true,
      favoriteIds,
      excludeIds,
      avoidAxialLoad,
    });
    const primaryIds = primary.map((e) => e.id);
    const primaryNames = primary.map((e) => e.name);
    const secondary = selectExercisesSmart({
      candidates: pool,
      muscleGroup: group,
      count: secondaryCount,
      selectedIds: primaryIds,
      selectedNames: primaryNames,
      equipment,
      weakZones,
      level,
      injuryProfile,
      type: 'any',
      preferEquipment: equipment.slice(0, 3),
      preferBB: true,
      favoriteIds,
      excludeIds,
      avoidAxialLoad,
    }).filter((e) => !primaryIds.includes(e.id));
    return [...primary, ...secondary].slice(0, count);
  } catch (e) {
    return (pool as Exercise[])
      .filter((ex) => !avoidAxialLoad || !isAxialLoadExercise(ex as any))
      .slice(0, count)
      .map((e) => ({ ...(e as any), selectionScore: 0, rationale: [] }) as SelectedExercise);
  }
}

const GROUP_WORKMAX: Record<string, number> = {
  chest: 90,
  back: 110,
  legs: 130,
  shoulders: 55,
  arms: 35,
  core: 20,
};
function defaultWorkMax(): Record<string, number> {
  return { ...GROUP_WORKMAX };
}

/** Полноценная авто-сборка ББ-плана через buildBBPlan (BB-auto-движок). BB-цели Schoenfeld/Helms: mass/hypertrophy/cut/recomp/maintenance/strength_mass */
export function autodraftBBPlan(opts: AutoDraftOptions): BBPlan {
  const raw = (BB_GOALS_CANON as readonly string[]).includes(opts.goal as any) ? opts.goal : 'hypertrophy';
  const goal = toBBGoal(raw) as BBGoal;
  // Проход 17: режим — одно правило (пептиды MGF/IGF-1 не «курс»). Раньше
  // autodraft передавал в билдер только флаг onCourse, и пептиды/дозы терялись.
  const volumeRegime = volumeRegimeOf({ peds: opts.peds, pedDoses: opts.pedDoses, onCourse: opts.onCourse });
  const onCourse = volumeRegime === 'course';
  const patternId =
    opts.splitPattern ??
    (() => {
      try {
        const best = selectBestBBSplit({
          goal,
          level: opts.level,
          daysPerWeek: opts.daysPerWeek,
          weakPoints: opts.weakPoints,
          mode: onCourse ? 'on_course' : 'natural',
          sex: opts.sex,
          focusGroup: opts.focusGroup,
        });
        return (
          best?.pattern.id ?? (opts.daysPerWeek <= 3 ? 'fullbody_3' : opts.daysPerWeek <= 4 ? 'upper_lower_4' : 'ppl_6')
        );
      } catch {
        return opts.daysPerWeek <= 3 ? 'fullbody_3' : opts.daysPerWeek <= 4 ? 'upper_lower_4' : 'ppl_6';
      }
    })();
  const injuries: Injury[] = (opts.injuries ?? []).map((inj) => ({
    muscle: inj.muscle,
    from: inj.from ?? localIsoDate(),
    to: inj.to,
    weightPct: inj.weightPct,
    volumePct: inj.volumePct,
    repsCap: inj.repsCap,
    exclude: inj.exclude,
  }));
  const requestedWeeks = Math.max(1, Math.min(opts.weeks, 52));
  const buildWeeks = Math.min(requestedWeeks, 16);
  const input: BBBuilderInput = {
    patternId,
    level: opts.level,
    goal,
    weeks: buildWeeks,
    workMax: opts.workMax ?? defaultWorkMax(),
    weakPoints: opts.weakPoints ?? [],
    focusGroup: opts.focusGroup,
    specialization: opts.specialization,
    equipment: opts.equipment ?? [],
    volumeGoal: opts.volumeGoal ?? 'mav',
    avoidAxialLoad: opts.avoidAxialLoad ?? false,
    favoriteExercises: opts.favoriteExercises ?? [],
    excludedExercises: opts.excludedExercises ?? [],
    injuries,
    intensityTechnique: opts.intensityTechnique,
    autoDeload: opts.autoDeload,
    deloadType: opts.deloadType,
    loadStrategy: opts.loadStrategy,
    sex: opts.sex,
    planStartWeek: opts.planStartWeek,
    courseIntensity: (opts.courseIntensity ?? 'moderate') as CourseIntensity,
    trainingFocus: opts.trainingFocus,
    bodyFat: opts.bodyFat,
    leanMass: opts.leanMass,
    hrvMs: opts.hrvMs,
    sleepHours: opts.sleepHours,
    stressLevel: opts.stressLevel,
    labMrvMultiplier: opts.labMrvMultiplier,
    eccentricMult: opts.eccentricMult,
    calorieSurplus: opts.calorieSurplus,
    proteinPerKg: opts.proteinPerKg,
    // Проход 17: билдер получает классы препаратов и явный режим — сам решает тир.
    peds: opts.peds,
    pedDoses: opts.pedDoses,
    onCourse: opts.onCourse,
  };
  let pedAdapt: PEDAdaptation | undefined;
  // PED-адаптация строится из РЕАЛЬНЫХ препаратов; флаг onCourse без списка
  // сохраняет прежний контракт «AAS по умолчанию».
  const pedsForAdapt = (opts.peds && opts.peds.length > 0 ? opts.peds : onCourse ? ['AAS'] : []) as PED[];
  if (pedsForAdapt.length > 0) {
    pedAdapt = adaptForPEDs(
      pedsForAdapt,
      defaultWorkMax(),
      opts.pedDoses,
      (opts.courseIntensity ?? 'moderate') as CourseIntensity,
    );
  }
  try {
    const plan = buildBBPlan(input, pedAdapt);
    // Циклическое расширение для >16 нед (без молчаливой обрезки) — +0.5%/нед прогрессия, deload без прогрессии
    if (requestedWeeks > buildWeeks && plan.weeks && plan.weeks.length === buildWeeks) {
      // Снимок базового цикла до push: base не должен алиасить мутируемый plan.weeks,
      // иначе индекс (w-1) % base.length меняется после каждого добавления и все
      // недели >16 копируют неделю 1 (теряя цикл фаз/делодов).
      const base = plan.weeks.slice();
      for (let w = buildWeeks + 1; w <= requestedWeeks; w++) {
        const src = base[(w - 1) % base.length];
        if (!src) continue;
        const isDeload = !!(src as any).deload || (src as any).phase === 'deload';
        const factor = isDeload ? 1 : Math.pow(1.005, w - 1);
        const cloned: any = {
          ...src,
          week: w,
          sessions: (src.sessions as any[]).map((s: any) => ({
            ...s,
            exercises: (s.exercises as any[]).map((e: any) => ({
              ...e,
              workSets: (e.workSets as any[])?.map((ws: any) => ({
                ...ws,
                weight: typeof ws.weight === 'number' ? Math.round(ws.weight * factor * 10) / 10 : ws.weight,
              })),
              warmupSets: (e.warmupSets as any[])?.map((ws: any) => ({
                ...ws,
                weight: typeof ws.weight === 'number' ? Math.round(ws.weight * factor * 10) / 10 : ws.weight,
              })),
            })),
          })),
        };
        plan.weeks.push(cloned);
      }
    }
    return plan;
  } catch (e) {
    throw new Error(
      `autodraftBBPlan: не удалось собрать план (${opts.level}/${opts.daysPerWeek}d/${opts.weeks}w): ${(e as Error)?.message ?? e}`,
    );
  }
}

/** Конвертирует BBPlan → UserProgram через program-store. */
export function buildUserProgramFromBB(
  title: string,
  bbPlan: BBPlan,
  opts: AutoDraftOptions,
): { meta: UserProgram['meta']; bb: BBProgramBody } {
  const sourceProg: any = { meta: { title: '', goal: opts.goal, level: opts.level }, weeks: bbPlan.weeks };
  const wp = createFromBuild(bbPlan, {
    title,
    goal: opts.goal,
    level: opts.level,
    weakPoints: opts.weakPoints,
    equipment: opts.equipment,
    originalProgram: sourceProg,
  });
  return { meta: wp.meta, bb: wp.bb! };
}
