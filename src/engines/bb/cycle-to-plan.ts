/**
 * cycle-to-plan.ts — конвертер SRCycleTemplate (BB-цикл) → BBPlan.
 *
 * Позволяет BbAutoConstructor и TrainingConstructor использовать
 * готовые ПРОФ-циклы с конкретными упражнениями вместо generic-генерации.
 */
import type {
  SRCycleTemplate,
  SRDaySpec,
  SRExerciseSpec,
  SRSetSpec,
  SRDirection,
  SRLevel,
  SRPeriod,
} from '../../data/lms-cycles/lms-types';
import { ruCount, RU_SETS } from '../ru-plural';
import type { BBPlan, BBWeek, BBSession, BBExercise, BBSet } from './bb-builder.engine';
import type { BBPhase } from './bb-types';
import { femalePosteriorBoost, mastersAdjust } from './bb-demographics';
import {
  getBBVolumeLandmarks,
  isWeak,
  abDominantPattern,
  normalizeWeekMrv,
  WEAK_TO_MUSCLE,
  applyPreExhaustLoadsToPlan,
  applyLateMethodologyEnforcement,
  enforceMaxSessionMinutes,
  resolveBBPhaseConfig,
} from './bb-builder.engine';
import { isMobilityRestricted, resolveInjurySyndromeFilters } from './bb-mobility.engine';
import { syncBBPlanSetShape } from './bb-validator.engine';
import { aggregateBBVolume, perExerciseCap, exerciseVolumeContributions, BB_MRV_TOLERANCE } from './bb-volume.engine';
import {
  buildBBVolumeTarget,
  computeMrvMult,
  regimeMrvMultFor,
  weeklyCapFor,
  perSessionMuscleCap,
  type BBVolumeTarget,
} from './bb-volume.engine';
import { isRearDeltExercise } from './bb-builder.engine';
import { buildExerciseInstructions, formatExerciseInstructions } from './bb-exercise-instructions.engine';
import { PCT_FOR_RIR } from '../rir-table';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { localIsoDate } from '../../core/local-date';
import { getAllVolumeLandmarks } from '../volume-landmarks.engine';
import { sessionLimitsFor as centralizedSessionLimits } from './bb-volume.engine';
import { adaptForPEDs, computeAASEquivDose, type PED, type CourseIntensity } from './bb-ped-adaptation.engine';
import { volumeRegimeOf, type VolumeRegime } from './bb-ped-profile';
import { applyDUPOverlay, type DUPMode } from './bb-dup.engine';
import { recommendPEDMethodology } from './bb-ped-methodology.engine';
import { applyRehabToPlan, rehabNotes, tonnageProgression } from './bb-recovery.engine';
import { getVolumeWaveFactor } from '../periodization';
import { applyRecoveryRelief } from './bb-recovery-relief.engine';
import { applyPlateRoundingToPlan } from './bb-plates.engine';
import { normalizeEquipmentIds } from './bb-equipment';
import { applyBfrPattern } from './bb-rep-schemes.engine';
import { reconcileSchemeComments } from './bb-scheme-comment-reconcile';
import { mergeWearableIntoRecovery, type WearableDaily } from './bb-wearable.engine';
import { getExcludedMuscles, getGradedInjuries, type Injury } from '../manual-plan-builder';
import {
  applyPostPhaseProcessing,
  applyDeloadToWeek,
  resolveDeloadProtocol,
  type LoadStrategy,
  type IntensityTechnique,
  type DeloadType,
} from './bb-autocoach.engine';
import type { TempoProfile } from './bb-tempo-rest';
import { tempoFor } from './bb-tempo-rest';
import { bbVbtRecommendation } from './bb-vbt.engine';
import { applySupersetPairsToSession, estimateSessionTimeWithSupersets } from './bb-fatigue.engine';
import {
  tidySessionExercises,
  SESSION_TIDY_RATIONALE,
  isIsolationByName,
  type SessionMethodology,
} from './bb-session-order.engine';
import { isAxialLoadExercise } from '../exercise-selector.engine';
import { trueMuscleOf, derivePattern } from '../movement-pattern';
import { loadSRPESessions } from '../pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../pro/training-load.engine';
import type { FullProgram, ProgramWeek, ProgramDay } from '../../engines/complete-program-library.engine';
import type { BBTrainingFocus } from './bb-goal-types';
import { FOCUS_RIR_TABLE } from './bb-goal-types';
import { finalizeBBPlan, reconcileVolumeTargets, type BBFinalizeOptions } from './bb-finalize.engine';
import { refreshBBPlanSnapshots } from './bb-plan-snapshot.engine';
import { buildBBPlanReport } from './bb-report.engine';
import { computeBBRecoveryMultiplier, computeBBNutritionMultiplier, normalizeBBMuscle } from './bb-volume.engine';
import {
  applyFeedbackToBuild,
  autoReplaceOnPlateau,
  applyDiaryVolumeCorrection,
} from './bb-progression-feedback.engine';
import { loadSessions as loadWorkoutSessions } from '../workout-logger.engine';
import { extractMesocycleProgression, applyWeightProgression } from './bb-mesocycle-progression.engine';
import {
  resolveSpecialization,
  specializationVolumeFactor,
  specializationMrvFactor,
  isSpecializationWeak,
  isSpecializationFocus,
  buildSpecializationSchedule,
  specResForWeekSchedule,
  tradeoffForWeek,
  specializationScheduleText,
  type SpecializationBlock,
} from './bb-specialization.engine';
import { applyTradeoffToPlan } from './bb-tradeoff.engine';
import { isMEVCalibrationComplete, loadMEVCalibration, personalLandmarksFor } from './bb-mev-calibration.engine';
import { bodyCompVolumeFactor, bodyCompStrategyNote } from './bb-bodycomp.engine';
import { cycleVolumeFactor } from './bb-cycle.engine';

/**
 * Вычислить ACWR из реальных sRPE-сессий пользователя (отдельная функция для cycle/program mode).
 * В cycle/program mode нет своего ACWR-расчёта в bb-builder.engine (computeAcwr приватный);
 * дублируем логику здесь, чтобы MODE 2 (cycle/program) тоже учитывал PED-логику первого режима
 * (autoDeload по ACWR).
 */
function computeAcwrCyclePlan(): { ratio: number; zone: 'undertrained' | 'optimal' | 'caution' | 'dangerous' } {
  try {
    const sessions = loadSRPESessions();
    if (!sessions || sessions.length < 2) return { ratio: 1, zone: 'optimal' };
    const daily = toDailyLoads(sessions as any);
    const r = acuteChronicRatio(daily);
    if (!r || !isFinite(r.ratio) || (r as any).lowBase) return { ratio: 1, zone: 'optimal' };
    const zone = r.ratio < 0.8 ? 'undertrained' : r.ratio <= 1.3 ? 'optimal' : r.ratio <= 1.5 ? 'caution' : 'dangerous';
    return { ratio: r.ratio, zone };
  } catch {
    return { ratio: 1, zone: 'optimal' };
  }
}

function addDaysISO(from: string, days: number): string {
  const d = new Date(from + 'T00:00:00');
  // Проход 200: неразборная дата — сегодняшний календарный день, не UTC-день.
  if (isNaN(d.getTime())) return localIsoDate();
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/**
 * Личный MEV (калибровка шага 1) → лендмарки цикла/программы: персональные
 * значения перекрывают популяционные по мышцам с завершённой калибровкой.
 * Без калибровки возвращается исходный объект (байт-в-байт).
 * Ранее «🧪 Личный MEV» работал только в генерик-сплите.
 */
function withMEVCalibration<T extends { mev: number; mav: number; mrv: number }>(
  level: string,
  base: Record<string, T>,
): Record<string, T> {
  try {
    const cal = loadMEVCalibration();
    if (!isMEVCalibrationComplete(cal)) return base;
    return Object.fromEntries(
      Object.entries(base).map(([m, v]) => [m, (personalLandmarksFor(level, m, 7, cal) ?? v) as T]),
    );
  } catch {
    return base;
  }
}

export type BBVolumeGoal = 'mev' | 'mav' | 'mrv';

/**
 * Конвертер программы из библиотеки (FullProgram) → SRCycleTemplate.
 * Позволяет загружать программы (Starting Strength, 5/3/1, PPL, Arnold, и др.)
 * в ББ-авто как цикл — с применением всех PRO-фич (PED-дозы, intensity, deload, и т.д.).
 */
export function programToCycleTemplate(program: FullProgram): SRCycleTemplate {
  const goalToDirection: Record<string, SRDirection> = {
    strength: 'powerlifting',
    hypertrophy: 'bodybuilding',
    powerlifting: 'powerlifting',
    bodybuilding: 'bodybuilding',
    athletic: 'bodybuilding',
    rehab: 'bodybuilding',
    peaking: 'powerlifting',
  };
  const levelToSRLevel: Record<string, SRLevel> = {
    beginner: 'novice',
    intermediate: 'intermediate',
    advanced: 'KMS-MS',
  };
  const goalToPeriod: Record<string, SRPeriod> = {
    strength: 'strength',
    hypertrophy: 'mass',
    powerlifting: 'strength',
    bodybuilding: 'mass',
    athletic: 'mixed',
    rehab: 'mixed',
    peaking: 'peak',
  };

  // Берём неделю 1 как шаблон ротации
  const week1 = program.weeks[0];
  const deloadWeeks = program.weeks.filter((w) => w.deload).map((w) => w.week);

  // Конвертировать день программы → SRDaySpec с BB-фильтрацией и дедупликацией
  const days: SRDaySpec[] = week1.days.map((day) => {
    const seenNames = new Set<string>(); // дедупликация по имени
    const exercises: SRExerciseSpec[] = [];
    for (const ex of day.exercises) {
      // BB-фильтр: заменить ПЛ/олимпийские на ББ-альтернативы
      const muscle = muscleGroupFromExName(ex.name, EXERCISE_CATALOG);
      const bbRep = replacePLForBB(ex.name, exGroupForPLMap(muscle));
      if (!bbRep) continue; // пропустить ПЛ/мусор без ББ-аналога
      // Дедупликация: если упражнение уже есть в дне — пропустить
      if (seenNames.has(bbRep.name)) continue;
      seenNames.add(bbRep.name);
      // Проверка trueMuscleOf — пропустить если null (hinge/carry/junk)
      const cat = EXERCISE_CATALOG.find((e) => e.name === bbRep.name);
      if (cat && trueMuscleOf(cat) === null) continue;

      const reps = parseInt(String(ex.reps)) || 10;
      const rir = ex.rir ?? 2;
      const pct = PCT_FOR_RIR[rir] ?? 0.72;
      const group = muscleGroupFromExName(bbRep.name, EXERCISE_CATALOG);
      const spec: SRExerciseSpec = {
        name: bbRep.name,
        group:
          group === 'chest'
            ? 'Грудь'
            : group === 'back'
              ? 'Спина'
              : group === 'shoulders'
                ? 'Плечи'
                : group === 'quads' || group === 'hamstrings' || group === 'glutes' || group === 'calves'
                  ? 'Ноги'
                  : group === 'biceps' || group === 'triceps' || group === 'forearms'
                    ? 'Руки'
                    : group === 'abs' || group === 'core'
                      ? 'Кор'
                      : 'Грудь',
        coef: 1.0,
        mnosz: 1,
        load: rir <= 1 ? 'Тяжелая' : rir <= 3 ? 'Средняя' : 'Легкая',
        sets: [{ pct, reps, sets: ex.sets, rir }] as SRSetSpec[],
      };
      exercises.push(spec);
    }
    return { exercises };
  });

  return {
    meta: {
      id: 'prog_' + program.id,
      title: program.name,
      direction: goalToDirection[program.goal] || 'bodybuilding',
      level: levelToSRLevel[program.level] || 'intermediate',
      period: goalToPeriod[program.goal] || 'mass',
      sessionsPerWeek: program.daysPerWeek,
      weeks: program.durationWeeks,
      correctionPct: 0.005,
      description: program.description,
      howItWorks: `Программа «${program.name}» (${program.author}). ${program.progressionModel}. ${program.deloadProtocol}.`,
      conditions: program.warnings || [],
      tags: ['program'],
      targetFocus: 'mixed',
      deloadWeeks: deloadWeeks.length > 0 ? deloadWeeks : undefined,
      rirProgression: { start: 3, end: 1 },
    },
    week1: days,
  };
}

// ──────────────────────────────────────────────────────────────────────
// Конвертер: SRCycleTemplate → FullProgram
// Использует week1 + meta для генерации всех недель с прогрессией RIR/нагрузки.
// ──────────────────────────────────────────────────────────────────────

/**
 * Предписанные цели объёма для циклового пути (паритет с generic buildBBPlan).
 *
 * Цель = MAV(или MEV/MRV) × цель × режим(PED ×2) × лаб × объёмный режим — как в
 * билдере. MRV-кап цели масштабируется режимом (PED): иначе спина упиралась в
 * «сырой» MRV 32 вместо 32×режим≈60 и недобирала (про+фарма: 14/нед против 43).
 */
/**
 * Композитные ключи, объём которых НЕ измеряется под этим же именем:
 *  • `shoulders` — aggregateBBVolume раскладывает плечи по головкам
 *    (delt_front/mid/rear), сам ключ shoulders получает только косвенный вклад;
 *  • `arms` / `legs` — агрегаты (biceps+triceps / quads+hamstrings).
 * Цель по такому ключу недостижима «по определению»: expansion давил одно
 * упражнение плеча до perExerciseCap (10 сетов на жим/facepull) в погоне за
 * фантомной целью 48 при фактическом 0 direct — и в отчёте всплывал ложный
 * дефицит 100%. Пер-головковые/пер-мышечные цели уже строятся отдельно.
 */
const COMPOSITE_TARGET_KEYS: ReadonlySet<string> = new Set(['shoulders', 'arms', 'legs', 'core', 'delts']);

/** Метки назначенных объёмных схем (FST-7/GVT/8×8/Gironda): «1 слот с
 *  мини-сетами» / назначенный протокол — не объект произвольного среза в
 *  MRV-триме (иначе финишер FST-7 7-сетов ужимался до perExerciseCap). */
const SCHEME_MARK_RE = /FST-7|GVT|8×8|Gironda/i;

/** Прямой вклад упражнения в мышцу (с учётом разбиения плеч по головкам). */
function isDirectContributor(e: any, muscle: string): boolean {
  try {
    return exerciseVolumeContributions(e).some((c: any) => c.source === 'direct' && c.muscle === muscle);
  } catch {
    return e.muscle === muscle;
  }
}

/**
 * Единый gate объёмных схем (FST-7 / GVT 10×10 / Gironda 8×8) для cycle/program
 * путей в полном паритете с `buildBBPlan`:
 * - FST-7: только enhanced без joint-guard и соло-инсулина;
 * - GVT / Gironda: классические высокообъёмные протоколы с уровня advanced+.
 */
function resolveCycleVolumeScheme(
  rawScheme: string | undefined,
  opts: {
    mode: string;
    level: string;
    jointGuard: boolean;
    soloInsulin: boolean;
    rationale?: string[];
  },
): 'standard' | 'gvt' | 'fst7' | 'gironda' {
  const scheme = (rawScheme || 'standard') as 'standard' | 'gvt' | 'fst7' | 'gironda';
  if (opts.mode === 'faithful' || scheme === 'standard') return 'standard';
  if (scheme === 'fst7') {
    if (opts.level !== 'enhanced' || opts.jointGuard || opts.soloInsulin) {
      opts.rationale?.push('⛔ FST-7 7-in-1: оставлен в standard (faithful/уровень/joint-guard/соло-инсулин).');
      return 'standard';
    }
    return 'fst7';
  }
  if (scheme === 'gvt' || scheme === 'gironda') {
    if ((opts.level !== 'advanced' && opts.level !== 'enhanced') || opts.jointGuard) {
      const label = scheme === 'gvt' ? 'GVT 10×10' : 'Gironda 8×8';
      opts.rationale?.push(
        `⛔ ${label}: классическая схема высокой плотности доступна с уровня advanced/enhanced без joint-guard (уровень ${opts.level}). Схема: standard.`,
      );
      return 'standard';
    }
    return scheme;
  }
  return scheme;
}

function buildCycleVolumeTargets(
  allLandmarks: Record<string, { mev: number; mav: number; mrv: number } | undefined>,
  opts: {
    level?: string;
    trainingYears?: number;
    onCourse?: boolean;
    peds?: string[];
    courseIntensity?: string;
    goal?: string;
    volumeGoal?: 'mev' | 'mav' | 'mrv';
    labMrvMultiplier?: number;
    nutritionRecoveryMult?: number;
    trainingVolumeMode?: string;
    muscleFrequency?: Record<string, number>;
    /** Дозо-зависимый MRV-множитель (adaptForPEDs.combinedMrvMultiplier). Без него
     *  цель считалась плоским ×2.0 и превышала честный кап (chest 56 > MRV 50,
     *  calves 52 > 47) — цель становилась недостижимой. */
    doseAwareMrv?: number;
    /** Проход 17: режим объёма (пептиды/курс/натурал) — выше флага onCourse. */
    volumeRegime?: VolumeRegime;
  },
): Record<string, BBVolumeTarget> {
  const regimeMult = computeMrvMult({
    onCourse: opts.onCourse,
    peds: opts.peds,
    courseIntensity: opts.courseIntensity,
    doseAwareMrv: opts.doseAwareMrv,
    volumeRegime: opts.volumeRegime,
  });
  const goal = opts.volumeGoal || 'mav';
  const g = (opts.goal || 'mass').toLowerCase();
  const goalMult =
    g === 'cut'
      ? 0.72
      : g === 'recomp'
        ? 0.92
        : g === 'maintenance'
          ? 0.8
          : g === 'mass'
            ? 1.05
            : g === 'strength_mass'
              ? 1.03
              : 1;
  const lvl = String(opts.level ?? 'intermediate');
  const highBoost =
    opts.trainingVolumeMode === 'high'
      ? lvl === 'enhanced' && (opts.trainingYears ?? 0) >= 6
        ? 1.35
        : lvl === 'enhanced'
          ? 1.3
          : 1.25
      : 1;
  const out: Record<string, BBVolumeTarget> = {};
  for (const [m, lm] of Object.entries(allLandmarks)) {
    if (!lm?.mrv) continue;
    // Композитные ключи — фантомные цели (см. COMPOSITE_TARGET_KEYS): объём
    // мышцы измеряется по каноническим ключам, а не по агрегату.
    if (COMPOSITE_TARGET_KEYS.has(String(m).toLowerCase())) continue;
    const freq = Math.max(1, Math.round(opts.muscleFrequency?.[m] || 1));
    // Цель ПО МЫШЦЕ и ЧАСТОТЕ: недельный рецепт = min(якорь владельца,
    // per-session-кап × число сессий/нед). Спина про+фарма: per-session 30 × 2 = 60
    // (32/сессию заявка) — а не MAV×2=42, что душило её. Для 1×/нед мышцы цель
    // ниже (per-session × 1) — учитываем разницу сессий.
    const weeklyAnchor = weeklyCapFor({
      muscle: m,
      level: lvl,
      trainingYears: opts.trainingYears,
      onCourse: opts.onCourse,
      courseIntensity: opts.courseIntensity,
      doseAwareMrv: opts.doseAwareMrv,
      volumeRegime: opts.volumeRegime,
    });
    const perSess = perSessionMuscleCap({
      level: lvl,
      trainingYears: opts.trainingYears,
      onCourse: opts.onCourse,
      muscle: m,
    });
    let v = Math.min(weeklyAnchor, perSess * freq);
    // Естественный пол: не ниже MAV (иначе мышца не растёт), и не ниже заданной цели.
    const base = goal === 'mev' ? lm.mev : goal === 'mrv' ? lm.mrv : lm.mav;
    const naturalBase = Math.round(base * goalMult);
    if (v < naturalBase) v = naturalBase;
    v = Math.round(v * (opts.labMrvMultiplier ?? 1));
    v = Math.round(v * highBoost);
    const nrMult = opts.nutritionRecoveryMult ?? 1;
    if (Math.abs(nrMult - 1) > 1e-4) {
      v = Math.max(2, Math.round(v * nrMult));
    }
    // Кап цели — MRV, масштабированный режимом (PED) и факторами питания/восстановления.
    const scaledLm = {
      mev: lm.mev,
      mav: lm.mav,
      mrv: Math.max(lm.mrv, Math.round(lm.mrv * regimeMult * nrMult)),
    };
    out[m] = buildBBVolumeTarget({
      muscle: m,
      frequency: freq,
      landmarks: scaledLm,
      rotationSets: v,
      volumeGoal: goal,
    });
  }
  return out;
}

/**
 * Прямое расширение объёма до предписанных целей (цикловой путь).
 * Финализаторный MEV-repair имеет гейты, из-за которых спина/руки не добирают
 * до цели. Этот проход ПОСЛЕ финализатора поднимает прямой объём каждой мышцы
 * до targetSets, распределяя сеты по её упражнениям (наименьшие первыми), в
 * пределах perExerciseCap и лимита сессии. Guard «не навреди»: если сет перелил
 * ЛЮБУЮ мышцу за её (PED-масштабированный) кап — откат. Не трогает deload/taper/prep.
 */
function expandPlanToTargets(
  plan: BBPlan,
  targets: Record<string, BBVolumeTarget>,
  opts: {
    level?: string;
    trainingYears?: number;
    onCourse?: boolean;
    maxWorkingSets?: number;
    caps?: Record<string, number>;
  },
): void {
  const yrs = opts.trainingYears ?? 0;
  const onCourse = !!opts.onCourse;
  const caps = opts.caps || {};
  for (const week of plan.weeks) {
    const w = week as any;
    if (
      w.phase === 'deload' ||
      w.deload === true ||
      w.taperApplied === true ||
      w.taper === true ||
      w.prepProtocol ||
      w.contestPhase ||
      w.peakWeek
    )
      continue;
    let weekEff: Record<string, number> = {};
    const recompute = () => {
      const v = aggregateBBVolume(week.sessions) as any;
      weekEff = {};
      for (const [m, x] of Object.entries(v)) weekEff[m] = (x as any).effectiveSets || 0;
    };
    recompute();
    for (const [muscle, target] of Object.entries(targets)) {
      const t = Number(target?.targetSets) || 0;
      if (t <= 0) continue;
      if ((weekEff[muscle] || 0) >= t) continue;
      const exs = week.sessions.flatMap((s) =>
        s.exercises.filter(
          (e) => !(e as any).warmupActivator && e.muscle === muscle && !/FST-7/.test(String((e as any).comment || '')),
        ),
      );
      if (!exs.length) continue;
      // Адекватность (аудит 2026-10): потолок ОДНОГО упражнения — perExerciseCap
      // (10 big / 8 прочие на курсе 6+; 5–8 legacy), а не per-session-цель.
      // Раньше cap = max(perExerciseCap, perSessGoal) позволял 20–28 сетов на
      // одно упражнение (calves/подтягивания/жимы) — цикл выглядел неадекватно.
      // Недельная цель распределяется ПО СЕССИЯМ: каждое упражнение растёт до
      // perExerciseCap, а сессия — до ceil(цель / число сессий мышцы), не выше
      // канона perSessionMuscleCap. Если всё на капе — добор остаётся дефицитом
      // (финализатор при expandAllMuscles добавляет упражнение ёмкости).
      const exCap = perExerciseCap(opts.level, muscle, yrs, onCourse);
      const sessList = week.sessions.filter((s) =>
        s.exercises.some((e) => !(e as any).warmupActivator && e.muscle === muscle),
      );
      const perSessGoal = Math.max(
        2,
        Math.min(
          perSessionMuscleCap({ muscle, level: opts.level, trainingYears: yrs, onCourse }),
          Math.ceil(t / Math.max(1, sessList.length)),
        ),
      );
      const sessSetsOf = (s: any) =>
        s.exercises.filter((x: any) => !(x as any).warmupActivator).reduce((a: number, x: any) => a + (x.sets || 0), 0);
      const sessMuscleSetsOf = (s: any) =>
        s.exercises
          .filter((x: any) => !(x as any).warmupActivator && x.muscle === muscle)
          .reduce((a: number, x: any) => a + (x.sets || 0), 0);
      let guard = 0;
      while ((weekEff[muscle] || 0) < t && guard++ < 300) {
        // Кандидат — самое мелкое упражнение мышцы, у которого есть ЗАПАС:
        // сессия ниже лимита сетов и ниже пер-сессионной цели мышцы. Полная
        // сессия больше НЕ обрывает добор для остальных сессий недели (было
        // 49+9: одна сессия надувалась, вторая стояла).
        const cand = exs
          .filter((e) => (e.sets || 0) < exCap)
          .filter((e) => {
            const s = week.sessions.find((ss) => ss.exercises.includes(e));
            if (!s) return false;
            if (opts.maxWorkingSets && sessSetsOf(s) >= opts.maxWorkingSets) return false;
            return sessMuscleSetsOf(s) < perSessGoal;
          })
          .sort((a, b) => (a.sets || 0) - (b.sets || 0) || String(a.name).localeCompare(String(b.name)))[0];
        if (!cand) break;
        const s = week.sessions.find((ss) => ss.exercises.includes(cand));
        if (!s) break;
        const sample = cand.workSets?.[cand.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
        // Мышцы, которых касается ДОБАВЛЯЕМОЕ упражнение (direct + indirect):
        // guard проверяет ТОЛЬКО их — пред-перелив несвязанной мышцы (напр.
        // трицепс от жимов) не должен блокировать добор спины.
        let contribMuscles: string[] = [muscle];
        try {
          const cs = exerciseVolumeContributions(cand as any) as any[];
          if (cs.length) contribMuscles = cs.map((c: any) => c.muscle);
        } catch {
          /* fallback */
        }
        // Стартовый effective затрагиваемых мышц — guard ловит только НОВОЕ
        // пересечение капа. Если мышца уже была выше капа (перелив финализатора
        // при expandAllMuscles, напр. трицепс 34.1 при капе 34), это НЕ причина
        // блокировать добор спины: финальный кап-трим недели всё равно приведёт
        // её к капу. Раньше пред-перелив навсегда останавливал расширение (W3+
        // спины: STOP=over-cap triceps → спина 0 сетов).
        const beforeEff: Record<string, number> = {};
        for (const mm of contribMuscles) beforeEff[mm] = weekEff[mm] || 0;
        cand.workSets.push({ ...sample });
        cand.sets = (cand.sets || 0) + 1;
        recompute();
        const overM = contribMuscles.find((mm) => {
          const c = caps[mm];
          if (!c) return false;
          return (weekEff[mm] || 0) > c && beforeEff[mm] <= c;
        });
        if (overM) {
          cand.sets -= 1;
          cand.workSets.pop();
          recompute();
          break;
        }
      }
    }
    // PRO+ФАРМА (требование владельца): тяговая сессия добивает СПИНУ до
    // per-session канона (60/нед ÷ 2 стимула = 30) за счёт прочих мышц дня.
    // Бюджет сессии НЕ поднимаем (maxWorkingSets — канон владельца): если
    // свободного бюджета нет — сеты переносятся от не-спинных доноров дня
    // (сеты > 2), суммарный объём сессии неизменен; недельные MRV-капы —
    // только потолки, перенос их не нарушает. Гейт: enhanced на курсе.
    if (onCourse && String(opts.level || '') === 'enhanced' && targets?.back) {
      const backWeekly = Number(targets.back.targetSets) || 0;
      const backSessions = week.sessions.filter((s) =>
        s.exercises.some((e) => !(e as any).warmupActivator && e.muscle === 'back'),
      );
      if (backWeekly > 0 && backSessions.length > 0) {
        const perSessCanon = perSessionMuscleCap({ muscle: 'back', level: opts.level, trainingYears: yrs, onCourse });
        const perSessGoal = Math.max(2, Math.min(perSessCanon, Math.ceil(backWeekly / backSessions.length)));
        const exCap = perExerciseCap(opts.level, 'back', yrs, onCourse);
        const backExsOf = (s: any) =>
          s.exercises.filter(
            (e: any) =>
              !(e as any).warmupActivator && e.muscle === 'back' && !/FST-7/.test(String((e as any).comment || '')),
          );
        const setsOf = (arr: any[]) => arr.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        const pickSmallestBack = (s: any) =>
          backExsOf(s)
            .filter((e: any) => (e.sets || 0) < exCap)
            .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0) || String(a.name).localeCompare(String(b.name)))[0];
        const addSet = (e: any) => {
          const sample = e.workSets?.[e.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
          e.workSets.push({ ...sample });
          e.sets = (e.sets || 0) + 1;
        };
        for (const s of backSessions) {
          let backSets = setsOf(backExsOf(s));
          if (backSets >= perSessGoal) continue;
          // (1) свободный бюджет сессии — как раньше, но цель per-session.
          let sesSets = setsOf(s.exercises.filter((e: any) => !(e as any).warmupActivator));
          while (backSets < perSessGoal) {
            const cand = pickSmallestBack(s);
            if (!cand) break;
            if (opts.maxWorkingSets && sesSets >= opts.maxWorkingSets) break;
            addSet(cand);
            backSets++;
            sesSets++;
          }
          // (2) сессия на бюджете — перенос 1:1 от не-спинных доноров дня.
          if (backSets < perSessGoal) {
            const pickDonor = () =>
              s.exercises
                .filter(
                  (e: any) =>
                    !(e as any).warmupActivator &&
                    e.muscle !== 'back' &&
                    !/FST-7/.test(String((e as any).comment || '')) &&
                    (e.sets || 0) > 2,
                )
                .sort(
                  (a: any, b: any) => (b.sets || 0) - (a.sets || 0) || String(a.name).localeCompare(String(b.name)),
                )[0];
            let guard = 0;
            while (backSets < perSessGoal && guard++ < 120) {
              const cand = pickSmallestBack(s);
              const donor = pickDonor();
              if (!cand || !donor) break;
              donor.sets -= 1;
              if (Array.isArray(donor.workSets) && donor.workSets.length > donor.sets)
                donor.workSets = donor.workSets.slice(0, donor.sets);
              addSet(cand);
              backSets++;
            }
          }
        }
      }
    }
    // Финальный кап-трим: мышца всё ещё выше капа (перелив от проходов
    // финализатора) — срезаем её сеты (accessory → любой).
    for (let g = 0; g < 60; g++) {
      recompute();
      const worst = Object.entries(weekEff).find(([m, e]) => {
        const c = caps[m];
        return !!c && e > c;
      });
      if (!worst) break;
      const [m] = worst;
      const pool = week.sessions
        .flatMap((s) =>
          s.exercises.filter(
            (e) =>
              !(e as any).warmupActivator &&
              e.muscle === m &&
              !(Number((e as any).schemeAssignedSets) > 0) &&
              !/FST-7/.test(String((e as any).comment || '')),
          ),
        )
        .filter((e) => (e.sets || 0) > 2)
        .sort(
          (a, b) => (a.role === 'primary' ? 1 : 0) - (b.role === 'primary' ? 1 : 0) || (b.sets || 0) - (a.sets || 0),
        );
      if (!pool.length) break;
      pool[0].sets -= 1;
      if (Array.isArray(pool[0].workSets) && pool[0].workSets.length > pool[0].sets)
        pool[0].workSets = pool[0].workSets.slice(0, pool[0].sets);
    }
    // Перелив КОСВЕННЫЙ (напр. трицепс от жимов) — режем упражнение с наибольшим
    // косвенным вкладом.
    for (let g = 0; g < 40; g++) {
      recompute();
      const worst = Object.entries(weekEff).find(([mm, e]) => {
        const c = caps[mm];
        return !!c && e > c;
      });
      if (!worst) break;
      const mm = worst[0];
      let best: any = null;
      let bestVal = 0;
      for (const s of week.sessions)
        for (const e of s.exercises) {
          if ((e as any).warmupActivator || (e.sets || 0) <= 2) continue;
          if (/FST-7/.test(String((e as any).comment || '')) || Number((e as any).schemeAssignedSets) > 0) continue;
          let val = 0;
          try {
            const contribs = exerciseVolumeContributions(e as any) as any[];
            const c = contribs.find((x: any) => x.muscle === mm);
            val = c ? (c.effectiveSets || 0) / Math.max(1, e.sets || 1) : 0;
          } catch {
            val = 0;
          }
          if (val > bestVal) {
            bestVal = val;
            best = e;
          }
        }
      if (!best) break;
      best.sets -= 1;
      if (Array.isArray(best.workSets) && best.workSets.length > best.sets)
        best.workSets = best.workSets.slice(0, best.sets);
    }
  }
  // Не требуем объём у мышц, которых в плане нет (ложный target_volume_deficit).
  const trained = new Set<string>();
  for (const w of plan.weeks)
    for (const s of w.sessions) for (const e of s.exercises) if (!(e as any).warmupActivator) trained.add(e.muscle);
  const vt: any = (plan as any).volumeTargets;
  if (vt) for (const m of Object.keys(vt)) if (!trained.has(m)) delete vt[m];
  // Честная реконсиляция цели (требование владельца 2026-10): targetSets и
  // сравнение — в ОДНОЙ метрике (effective, как expansion и валидатор). Если
  // план физически не набирает цель (сессионный бюджет 60, число движений
  // источника, perExerciseCap, кап) — цель переопределяется до достижимой с
  // причиной в rationale. Единый источник — reconcileVolumeTargets (паритет generic).
  if (vt) reconcileVolumeTargets(plan, { maxWorkingSets: opts.maxWorkingSets });
}

/** Канон владельца для спины: недельный кап не ниже weeklyCapFor (60/нед на
 *  курсе; 30/сессию при 2 стимулах) — тот же источник, что у цель-билдера
 *  (buildCycleVolumeTargets) и perSessionMuscleCap. Дозо-зависимая формула
 *  mrvByMuscle для полного стека даёт 49–57 — НИЖЕ канона, и target(60) > cap
 *  ломал добор: финальный трим резал спину обратно. Поднимаем ТОЛЬКО спину
 *  (её якорь 60 не достигается формулой; якоря ног формула уже перекрывает).
 *  Естественный путь (без курса) не тронут. */
function raiseBackCapToOwnerCanon(
  caps: Record<string, number>,
  opts: { level?: string; trainingYears?: number; onCourse?: boolean; courseIntensity?: string },
): void {
  if (!opts.onCourse) return;
  const canon = weeklyCapFor({
    muscle: 'back',
    level: opts.level,
    trainingYears: opts.trainingYears,
    onCourse: true,
    courseIntensity: opts.courseIntensity,
  });
  if (canon > (caps.back || 0)) caps.back = canon;
}

export function cycleTemplateToFullProgram(cycle: SRCycleTemplate): FullProgram {
  const { meta, week1, weeks: explicitWeeks } = cycle;
  const totalWeeks = meta.weeks || explicitWeeks?.length || week1?.length || 12;

  // Реверс level: novice→beginner, intermediate→intermediate, KMS-MS→advanced, elite→advanced
  const srToFullLevel: Record<string, FullProgram['level']> = {
    novice: 'beginner',
    intermediate: 'intermediate',
    'KMS-MS': 'advanced',
    elite: 'advanced',
  };
  const level = srToFullLevel[meta.level] || 'intermediate';

  // Направление программы (FullProgram.direction: 'strength' | 'bodybuilding' | 'both')
  const direction =
    meta.direction === 'powerlifting' ? 'strength' : meta.direction === 'bodybuilding' ? 'bodybuilding' : 'both';

  // Генерация всех недель на основе week1
  const generatedWeeks: ProgramWeek[] = [];

  // RIR-прогрессия: start→end по неделям (линейная интерполяция)
  const rirStart = meta.rirProgression?.start ?? 3;
  const rirEnd = meta.rirProgression?.end ?? 1;

  // Коррекция нагрузки в неделю (correctionPct)
  const correctionPct = meta.correctionPct ?? 0.005;

  // Недели разгрузки
  const deloadWeeks = new Set(meta.deloadWeeks || []);

  // Базовые недели из week1 (SRDaySpec[])
  const baseWeek1 = week1 || [];

  /**
   * Аудит Sep 2026 (качество цикла): источники описывают упражнение НЕСКОЛЬКИМИ
   * сетами-спеками (`sets: [{pct,reps,sets}, …]` — разминочный/лёгкий + рабочие),
   * а конвертер брал ТОЛЬКО первый спек и терял объём/проценты:
   *   bench `[{0.4,12,1},{0.6,10,4}]` → sets=1 @40% (в плане 2 сета на 40%).
   * Теперь: суммарные сеты сохраняются, схема `%×reps` уезжает в `notes`, где её
   * читает canonical `parseWorkSetSpecs` (та же нотация, что 5/3/1-схемы) →
   * каждый спек = свои work-сеты с честным % от ПМ (не мышечный fallback по RIR).
   * RIR недели/делод применяются к каждому спеку (как и было задумано умершим
   * `finalPct`).
   */
  const buildSrExercise = (srEx: SRExerciseSpec, weekRir: number, isDeload: boolean) => {
    const specs = srEx.sets && srEx.sets.length ? srEx.sets : [{ pct: 0.6, reps: 10, sets: 3 }];
    const totalSets = Math.max(1, specs.reduce((a, sp) => a + (sp.sets || 0), 0) || 3);
    const mainSpec = specs[specs.length - 1];
    const rirAdjustment = (3 - weekRir) * 0.025; // RIR 3→0%, 2→+2.5%, 1→+5%, 0→+7.5%
    const scheme = specs
      .map((sp) => {
        const adjustedPct = Math.min(0.95, (sp.pct ?? 0.6) + rirAdjustment);
        const finalPct = isDeload ? adjustedPct * 0.7 : adjustedPct;
        return `${Math.round(finalPct * 100)}%×${sp.reps ?? 10}`;
      })
      .join(', ');
    return {
      name: srEx.name,
      sets: totalSets,
      reps: String(mainSpec.reps ?? 10),
      rpe: Math.round(10 - weekRir), // RPE = 10 - RIR
      rir: weekRir,
      restSec: srEx.load === 'Тяжелая' ? 180 : srEx.load === 'Средняя' ? 120 : 90,
      notes: [srEx.load ? `Нагрузка: ${srEx.load}` : '', `${scheme} (от ПМ)`].filter(Boolean).join(' · '),
    };
  };

  for (let w = 1; w <= totalWeeks; w++) {
    const isDeload = deloadWeeks.has(w);
    // RIR для этой недели: линейно от start к end
    const rirProgress = totalWeeks > 1 ? (w - 1) / (totalWeeks - 1) : 0;
    const weekRir = Math.round(rirStart + (rirEnd - rirStart) * rirProgress);
    // Множитель нагрузки: 1 + correctionPct * (w-1), на разгрузке -50%
    const volumeMult = isDeload ? 0.5 : 1 + correctionPct * (w - 1);
    // Интенсивность: на разгрузке снижаем
    const intensityMult = isDeload ? 0.7 : 1.0;

    const days: ProgramDay[] = baseWeek1.map((srDay, dayIdx) => {
      const dayNum = dayIdx + 1;
      const dayName =
        ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'][dayIdx] ||
        `День ${dayIdx + 1}`;

      const exercises = srDay.exercises.map((srEx) => ({
        ...buildSrExercise(srEx, weekRir, isDeload),
        progression: w < totalWeeks ? `+${Math.round(correctionPct * 100)}% к весу след. неделю` : 'Финальная неделя',
      }));

      return {
        day: dayNum,
        name: `${dayName} (нед ${w})`,
        focus:
          srDay.exercises
            .map((e) => e.group)
            .filter(Boolean)
            .join(', ') || 'Полное тело',
        warmup: 'Общая разминка 5-10 мин + специфическая разминка',
        exercises,
        cooldown: 'Растяжение 5 мин',
      };
    });

    generatedWeeks.push({
      week: w,
      phase: isDeload
        ? 'deload'
        : w <= Math.ceil(totalWeeks * 0.3)
          ? 'accumulation'
          : w <= Math.ceil(totalWeeks * 0.7)
            ? 'intensification'
            : 'peaking',
      volumeMultiplier: volumeMult,
      intensityMultiplier: intensityMult,
      days,
      deload: isDeload,
    });
  }

  // Если есть explicit weeks — используем их дословно вместо сгенерированных из week1.
  // explicit weeks имеют ту же структуру что week1 (SRDaySpec[]), каждая неделя — свой набор дней.
  if (explicitWeeks && explicitWeeks.length > 0) {
    generatedWeeks.length = 0; // очищаем сгенерированные
    for (let w = 0; w < explicitWeeks.length; w++) {
      const weekNumber = w + 1;
      const isDeload = deloadWeeks.has(weekNumber);
      const srDays = explicitWeeks[w];
      // RIR для explicit-недели: берём из прогрессии если есть, иначе из meta
      const rirProgress = explicitWeeks.length > 1 ? w / (explicitWeeks.length - 1) : 0;
      const weekRir = Math.round(rirStart + (rirEnd - rirStart) * rirProgress);
      const volumeMult = isDeload ? 0.5 : 1.0; // explicit — без авто-прогрессии, уважаем источник
      const intensityMult = isDeload ? 0.7 : 1.0;

      const days: ProgramDay[] = srDays.map((srDay, dayIdx) => {
        const dayNum = dayIdx + 1;
        const dayName =
          ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'][dayIdx] ||
          `День ${dayIdx + 1}`;
        const exercises = srDay.exercises.map((srEx) => ({
          ...buildSrExercise(srEx, weekRir, isDeload),
          progression: `Неделя ${weekNumber} (explicit)`,
        }));
        return {
          day: dayNum,
          name: `${dayName} (нед ${weekNumber})`,
          focus:
            srDay.exercises
              .map((e) => e.group)
              .filter(Boolean)
              .join(', ') || 'Полное тело',
          warmup: 'Общая разминка 5-10 мин + специфическая разминка',
          exercises,
          cooldown: 'Растяжение 5 мин',
        };
      });

      generatedWeeks.push({
        week: weekNumber,
        phase: isDeload
          ? 'deload'
          : weekNumber <= Math.ceil(explicitWeeks.length * 0.3)
            ? 'accumulation'
            : weekNumber <= Math.ceil(explicitWeeks.length * 0.7)
              ? 'intensification'
              : 'peaking',
        volumeMultiplier: volumeMult,
        intensityMultiplier: intensityMult,
        days,
        deload: isDeload,
      });
    }
  }

  // FullProgram.goal: 'strength' | 'hypertrophy' | 'powerlifting' | 'bodybuilding' | 'athletic' | 'rehab' | 'peaking'
  const goalMap: Record<string, FullProgram['goal']> = {
    mass: 'hypertrophy',
    strength: 'strength',
    power: 'powerlifting',
    peaking: 'peaking',
    cut: 'bodybuilding',
    mixed: 'athletic',
  };
  const goal = goalMap[meta.period] || 'hypertrophy';

  // FullProgram.type is string, but use convention
  const typeStr = direction === 'strength' ? 'strength' : 'bodybuilding';

  return {
    id: meta.id,
    name: meta.title,
    author: 'LMS/PROF',
    type: typeStr,
    goal,
    direction,
    level,
    durationWeeks: totalWeeks,
    daysPerWeek: meta.sessionsPerWeek,
    sessionTimeMin: '90',
    description: meta.howItWorks || meta.description || '',
    targetAudience: meta.conditions?.join('; ') || '',
    equipmentNeeded: ['barbell', 'dumbbell', 'cable', 'machine'],
    weeks: generatedWeeks,
    progressionModel: `Linear +${Math.round(correctionPct * 100)}%/week, RIR ${rirStart}→${rirEnd}`,
    deloadProtocol: deloadWeeks.size > 0 ? `Deload weeks: ${Array.from(deloadWeeks).join(', ')}` : 'None',
    customization: [],
    warnings: [
      'Программа сгенерирована из ПРОФ-цикла LMS. Проверьте 1RM перед стартом.',
      'RIR-прогрессия рассчитана линейно. Настройте под себя при необходимости.',
    ],
    expectedResults: `Гипертрофия/сила за ${totalWeeks} недель. Целевой RIR ${rirEnd} на пике.`,
  };
}

export interface CycleToPlanInput {
  cycle: SRCycleTemplate;
  workMax: Record<string, number>;
  weakPoints?: string[];
  peds?: PED[];
  /** Дозы PED (мг/нед, МЕ/день, мкг) — dose-aware адаптация MRV. */
  pedDoses?: Record<string, number>;
  /** Интенсивность курса — доп. MRV boost (mild/moderate/heavy). */
  courseIntensity?: CourseIntensity;
  /** Явный флаг курса для course-aware per-exercise cap. */
  onCourse?: boolean;
  loadStrategy?: LoadStrategy;
  autoRegVolumeMult?: number;
  autoRegRirShift?: number;
  injuries?: Injury[];
  /** Техника интенсивности (rest_pause/drop_set/myo_reps/pause_rep/mechanical_drop/none). */
  intensityTechnique?: IntensityTechnique;
  /** Авто-делод по ACWR. */
  autoDeload?: boolean;
  /** Тип делода (pump/neural/full_rest). */
  deloadType?: DeloadType;
  /** Результат авторегуляции (объём/вес/RIR shift; deload = разгрузка по готовности). */
  autoRegResult?: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number; deload?: boolean };
  /** Любимые упражнения (ID) — приоритет при замене. */
  favoriteExercises?: string[];
  /** Исключённые упражнения (ID) — замена на альтернативу. */
  excludedExercises?: string[];
  /** Убрать осевую нагрузку (присед/становая/жим стоя/гудморнинг). */
  avoidAxialLoad?: boolean;
  /** Цель по объёму: MEV (минимум) | MAV (оптимум) | MRV (максимум). */
  volumeGoal?: BBVolumeGoal;
  /** Режим специализации: топ-2 слабые на MAV+10%, остальные на MEV. */
  /** P1-7 (audit 2026-08): цель мезоцикла — для cross-mesocycle continuity (extractMesocycleProgression). */
  goal?: string;
  specialization?: boolean;
  /** Явное расписание блоков специализации (недели + цели 1-2 мышцы; [] = баланс). */
  specializationSchedule?: SpecializationBlock[];
  /** Фокус-группа (акцент +30% объём). */
  focusGroup?: string;
  /** Уровень атлета (для volume-landmarks валидации). */
  level?: string;
  /** Реальный тренировочный стаж; ограничивает enhanced-объём. */
  trainingYears?: number;
  /** Способность к bodyweight-упражнениям (подтягивания при отсутствии → pulldown). */
  bodyweightCapability?: {
    pullUpsStrict?: number;
    chinUpsStrict?: number;
    dipsStrict?: number;
    pushUpsStrict?: number;
    weightedPullUpLoad?: number;
    assistedPullUpLoad?: number;
  };
  /** Доступное оборудование — фильтр отбора упражнений. */
  equipment?: string[];
  /** Режим адаптации: 'faithful' = цикл дословно (только safety-фильтры), 'adapt' = + слабые группы/фокус/пост-фаза. */
  mode?: 'faithful' | 'adapt';
  /** A/B-ротация паттернов (opt-in): только adapt — sibling-сессии получают
   *  stash avoid, weak-гарантии/фидеры финализатора его уважают. В faithful
   *  флаг игнится (цикл дословно). Без флага — legacy 1-в-1. */
  abPatternRotation?: boolean;
  /** Единая методика порядка упражнений для всех BB-источников. */
  methodology?: SessionMethodology;
  /** Training focus для RIR-корректировки (Schoenfeld 2021, Roberts 2022). */
  trainingFocus?: BBTrainingFocus;
  /** Объёмный vs обычный — для отчёта и выбора MRV */
  trainingVolumeMode?: 'standard' | 'high';
  /** P0-1: Пол атлета — female активирует gluteBoost ×1.2, female_glute_5 split. */
  sex?: 'male' | 'female';
  /** Recovery-метрики → MRV soft-cap (Helms 2022, Plews 2022, Watson 2022). */
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  /** Nutrition-метрики → MRV soft-cap (Helms 2022). */
  calorieSurplus?: number;
  proteinPerKg?: number;
  /** Eccentric overload multiplier (1.0=норма, 1.1-1.2=overload). Schoenfeld 2021. */
  eccentricMult?: number;
  /** Меньше многосуставных (кнопка): машина/Смит/поддержанные выше. */
  fewerCompound?: boolean;
  /** Разрешить силовые лифты (становая/жим стоя) — только в силовом цикле по кнопке. */
  allowStrengthLifts?: boolean;
  /** Режим вариативности упражнений (запрет/строгий/разнообразие). */
  rotationMode?: 'forbid' | 'strict' | 'variety';
  /** Интенсивность тренинга (light/moderate/high) — модулирует отдых. */
  intensityLevel?: 'light' | 'moderate' | 'high';
  /** PRO: ограничения мобильности — фильтр упражнений по биомеханике. */
  mobilityRestrictions?: string[];
  /** Lab-based MRV multiplier. */
  labMrvMultiplier?: number;
  /** P0-5: текстовые предупреждения лаборатории (пробрасываются в rationale плана). */
  labWarnings?: string[];
  /** P0-5: рекомендация по интенсивности из лаборатории (пробрасывается в rationale). */
  labIntensityNote?: string;
  /** ISO-дата начала мезоцикла (неделя 1) — для per-week оценки травм (fix F). */
  planStartWeek?: string;
  /** Суперсеты-антагонисты (грудь↔спина, бицепс↔трицепс, квадры↔хамсы). */
  supersetMode?: 'none' | 'antagonist' | 'same_muscle' | 'giant';
  /** Схема объёма памп-изоляций: GVT 10×10 / FST-7 / 8×8 Gironda. */
  volumeScheme?: 'standard' | 'gvt' | 'fst7' | 'gironda';
  /** P1-7 (audit 2026-08): предыдущий мезоцикл — для cross-mesocycle continuity
   *  (auto-progress весов, ротация упражнений, объёмная прогрессия).
   *  Ранее не передавался в cycle/program пути — continuity работала только для generic split. */
  previousPlan?: BBPlan;
  previousPlans?: BBPlan[];
  cooldownHistory?: Array<{ exerciseName: string; pattern?: string }>;
  pedPhase?: 'auto' | 'on' | 'cruise' | 'pct' | 'off';
  pedPhaseOverride?: 'auto' | 'proliferation' | 'differentiation';
  estradiolPgMl?: number;
  bannedPatterns?: string[];
  vbt?: { lift?: string; bestVelocity: number; lastVelocity: number; weightKg?: number };
  tempoProfile?: TempoProfile;
  mesoTemplate?: 'classic' | 'resensitization' | 'metabolite';
  maxSessionMinutes?: number;
  rehabWeekStart?: number;
  rehabMuscles?: string[];
  availablePlates?: number[];
  dcMode?: boolean;
  dupMode?: DUPMode;
  dupMuscles?: string[];
  wearable?: WearableDaily;
  volumeRamp?: 'classic' | 'preloaded';
  volumeWave?: boolean;
  cycleLength?: number;
  age?: number;
  cycleDay?: number;
  targetBodyFat?: number;
}

function muscleGroupFromExName(exName: string, catalog: typeof EXERCISE_CATALOG): string {
  const _l = (exName || '').toLowerCase();
  // Name-based overrides for cycle/SRC2 naming not matched exactly by the catalog.
  if (_l.includes('шраг')) return 'traps';
  if (_l.includes('француз') || _l.includes('узким хватом')) return 'triceps';
  if (_l.includes('разгиб') && _l.includes('головы')) return 'triceps';
  if (_l.includes('разгиб') && _l.includes('блок') && !_l.includes('ног')) return 'triceps';
  if (_l.includes('на прямых ногах')) return 'hamstrings';
  // ★ Legs granular: каталог использует композитную группу 'legs' для всех ног-упражнений.
  // Для профессионального порядка (quads compound первым, затем hamstrings, затем calves)
  // нужно различать: присед/жим ногами/выпад = quads, RDL/мёртвая = hamstrings, мост = glutes.
  if (
    /присед|squat|жим.*ног|leg.?press|выпад|lunge|болгар|разгибан.*ног|leg.?ext/i.test(_l) &&
    !/румын|rdl|мёртв|stiff/i.test(_l)
  )
    return 'quads';
  if (/румын|rdl|мёртв|merтв|stiff|сгибан.*ног|leg.?curl|на прямых ногах|прям(?:ыми|ых|ые|ой) ног/i.test(_l))
    return 'hamstrings';
  if (/ягодичн|hip.?thrust|glute|мост/i.test(_l)) return 'glutes';
  if (/икры|подъём.*носк|подъем.*носк|calf/i.test(_l)) return 'calves';
  const found =
    catalog.find((e) => e.name === exName) ||
    // Ф1.1: ё-нормализация + подстрока — cycle-шаблоны пишут «Подъем» без ё,
    // каталог «Подъём»; точное несовпадение валило в default 'core' и мирило
    // бицепс/предплечья в прессовый MRV-бакет (embed-bic abs 22 > 14).
    catalog.find((e) => e.name.toLowerCase().replace(/ё/g, 'е') === exName.toLowerCase().replace(/ё/g, 'е'));
  if (found?.group) {
    const mg = found.group.toLowerCase();
    const MAP: Record<string, string> = {
      chest: 'chest',
      back: 'back',
      shoulders: 'shoulders',
      legs: 'legs',
      quads: 'quads',
      hamstrings: 'hamstrings',
      glutes: 'glutes',
      calves: 'calves',
      biceps: 'biceps',
      triceps: 'triceps',
      abs: 'abs',
      core: 'core',
      forearms: 'forearms',
      traps: 'traps',
      neck: 'neck',
    };
    return MAP[mg] || mg;
  }
  // Каталожная запись без группы — каноническая мышца по имени (trueMuscleOf).
  const byCanonical = catalog.find(
    (e) => e.name.toLowerCase().replace(/ё/g, 'е') === exName.toLowerCase().replace(/ё/g, 'е'),
  );
  if (byCanonical) {
    try {
      const canon = trueMuscleOf(byCanonical as any);
      if (canon) return canon;
    } catch {
      /* fallthrough к ключевым словам */
    }
  }
  // fallback by name keywords
  const l = exName.toLowerCase();
  // P0-fix (критично): приоритетные проверки ДО broad-pattern, чтобы PL-движения
  // и triceps-доминантные жимы не попадали в chest/back-пулы ББ-плана.
  // 1. Close-grip / узкий хват → triceps (не chest; трицепс-доминантный жим)
  if (l.includes('узк') || l.includes('close') || (l.includes('средн') && l.includes('хват'))) return 'triceps';
  // 2. Overhead triceps extension / из-за головы → triceps (не chest)
  if (l.includes('из-за голов') || (l.includes('overhead') && l.includes('tricep'))) return 'triceps';
  // 3. PL-движения → null-маркер не подходит (функция возвращает string).
  //    Sumo/deficit/rack pull/pause DL — не для ББ; возвращаем 'back' как наименее
  //    плохой вариант (trueMuscleOf бы вернул null, но сигнатура не позволяет).
  //    Лучше: вызывающий код должен использовать trueMuscleOf напрямую.
  // 4. Становая (classic) — НЕ hamstrings в BB-контексте (PL-движение, trueMuscleOf=null).
  //    Раньше: l.includes('становая') → 'hamstrings' — включало deadlift в BB hamstrings-дни.
  //    Исправление: только Румынская/мёртвая на прямых ногах = hamstrings (см. ниже).
  // Плечи: махи, подъёмы перед собой / в стороны
  if (l.includes('махи') || l.includes('перед собой') || l.includes('в стороны') || l.includes('в сторону'))
    return 'shoulders';
  // Ф1.1: разведения в наклоне = задняя дельта (trueMuscleOf определяет
  // shoulders; convert раньше давал 'core' → ложные attribution ×270+).
  if (/развед|развод/.test(l) && /наклон|задн|обратн/.test(l)) return 'shoulders';
  // Жимы на плечи
  if (
    l.includes('жим') &&
    (l.includes('standing') ||
      l.includes('сидя') ||
      l.includes('армей') ||
      l.includes('швунг') ||
      l.includes('ohp') ||
      l.includes('overhead'))
  )
    return 'shoulders';
  // Грудь: жимы + разведения (close-grip уже отловлен выше → triceps)
  if (
    l.includes('жим') ||
    l.includes('bench') ||
    l.includes('кроссовер') ||
    l.includes('развод') ||
    l.includes('сведен') ||
    l.includes('press')
  )
    return 'chest';
  if (l.includes('пуловер')) return 'chest';
  // Спина: тяги + подтягивания (но не становая — она не растит широчайшие)
  // P0-fix: добавлены английские имена (row, pull-up, pulldown) — программы используют их.
  if (
    (l.includes('тяга') ||
      l.includes('подтяг') ||
      l.includes('шраг') ||
      l.includes('row') ||
      l.includes('pull') ||
      l.includes('pulldown') ||
      l.includes('chin')) &&
    !l.includes('станов') &&
    !l.includes('deadlift')
  )
    return 'back';
  if (l.includes('гиперэкстенз') || (l.includes('наклон') && l.includes('штанг'))) return 'back';
  // Ноги — квадрицепс (добавлены англ: squat, lunge)
  if (l.includes('присед') || l.includes('выпад') || l.includes('фронт') || l.includes('squat') || l.includes('lunge'))
    return 'quads';
  if (l.includes('разгиб') && !l.includes('трицепс') && !l.includes('француз')) return 'quads';
  // Ноги — бицепс бедра (только BB posterior chain: румынская, мёртвая на прямых ногах)
  if (l.includes('румын') || l.includes('мёртв') || l.includes('мертв') || l.includes('rdl')) return 'hamstrings';
  if (l.includes('на прямых ногах') || l.includes('stiff')) return 'hamstrings';
  // P0-fix: deadlift (англ.) — PL-движение. В BB-контексте конвертации лучше legs
  // (задняя цепь), чем default 'chest' (L412). trueMuscleOf бы вернул null, но
  // сигнатура возвращает string.
  if (l.includes('deadlift') || l.includes('станов')) return 'legs';
  if (
    l.includes('сгибан') &&
    !l.includes('бицепс') &&
    !l.includes('молотк') &&
    !l.includes('запяст') &&
    !l.includes('wrist') &&
    !l.includes('предплеч') &&
    !l.includes('ez')
  )
    return 'hamstrings';
  // Предплечья (ДО сгибан-проверки, иначе "Сгибания запястий" → hamstrings)
  // Ф1.1: «Кисть стоя»/«Подъем обратным хватом» из cycle-шаблонов (обратные
  // сгибания/кисть = брахирадиалис/сгибатели запястья → forearms, не core).
  if (
    l.includes('запяст') ||
    l.includes('wrist') ||
    l.includes('предплеч') ||
    l.includes('forearm') ||
    l.includes('кисть') ||
    l.includes('обратным хватом')
  )
    return 'forearms';
  // Икры
  if (l.includes('икры') || l.includes('подъем на носки') || l.includes('подъём на носки')) return 'calves';
  // Бицепс
  if (l.includes('бицепс') || l.includes('молотк') || l.includes('концентр')) return 'biceps';
  if (l.includes('сгиб') && l.includes('штанги') && !l.includes('ног')) return 'biceps';
  // Трицепс
  if (l.includes('трицепс') || l.includes('француз')) return 'triceps';
  if (l.includes('разгиб') && l.includes('блок') && !l.includes('ног')) return 'triceps';
  // Пресс
  if (l.includes('пресс') || l.includes('скручив') || l.includes('планк')) return 'abs';
  // P2-fix: default was 'chest' which incorrectly applied chest MRV to unknown exercises.
  // 'core' is a safer neutral default — core MRV is high and rarely overflows.
  return 'core';
}

function calcWorkMaxForEx(exName: string, workMax: Record<string, number>): number {
  const muscle = muscleGroupFromExName(exName, EXERCISE_CATALOG);
  if (workMax[muscle]) return workMax[muscle];
  if (muscle === 'quads' && workMax['legs']) return workMax['legs'];
  if (muscle === 'hamstrings' && workMax['legs']) return Math.round(workMax['legs'] * 0.65);
  if (workMax['chest']) return workMax['chest'];
  return 80;
}

function createBBSet(pct: number, targetReps: number, rir: number, workMaxVal: number): BBSet {
  const basePct = PCT_FOR_RIR[rir] ?? 0.85;
  const refPct = PCT_FOR_RIR[3] ?? 0.89;
  const adjustedPct = pct * (basePct / refPct); // normalize: SR cycle pct is calibrated around RIR 3; lower RIR = heavier
  const weight = Math.round(workMaxVal * Math.min(adjustedPct, 1.0) * 10) / 10;
  return { reps: targetReps, rir, weight, restSeconds: 90 };
}

/**
 * P0-4 (audit 2026-08): применить eccentricMult к primary-упражнениям плана.
 * Ранее eccentricMult был объявлен в интерфейсах cycle-to-plan, но НИГДЕ не применялся —
 * UI передавал его, но движок игнорировал. eccentric overload (Schoenfeld 2021) требует
 * повышенного веса для primary compounds (1.1-1.2× от концентрического).
 * Паритет с bb-builder.engine.ts:1124-1125. */
function applyEccentricOverloadToPlan(plan: BBPlan, eccentricMult?: number): BBPlan {
  if (!eccentricMult || eccentricMult <= 1.0 || !Number.isFinite(eccentricMult)) return plan;
  for (const w of plan.weeks) {
    for (const s of w.sessions) {
      for (const ex of s.exercises) {
        if (ex.role !== 'primary') continue;
        // Skip deload weeks (eccentric overload unsafe при разгрузке)
        if (w.phase === 'deload' || w.deload) continue;
        ex.workSets = (ex.workSets || []).map((ws) => ({
          ...ws,
          weight: Math.round((ws.weight || 0) * eccentricMult * 10) / 10,
        }));
      }
    }
  }
  return plan;
}

function computeRirForEx(
  week: number,
  totalWeeks: number,
  rirProgression: { start: number; end: number } | undefined,
  phases: { weekStart: number; weekEnd: number; rirProgression?: { start: number; end: number } }[] | undefined,
): number {
  if (phases && phases.length > 0) {
    const activePhase = phases.find((p) => week >= p.weekStart && week <= p.weekEnd);
    if (activePhase?.rirProgression) {
      const { start, end } = activePhase.rirProgression;
      const phaseLen = activePhase.weekEnd - activePhase.weekStart + 1;
      const weekInPhase = week - activePhase.weekStart + 1;
      const progress = phaseLen > 1 ? (weekInPhase - 1) / (phaseLen - 1) : 0;
      return Math.round(start + (end - start) * progress);
    }
  }
  if (rirProgression) {
    const { start, end } = rirProgression;
    const progress = totalWeeks > 1 ? (week - 1) / (totalWeeks - 1) : 0;
    return Math.round(start + (end - start) * progress);
  }
  return 2;
}

function isPrimaryByLoad(load: string | undefined): boolean {
  return load === 'Тяжелая' || !load;
}

/**
 * Ф3.2 (CYCLE-SYSTEM-FULL-AUDIT): 93 из 110 циклов не несут meta.rirProgression —
 * fallback был плоский RIR 2 на весь цикл (нет прогрессии, нет пика). Выводим
 * лестницу из периода/уровня: mass 3→1, strength 2→0, peak 1→0, endurance 3→2;
 * новичку +1 запас (4→2); короткие циклы (≤4н) сжимаются на 1.
 */
export function inferCycleRirProgression(meta: { period?: string; level?: string; weeks?: number }): {
  start: number;
  end: number;
} {
  const base: Record<string, [number, number]> = {
    mass: [3, 1],
    cutting: [3, 1],
    mixed: [3, 1],
    strength: [2, 0],
    peak: [1, 0],
    endurance: [3, 2],
  };
  let [start, end] = base[String(meta.period || 'mass')] || [3, 1];
  if (meta.level === 'novice' || meta.level === 'beginner') start = Math.min(4, start + 1);
  if ((meta.weeks || 0) <= 4) {
    start = Math.max(1, start - 1);
    end = Math.max(0, end);
    if (end > start) end = start;
  }
  return { start, end };
}

/**
 * Ф3.1 (CYCLE-SYSTEM-FULL-AUDIT): 93 из 110 циклов без meta.deloadWeeks —
 * BB-конверсия выдавала план без единой разгрузки (единственный делод — ACWR).
 * Выводим делод-недели: каждые ~6 недель для планов ≥8н (нед 6, 12, …), финал
 * цикла всегда делод при ≥8н (восстановление перед следующим блоком).
 */
export function inferCycleDeloadWeeks(weeks: number): number[] {
  if (weeks < 8) return [];
  const out: number[] = [];
  for (let w = 6; w < weeks; w += 6) out.push(w);
  if (out[out.length - 1] !== weeks) out.push(weeks);
  return out;
}

/**
 * BB-ФИЛЬТР: заменить ПЛ/олимпийские упражнения на ББ-альтернативы.
 * Становая тяга (классическая/сумо) — ПЛ движение, не для ББ гипертрофии.
 * Жим стоя/армейский/швунг — осевая, заменить на жим сидя.
 * Рывок/толчок/взятие — олимпийские, заменить или пропустить.
 *
 * @returns { name, group } — новое имя + группа, или null если упражнение пропускается
 */
function replacePLForBB(exName: string, group: string): { name: string; group: string } | null {
  const n = (exName || '').toLowerCase().trim();

  // L8 (Jul 21 update): нормализация имени — снимаем программные суффиксы ("5/3/1", "BBB",
  // "AMRAP", "(warm-up)", "(тяжелая)" и т.д.) для попадания в базовый regex-маппинг.
  // Без нормализации: "Жим стоя 5/3/1" / "Становая тяга BBB" остаются как ПЛ в ББ-плане.
  const stripped = n
    .replace(
      /\s+(5\s*\/\s*3\s*\/\s*1|bbb|amrap|размин|warm[- ]?up|тяжел|тяжёл|тяжёлая|тяжелая|средняя|лёгкая|лёг|легк|легкая)(?=\s|$)/g,
      '',
    )
    .replace(/\s*\(.*?\)\s*/g, '') // удаляем parens "(...)"
    .replace(/\s+/g, ' ')
    .trim();
  const s = stripped || n; // fallback на оригинальное имя, если нормализация съела всё

  // Хингеры (RDL / Гудморнинг / наклон со штангой / обратная гипер) →
  // Румынская тяга (или Смита / одной ноге). ПЛ-классику (становую классику/сумо/дефицит/трап)
  // отдельно обрабатываем ниже.
  // Становая тяга → Тяга штанги в наклоне (если спина) или Румынская (если бицепс бедра).
  // Также покрывает варианты с суффиксами: "Становая тяга 5/3/1" → "станов" срабатывает,
  // а нормализация очищает имя до "Становая тяга" — основной regex ловит.
  // FIX legs-leak: `классич` совпадал с прилагательным «классические» (Отжимания классические,
  // Приседания классические) → они заменялись на «Румынская тяга» (ноги). Теперь требуем
  // «станов» в имени для классич/сумо/дефицит-вариаций становой. «трап» сужаем до «трап.?гриф»,
  // иначе совпадает с «трапеции» (shrugs помечены как traps).
  // P0-fix: BB posterior chain (RDL/румынская/мёртвая на прямых ногах/гудморнинг) —
  // это уже ББ-упражнения (trueMuscleOf=hamstrings), НЕ PL. Не заменяем их.
  // Раньше "Румынская становая тяга" ловилась как "станов" → заменялась на саму себя
  // или на "Тяга штанги в наклоне", теряя hamstrings-стимул.
  const isBBPosteriorChain =
    /румынск|rdl|мёртв.*найк|мёртв.*прям|stiff.?leg|гудмор|good.?morning|гиперэкстенз|обратн.*гипер|reverse.?hyper/i.test(
      s,
    );
  const isDeadliftVariant =
    !isBBPosteriorChain &&
    (/станова|станов/i.test(s) ||
      /^станов/.test(s) ||
      (/^(классич|сумо|дефицит|рывков|толчков)/.test(s) && /станова|станов|тяга|deadlift/i.test(s)) ||
      /трап.?гриф|trap.?bar/i.test(s) ||
      /pendlay/i.test(s));
  if (isDeadliftVariant) {
    const g = (group || '').toLowerCase();
    if (g.includes('спин') || g === 'back' || g === 'спина') {
      return { name: 'Тяга штанги в наклоне', group: 'Спина' };
    }
    if (g.includes('бедр') || g.includes('ног') || g === 'legs' || g === 'хамст') {
      // Сумо/дефицит для ног → Румынская (более безопасная альтернатива).
      return { name: 'Румынская тяга', group: 'Ноги' };
    }
    if (g.includes('верх спины') || g.includes('трапец')) {
      // Snatch-grip DL → Тяга штанги в наклоне (больше широчайших).
      return { name: 'Тяга штанги в наклоне', group: 'Спина' };
    }
    // Дефолт: Румынская (hamstrings — задняя цепь).
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  // Жим стоя / армейский / OHP / швунг / push press → Жим гантелей сидя (не осевая, для ББ).
  // Покрывает варианты: "Жим стоя 5/3/1", "Жим стоя BBB", "Жим стоя (армейский)" и др.
  if (/жим стоя|армейск|ohp|жим над голов|швунг|push.?press|жимовой.?швунг/i.test(s)) {
    return { name: 'Жим гантелей сидя', group: 'Плечи' };
  }
  // Олимпийские: рывок/толчок/взятие — пропустить (нет ББ-аналога в шаблоне).
  if (
    n.includes('рывок') ||
    n.includes('толчок') ||
    n.includes('взятие на грудь') ||
    n.includes('подъём на грудь') ||
    n.includes('подъем на грудь') ||
    n.includes('power clean') ||
    n.includes('hang clean') ||
    n.includes('power snatch') ||
    n.includes('clean pull') ||
    n.includes('muscle snatch') ||
    n.includes('power jerk') ||
    n.includes('split jerk') ||
    n.includes('push jerk') ||
    n.includes('clean and jerk') ||
    n.includes('clean & jerk') ||
    n.includes('jerk')
  ) {
    return null;
  }
  // Пендл → Тяга штанги в наклоне.
  if (/пендл|pendlay/i.test(s)) {
    return { name: 'Тяга штанги в наклоне', group: 'Спина' };
  }
  // Good morning / Наклоны со штангой / Гудморнинг → Румынская тяга.
  // L8.1: "Наклоны" (без "со штангой") и "Нагруженные наклоны" → тоже GM → Румынская.
  // ВАЖНО: regex `наклон` совпадал с прилагательным «наклонной/наклонная/наклонные»
  // (Incline DB Press, Жим на наклонной, Сведение на наклонной, Сгибания на наклонной скамье)
  // → они ошибочно становились «Румынская тяга» (ноги), и нога-упражнения попадали в
  // Push/Chest-дни. Ограничиваем: совпадаем только с существительным «наклоны» (множ. число,
  // окончание -ы — не совпадает с прилагательными -ой/-ая/-ые/-ом/-ую) либо «наклон»
  // (единств.) с предлогом «со/с резин/с гант/с штанг» (= Good morning). Прилагательные
  // наклонной/наклонная/наклонные НЕ совпадают → наклонные жимы/разводки/сгибания остаются.
  if (/гудмор|good.?morning|наклоны|наклон\s+(?:со|с\s+(?:резин|гант|штанг))/i.test(s)) {
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  // Rack pull / тяга с плинт → Тяга штанги в наклоне.
  if (/rack.?pull|тяга с плинт/i.test(s)) {
    return { name: 'Тяга штанги в наклоне', group: 'Спина' };
  }
  // L8.2: Close-grip bench / жим средним хватом → Жим штанги лёжа узким хватом (трицепс-focus).
  // (Программы иногда пишут "Жим средним хватом" без "лёжа").
  // P0-fix: group 'Трицепс' (не 'Грудь') — close-grip это трицепс-доминантный жим,
  // trueMuscleOf возвращает triceps. Раньше 'Грудь' → попадал в chest MRV-кап.
  if (/средним хватом|узк|close.?grip|narrow.?grip/i.test(s)) {
    return { name: 'Жим штанги лёжа узким хватом', group: 'Трицепс' };
  }
  // L8.3: "Жим гантелей" без уточнения → каталог не содержит точное имя → DB bench press (грудь).
  // "Жим гантелей лёжа" / "Жим гантелей на наклонной" / "Жим гантелей сидя" — прямые имена,
  // найдутся в каталоге и пройдут как ББ (не требуют замены). Эвристика только для "голого" имени.
  if (s === 'жим гантелей' || s === 'жим с гантелями') {
    return { name: 'Жим гантелей лёжа', group: 'Грудь' };
  }
  // Фермерская прогулка / переноска → пропустить (не ББ).
  if (
    n.includes('фермерск') ||
    n.includes('прогулка фермер') ||
    n.includes('farmer walk') ||
    n.includes('прогулка официант') ||
    n.includes('waiter walk') ||
    n.includes('yoke walk') ||
    n.includes('прогулка с коромысл')
  ) {
    return null;
  }
  // Паллоф / bird dog / планка (изометрика) → пропустить.
  if (
    n.includes('паллоф') ||
    n.includes('pallof') ||
    n.includes('bird dog') ||
    n.includes('птица-собака') ||
    (n.includes('планк') && !n.includes('боков')) ||
    (n.includes('plank') && !n.includes('side'))
  ) {
    return null;
  }
  // L8.4: Deficit DL / Pendlay / Snatch-grip / Paused / Trap-bar ещё раз по
  // ОРИГИНАЛЬНОМУ имени (на случай если нормализатор исказил).
  // FIX legs-leak: сужаем `классич`/`трап` как выше (требуется «станов»/«тяга» контекст).
  const rawN = (exName || '').toLowerCase().trim();
  // P0-fix: симметрично с основным блоком — пропускаем BB posterior chain.
  const isBBPosteriorChainRaw =
    /румынск|rdl|мёртв.*найк|мёртв.*прям|stiff.?leg|гудмор|good.?morning|гиперэкстенз|обратн.*гипер|reverse.?hyper/i.test(
      rawN,
    );
  const isDeadliftVariantRaw =
    !isBBPosteriorChainRaw &&
    (/станова|станов/i.test(rawN) ||
      /^станов/.test(rawN) ||
      (/^(классич|сумо|дефицит|рывков|толчков)/.test(rawN) && /станова|станов|тяга|deadlift/i.test(rawN)) ||
      /трап.?гриф|trap.?bar/i.test(rawN) ||
      /pendlay/i.test(rawN));
  if (isDeadliftVariantRaw) {
    const g = (group || '').toLowerCase();
    if (g.includes('спин') || g === 'back' || g === 'спина') {
      return { name: 'Тяга штанги в наклоне', group: 'Спина' };
    }
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  if (/жим стоя|армейск|ohp/i.test(rawN)) {
    return { name: 'Жим гантелей сидя', group: 'Плечи' };
  }
  if (/гудмор|good.?morning|наклоны|наклон\s+(?:со|с\s+(?:резин|гант|штанг))/i.test(rawN)) {
    return { name: 'Румынская тяга', group: 'Ноги' };
  }
  return { name: exName, group };
}

/** Маппинг из канонического EN-ключа мышцы (chest/back/...) в человеко-читаемую группу,
 *  которую ожидает `replacePLForBB` (Грудь/Спина/Плечи/Ноги/Руки/Кор). */
function exGroupForPLMap(muscle: string): string {
  const m = (muscle || '').toLowerCase();
  if (m === 'chest') return 'Грудь';
  if (m === 'back') return 'Спина';
  if (m === 'shoulders') return 'Плечи';
  if (['quads', 'hamstrings', 'glutes', 'calves'].includes(m)) return 'Ноги';
  if (['biceps', 'triceps', 'forearms', 'arms'].includes(m)) return 'Руки';
  if (['abs', 'core'].includes(m)) return 'Кор';
  return 'Кор';
}

/** P2-7: Единая функция классификации sessionTag по составу мышц дня.
 *  Ранее дублировалась в 3 местах (lines ~975, ~1395, ~1705) с вариациями.
 *  Теперь — единый источник правды. */
function classifySessionTag(muscles: string[]): string {
  const s = new Set(muscles);
  const hasChest = s.has('chest'),
    hasBack = s.has('back'),
    hasShoulders = s.has('shoulders');
  const hasQuads = s.has('quads'),
    hasHams = s.has('hamstrings'),
    hasGlutes = s.has('glutes');
  const hasLegs = s.has('legs') || s.has('calves');
  const isLegs = hasQuads || hasHams || hasGlutes || hasLegs;
  const hasBi = s.has('biceps'),
    hasTri = s.has('triceps');
  if (hasChest && hasBack && !isLegs) return 'ChestBack';
  if (hasChest && hasTri && !hasBack && !isLegs) return 'Push';
  if (hasBack && hasBi && !hasChest && !isLegs) return 'Pull';
  if (hasShoulders && (hasBi || hasTri) && !hasChest && !hasBack && !isLegs) return 'ShouldersArms';
  if (hasChest && !hasBack && !isLegs) return 'Chest';
  if (hasBack && !hasChest && !isLegs) return 'Back';
  if (hasShoulders && !hasChest && !hasBack && !isLegs) return 'Shoulders';
  if ((hasBi || hasTri) && !hasChest && !hasBack && !isLegs && !hasShoulders) return 'Arms';
  if (isLegs && !hasChest && !hasBack) return 'Legs';
  if (hasChest && hasBack && isLegs) return 'FullBody';
  return 'FullBody';
}

/** Найти замену для исключённого/осевого упражнения из той же группы, с учётом угла.
 *  Пытается выбрать упражнение с ДРУГИМ углом, чем уже есть в дне (diversity). */
interface CycleReplacementSafety {
  exclIds?: Set<string>;
  exclNames?: Set<string>;
  cooldownNames?: Set<string>;
  avoidAxialLoad?: boolean;
  mobilityRestrictions?: string[];
  equipment?: string[];
}

function findReplacementForCycle(
  exName: string,
  muscle: string,
  favNames: Set<string>,
  favIdSet: Set<string>,
  alreadyInDay: Set<string>,
  safety?: CycleReplacementSafety,
): { name: string; group: string } | null {
  const cat = EXERCISE_CATALOG.find((e) => e.name === exName);
  const group = cat?.group || (muscle ? normalizeBBMuscle(muscle) : '') || 'chest';
  const eqList = safety?.equipment && safety.equipment.length > 0 ? safety.equipment : null;
  const mob = safety?.mobilityRestrictions;
  const isCandidateSafe = (e: any): boolean => {
    if (safety?.exclIds?.has(e.id) || safety?.exclIds?.has(e.name) || safety?.exclNames?.has(e.name)) return false;
    if (safety?.avoidAxialLoad && isAxialLoadExercise(e)) return false;
    if (mob?.length && isMobilityRestricted(e, mob)) return false;
    if (eqList) {
      const rawEq = (e as any).equipment;
      const exEq: string[] = Array.isArray(rawEq) ? rawEq : rawEq ? [String(rawEq)] : [];
      if (exEq.length > 0 && !exEq.some((eq) => eqList.includes(eq))) return false;
    }
    return true;
  };
  // Пул безопасных упражнений той же группы, не в дне (при отсутствии — хотя бы безопасных в группе).
  const safeGroupPool = EXERCISE_CATALOG.filter((e) => e.group === group && e.name !== exName && isCandidateSafe(e));
  let pool = safeGroupPool.filter((e) => !alreadyInDay.has(e.name));
  if (pool.length === 0) pool = safeGroupPool;
  if (pool.length === 0) return null;
  // Приоритет 1: любимое (из той же группы)
  const favMatch = pool.find((e) => favNames.has(e.name) || favIdSet.has(e.id));
  if (favMatch) return { name: favMatch.name, group };
  // Приоритет 2: тот же тип (compound→compound, isolation→isolation) — сохраняет характер упражнения
  const exType = cat?.type;
  if (exType) {
    const sameType = pool.find((e) => e.type === exType);
    if (sameType) return { name: sameType.name, group };
  }
  // Приоритет 3: compound с ДРУГИМ углом/паттерном (разнообразие для базовых)
  const exAngle = classifyAngle(exName);
  const diffAngle = pool.find((e) => e.type === 'compound' && classifyAngle(e.name) !== exAngle);
  if (diffAngle) return { name: diffAngle.name, group };
  // Приоритет 4: compound
  const compound = pool.find((e) => e.type === 'compound');
  if (compound) return { name: compound.name, group };
  // Приоритет 5: любое безопасное
  return { name: pool[0].name, group };
}

/** Классифицировать угол/паттерн упражнения (для diversity). */
function classifyAngle(exName: string): string {
  const n = (exName || '').toLowerCase();
  // Грудь
  if (/жим.*(лёжа|лежа|гориз)|bench.*press/i.test(n) && !/наклон|incline|decline/i.test(n)) return 'hor_press';
  if (/жим.*(наклон|incline|верх)/i.test(n) || /incline.*press/i.test(n)) return 'inc_press';
  if (/развод|fly|crossover|кроссов/i.test(n)) return 'fly';
  // Спина
  if (/подтяг|pull.?up|тяга.*верх|lat.?pull|пуллдаун/i.test(n)) return 'vert_pull';
  if (/тяга.*(наклон|блок|гантел|штанг|к пояс)/i.test(n) && !/верх/i.test(n)) return 'hor_row';
  // Ноги
  if (/присед.*штанг|squat/i.test(n) && !/гантел|фронт|гоблет|болгар/i.test(n)) return 'bb_squat';
  if (/жим.*ног|leg.?press|хак/i.test(n)) return 'leg_press';
  if (/сгибан.*ног|leg.?curl/i.test(n)) return 'leg_curl';
  if (/ягодичн.*мост|hip.?thrust/i.test(n)) return 'hip_thrust';
  // Плечи
  if (/жим.*(стоя|сидя|армей)/i.test(n)) return 'ohp';
  if (/мах|подъём.*стороны|lateral|raise/i.test(n)) return 'lateral';
  if (/наклон.*дельт|rear|лиц.*тяга|face.?pull/i.test(n)) return 'rear_delt';
  // Руки
  if (/сгибан.*штанг|barbell.*curl/i.test(n)) return 'bb_curl';
  if (/сгибан.*гантел|dumbbell.*curl/i.test(n) && !/молот/i.test(n)) return 'db_curl';
  if (/молот|hammer/i.test(n)) return 'hammer';
  if (/разгибан.*блок|pushdown/i.test(n)) return 'pushdown';
  if (/француз|french|overhead.*triceps/i.test(n)) return 'french';
  return 'other';
}

/**
 * Convert an SRCycleTemplate (BB cycle with concrete exercises) to a full BBPlan.
 */
/**
 * Строгий A/B для cycle/program adapt-путей (выбора упражнений там нет —
 * состав задаёт источник): sibling-сессии одного тега получают stash avoid
 * (доминантный паттерн предыдущих сессий тега недели). Weak-гарантии и
 * фидеры финализатора его уважают (финализатор копирует сессии
 * поверхностно — поле переживает). Только adapt; faithful дословно.
 */
export function stashAbAvoidForWeekSessions(weeks: Array<{ sessions?: any[] }>): void {
  for (const week of weeks) {
    const seen = new Map<string, string[]>();
    for (const sess of week.sessions || []) {
      const tag = (sess as any).sessionTag || '';
      const prev = seen.get(tag) || [];
      if (prev.length > 0) {
        const dom = abDominantPattern(prev);
        if (dom.length > 0) (sess as any).abAvoidPatterns = [...dom];
      }
      const pats: string[] = [];
      for (const ex of (sess as any).exercises || []) {
        if ((ex as any).warmupActivator) continue;
        try {
          const p = derivePattern({
            name: (ex as any).name || (ex as any).exerciseName,
            group: (ex as any).muscle,
            type: (ex as any).type,
            targetMuscle: (ex as any).muscle,
            muscle: (ex as any).muscle,
          } as any);
          if (p && p !== 'unknown') pats.push(p);
        } catch {
          /* одно упражнение не ломает неделю */
        }
      }
      seen.set(tag, [...prev, ...pats]);
    }
  }
}

export function convertCycleToBBPlan(input: CycleToPlanInput): BBPlan {
  const {
    cycle,
    workMax: inputWorkMax,
    peds: rawPeds = [],
    pedDoses: rawPedDoses,
    courseIntensity: rawCourseIntensity,
    loadStrategy = 'double_progression',
    injuries = [],
    intensityTechnique,
    autoDeload,
    deloadType,
    autoRegResult,
    favoriteExercises = [],
    excludedExercises = [],
    avoidAxialLoad = false,
    volumeGoal = 'mav',
    level = 'advanced',
    equipment: rawEquipment = [],
  } = input;
  const equipment = normalizeEquipmentIds(rawEquipment);
  const isPctCycle = input.pedPhase === 'pct';
  const isOffCycle = input.pedPhase === 'off' || input.onCourse === false;
  const isCruiseCycle = input.pedPhase === 'cruise';
  const suppressPedCycle = isPctCycle || isOffCycle;
  const peds = suppressPedCycle ? ([] as PED[]) : rawPeds;
  const pedDoses = suppressPedCycle ? undefined : rawPedDoses;
  const courseIntensity = suppressPedCycle ? undefined : rawCourseIntensity;
  const volumeRegime: VolumeRegime = volumeRegimeOf({ peds, pedDoses, onCourse: suppressPedCycle ? false : input.onCourse });
  const onCourse = volumeRegime === 'course';
  const mode = input.mode || 'adapt';
  const weakPoints = mode === 'faithful' ? [] : input.weakPoints || [];
  const focusGroup = mode === 'faithful' ? '' : input.focusGroup || '';
  const specialization = mode === 'faithful' ? false : input.specialization || false;
  // Единый резолвер акцентов: focus/weak/specialization без стэкинга,
  // канонический top-2, specialization без слабых групп — no-op.
  const specRes = resolveSpecialization(focusGroup, weakPoints, specialization);
  const meta = cycle.meta;
  const totalWeeks = meta.weeks;
  // Расписание блоков специализации (методика: блок 6-10 нед → баланс/другие цели).
  const specSchedule = buildSpecializationSchedule(
    focusGroup,
    weakPoints,
    specialization,
    totalWeeks,
    input.specializationSchedule,
  );
  // P1-7 (audit 2026-08): cross-mesocycle continuity — auto-progress весов из предыдущего плана.
  // Применяется только в adapt режиме (faithful сохраняет цикл дословно).
  let workMax = inputWorkMax;
  if (mode === 'adapt' && input.previousPlan) {
    const progression = extractMesocycleProgression(input.previousPlan, level, input.goal || 'mass');
    workMax = applyWeightProgression(workMax, progression);
  }
  const daysPerWeek = meta.sessionsPerWeek;
  // Ф3.1: циклы без meta.deloadWeeks получают выведенные делоды (каждые ~6н
  // для планов ≥8н) — иначе конверсия выдавала мезоцикл без единой разгрузки.
  const effDeloadWeeks = meta.deloadWeeks?.length ? meta.deloadWeeks : inferCycleDeloadWeeks(meta.weeks);
  // L7: src2-* циклы имеют явную много-недельную разкладку (cycle.weeks[][]).
  // Если она есть и совпадает по длине с totalWeeks — используем каждую неделю дословно (multi-week faithful).
  const hasExplicitWeeks =
    !!(cycle as any).weeks && Array.isArray((cycle as any).weeks) && (cycle as any).weeks.length > 0;
  const week1Days = cycle.week1;
  const rirProg = meta.rirProgression ?? inferCycleRirProgression(meta);
  const phases = meta.phases && meta.phases.length > 0 ? meta.phases : undefined;

  // Injury exclusions — используем planStartWeek || localIsoDate() для per-week оценки травм (fix F)
  const today = (input as any).planStartWeek || localIsoDate();
  const excludedMuscles = getExcludedMuscles(injuries, today);
  const gradedInjuries = getGradedInjuries(injuries, today);
  const {
    mobilityRestrictions: effCycleMob,
    syndromeBannedNeedles: cycleSynBanned,
    avoidAxialLoad: cycleSynAxial,
  } = resolveInjurySyndromeFilters(injuries, today, input.mobilityRestrictions || []);
  const effAvoidAxialCycle = !!avoidAxialLoad || cycleSynAxial;
  const effBannedPatternsCycle = [...((input as any).bannedPatterns || []), ...cycleSynBanned];

  // PED adaptation — DOSE-AWARE (передаёт pedDoses + courseIntensity)
  // Личный MEV (шаг 1) — и в цикловом пути: персональные лендмарки перекрывают
  // популяционные (без завершённой калибровки — байт-в-байт).
  const allLandmarks = withMEVCalibration(level, getAllVolumeLandmarks(level));
  const landmarks = Object.fromEntries(Object.entries(allLandmarks).map(([m, v]) => [m, (v as { mrv: number }).mrv]));
  const pedAdapt = suppressPedCycle
    ? adaptForPEDs([], landmarks, undefined, undefined)
    : adaptForPEDs(peds, landmarks, pedDoses, courseIntensity);
  // Recovery multiplier from wearable + body composition + recovery + age (masters) + cycle phase.
  const wearableRecoveryCycle = mergeWearableIntoRecovery(
    { hrvMs: input.hrvMs, sleepHours: input.sleepHours, stressLevel: input.stressLevel },
    input.wearable ?? null,
  );
  const recoveryMult = computeBBRecoveryMultiplier({
    ...input,
    hrvMs: wearableRecoveryCycle.hrvMs,
    sleepHours: wearableRecoveryCycle.sleepHours,
    stressLevel: wearableRecoveryCycle.stressLevel,
  });
  const nutritionMult = computeBBNutritionMultiplier(input);
  const labMult = input.labMrvMultiplier ?? 1.0;
  const ageMultCycle = Number.isFinite(input.age) && (input.age as number) >= 40 ? mastersAdjust(input.age as number).mrvMultiplier : 1;
  const cycleDayMult = cycleVolumeFactor(input.cycleDay, input.cycleLength ?? 28, input.sex ?? 'male');
  const pedBaseMrvMult = isPctCycle
    ? 0.8
    : isOffCycle
      ? 1.0
      : isCruiseCycle
        ? Math.min(1.15, pedAdapt.combinedMrvMultiplier || 1.0)
        : (pedAdapt.combinedMrvMultiplier || 1.0);
  const mrvMult = pedBaseMrvMult * recoveryMult * nutritionMult * labMult * ageMultCycle * cycleDayMult;
  // P0-5: лабораторная коррекция MRV — пробрасываем предупреждения в rationale (паритет с generic)
  const _labWarnings: string[] = (input as any).labWarnings || [];
  const _labIntensityNote: string | undefined = (input as any).labIntensityNote;

  // volumeGoal scaling: MEV=0.7, MAV=1.0, MRV=1.15 (поверх шаблона).
  // Faithful: всегда 1.0 — не меняем объём программы.
  const volGoalMult = mode === 'faithful' ? 1.0 : volumeGoal === 'mev' ? 0.7 : volumeGoal === 'mrv' ? 1.15 : 1.0;

  // excludedExercises + bannedPatterns + суставные синдромы — единый Set для фильтра и замен.
  const bannedCatalogIds =
    effBannedPatternsCycle.length > 0
      ? EXERCISE_CATALOG.filter((ex: any) => {
          const hay = `${ex.id || ''} ${ex.name || ''} ${ex.movementPattern || ''}`.toLowerCase();
          return effBannedPatternsCycle.some((n: string) => hay.includes(String(n).toLowerCase()));
        }).flatMap((ex: any) => [ex.id, ex.name].filter(Boolean))
      : [];
  const mergedExcl = [...excludedExercises, ...bannedCatalogIds];
  const exclIdSet = new Set(mergedExcl);
  const exclNameSet = new Set(
    mergedExcl
      .map((id) => {
        const cat = EXERCISE_CATALOG.find((e) => e.id === id);
        return cat?.name || id;
      })
      .filter(Boolean),
  );
  const exclPartial = mergedExcl
    .map((id) => {
      const cat = EXERCISE_CATALOG.find((e) => e.id === id);
      return cat?.name || id;
    })
    .filter(Boolean);
  const cycleSafety: CycleReplacementSafety = {
    exclIds: exclIdSet,
    exclNames: exclNameSet,
    avoidAxialLoad: effAvoidAxialCycle,
    mobilityRestrictions: effCycleMob,
    equipment,
  };
  // favoriteExercises — Set для приоритета при замене
  const favIdSet = new Set(favoriteExercises);
  const favNames = new Set(
    favoriteExercises
      .map((id) => {
        const cat = EXERCISE_CATALOG.find((e) => e.id === id);
        return cat?.name || '';
      })
      .filter(Boolean),
  );

  const rationale: string[] = [];
  rationale.push(`📋 Цикл: ${meta.title}`);
  rationale.push(`🎯 Фокус: ${meta.targetFocus || meta.direction}`);
  rationale.push(`📅 ${totalWeeks} нед, ${daysPerWeek}×/нед`);
  if (rirProg) rationale.push(`📊 RIR-прогрессия: ${rirProg.start}→${rirProg.end}`);
  if (phases && phases.length > 0) {
    for (const ph of phases) {
      const r = ph.rirProgression ? `RIR ${ph.rirProgression.start}→${ph.rirProgression.end}` : '';
      rationale.push(`🔄 Фаза «${ph.title || ''}»: нед ${ph.weekStart}-${ph.weekEnd} ${r}`);
    }
  }
  if (weakPoints.length > 0) rationale.push(`🔥 Слабые группы (акцент объёма): ${weakPoints.join(', ')}`);
  if (peds.length > 0 && !suppressPedCycle)
    rationale.push(
      `💉 PED-адаптация (dose-aware): MRV ×${mrvMult.toFixed(2)}, восст ×${pedAdapt.combinedRecoveryMultiplier.toFixed(2)}${pedDoses ? ' (' + peds.map((p) => `${p}${pedDoses[p] ? ' ' + pedDoses[p] : ''}`).join(' + ') + (courseIntensity && courseIntensity !== 'moderate' ? ', ' + courseIntensity : '') + ')' : ''}`,
    );
  else if (isPctCycle) rationale.push('💊 ПКТ: MRV ×0.80 (восстановительный режим)');
  else if (isOffCycle) rationale.push('🧬 Фаза Off: расчёт без ААС');
  if (ageMultCycle < 1) rationale.push(`👤 Возраст ${input.age}: MRV ×${ageMultCycle} (masters-коррекция).`);
  if (mode === 'adapt') {
    const _bcCycleNote = bodyCompStrategyNote(input.bodyFat, input.targetBodyFat, input.goal || 'mass');
    if (_bcCycleNote) rationale.push(`🧬 ${_bcCycleNote}`);
    if (cycleDayMult !== 1.0) rationale.push('🌸 Женский цикл: лютеиновая фаза — объём скорректирован (−5%).');
  }
  if (excludedMuscles.size > 0) rationale.push(`⚠ Травмы: исключены мышцы ${[...excludedMuscles].join(', ')}`);
  if (gradedInjuries.length > 0)
    rationale.push(`⚠ Градированные травмы: ${gradedInjuries.map((i) => i.muscle).join(', ')} — сниженный объём`);
  const STRATEGY_RU: Record<string, string> = {
    double_progression: 'Двойная прогрессия (повторы → вес)',
    dynamic_double: 'Динамическая двойная прогрессия',
    wave: 'Волновая прогрессия (3:1)',
    rir_wave: 'Волна RIR (3→1→делод)',
    linear: 'Линейная прогрессия веса',
    rep_goal: 'Суммарная цель повторов',
    step_loading: 'Ступенчатая загрузка',
    rir_progression: 'Прогрессия по RIR',
    percentage: 'Процентная прогрессия (% 1RM)',
  };
  const TECH_RU: Record<string, string> = {
    drop_set: 'Дроп-сет',
    dropset: 'Дроп-сет',
    rest_pause: 'Отдых-пауза (Rest-Pause)',
    myo_reps: 'Мио-повторы (Myo-Reps)',
    myo_rep: 'Мио-повторы (Myo-Reps)',
    pause_rep: 'Паузные повторы',
    mechanical_drop: 'Механический дроп-сет',
    negative: 'Медленные негативы',
    twenty_ones: '21s (триплинг амплитуд)',
    lengthened_partials: 'Частичные в растянутой позиции',
  };
  rationale.push(`📈 Стратегия прогрессии: ${STRATEGY_RU[loadStrategy] || loadStrategy.replace(/_/g, ' ')}`);
  if (intensityTechnique && intensityTechnique !== 'none')
    rationale.push(`⚡ Техника интенсивности: ${TECH_RU[intensityTechnique] || intensityTechnique.replace(/_/g, ' ')}`);
  if (autoDeload) rationale.push(`🔋 Авто-делод: ${deloadType || 'pump'} (по ACWR)`);
  if (avoidAxialLoad) rationale.push(`🦴 Осевая нагрузка убрана (присед/становая/жим стоя → безопасные альтернативы)`);
  if (volumeGoal !== 'mav') rationale.push(`📊 Цель объёма: ${volumeGoal.toUpperCase()} (×${volGoalMult})`);
  if (specSchedule.active) rationale.push(`🎯 Специализация (блоки): ${specializationScheduleText(specSchedule)}`);
  if (focusGroup) rationale.push(`⭐ Фокус-группа: ${focusGroup} (+30% объём)`);
  if (excludedExercises.length > 0)
    rationale.push(`🚫 Исключённые упражнения: ${excludedExercises.length} шт. — заменены на альтернативы`);
  if (favoriteExercises.length > 0)
    rationale.push(`⭐ Любимые упражнения: ${favoriteExercises.length} шт. — приоритет при замене`);
  if (labMult < 1) {
    rationale.push(
      `🧪 Лабораторная коррекция: MRV ×${labMult.toFixed(2)} (печень/почки/воспаление/гормоны) → эффективный MRV-множитель ×${mrvMult.toFixed(2)}.`,
    );
    if (_labWarnings.length > 0) rationale.push(..._labWarnings.map((w: string) => `⚠ ${w}`));
    if (_labIntensityNote) rationale.push(`🧪 Интенсивность: ${_labIntensityNote}`);
  } else if (_labWarnings.length > 0) {
    rationale.push(..._labWarnings.map((w: string) => `⚠ ${w}`));
    if (_labIntensityNote) rationale.push(`🧪 Интенсивность: ${_labIntensityNote}`);
  }
  rationale.push(`🎯 Источник упражнений: ПРОФ-цикл с фиксированными упражнениями (не автоподбор)`);
  rationale.push(
    `🛡 BB-фильтр: ПЛ/олимпийские упражнения автозаменены на ББ-альтернативы (становая→тяга в наклоне, жим стоя→жим сидя)`,
  );

  // Build weeks — per-week травмы (fix F): дата недели = planStartWeek + (w-1)*7
  const weeks: BBWeek[] = [];
  for (let w = 1; w <= totalWeeks; w++) {
    // Акценты НЕДЕЛИ по расписанию блоков специализации.
    const weekSpec = specResForWeekSchedule(specSchedule, w);
    const weekDate = addDaysISO(today, (w - 1) * 7);
    const weekExcluded = w === 1 ? excludedMuscles : getExcludedMuscles(injuries, weekDate);
    const weekGraded = w === 1 ? gradedInjuries : getGradedInjuries(injuries, weekDate);
    const weekSynCycle = w === 1
      ? { mobilityRestrictions: effCycleMob, syndromeBannedNeedles: cycleSynBanned, avoidAxialLoad: cycleSynAxial }
      : resolveInjurySyndromeFilters(injuries, weekDate, input.mobilityRestrictions || []);
    const weekCycleMob = weekSynCycle.mobilityRestrictions;
    const weekAvoidAxialCycle = !!avoidAxialLoad || weekSynCycle.avoidAxialLoad;
    const weekCycleBannedIds = weekSynCycle.syndromeBannedNeedles.length > 0
      ? EXERCISE_CATALOG.filter((ex: any) => {
          const hay = `${ex.id || ''} ${ex.name || ''} ${ex.movementPattern || ''}`.toLowerCase();
          return weekSynCycle.syndromeBannedNeedles.some((n: string) => hay.includes(String(n).toLowerCase()));
        }).flatMap((ex: any) => [ex.id, ex.name].filter(Boolean))
      : [];
    const weekMergedExcl = weekCycleBannedIds.length > 0 ? [...excludedExercises, ...weekCycleBannedIds] : mergedExcl;
    const weekExclIdSet = weekCycleBannedIds.length > 0 ? new Set(weekMergedExcl) : exclIdSet;
    const weekExclNameSet = weekCycleBannedIds.length > 0
      ? new Set(weekMergedExcl.map((id) => EXERCISE_CATALOG.find((e) => e.id === id)?.name || id).filter(Boolean))
      : exclNameSet;
    const weekExclPartial = weekCycleBannedIds.length > 0
      ? weekMergedExcl.map((id) => EXERCISE_CATALOG.find((e) => e.id === id)?.name || id).filter(Boolean)
      : exclPartial;
    const weekCycleSafety: CycleReplacementSafety = weekCycleBannedIds.length > 0 || w > 1
      ? {
          exclIds: weekExclIdSet,
          exclNames: weekExclNameSet,
          avoidAxialLoad: weekAvoidAxialCycle,
          mobilityRestrictions: weekCycleMob,
          equipment,
        }
      : cycleSafety;
    const cycleLenCycle = input.cycleLength ?? 28;
    const dynCycleDayCycle = Number.isFinite(input.cycleDay)
      ? (((Number(input.cycleDay) - 1 + (w - 1) * 7) % cycleLenCycle) + cycleLenCycle) % cycleLenCycle + 1
      : input.cycleDay;
    const weekCycleDayMult = cycleVolumeFactor(dynCycleDayCycle, cycleLenCycle, input.sex ?? 'male');
    // L7: для каждой недели берём дословный набор дней из tpl.weeks[w-1], если есть.
    const currentWeekDays = hasExplicitWeeks && (cycle as any).weeks[w - 1] ? (cycle as any).weeks[w - 1] : week1Days;
    const sessions: BBSession[] = currentWeekDays.map((daySpec: any, dayIdx: number) => {
      const seenNames = new Set<string>(); // дедупликация по имени внутри дня
      const exercises: BBExercise[] = (daySpec.exercises || [])
        .map((exSpec: any) => {
          // ★ JUNK-фильтр: выбрасываем нерабочие «упражнения» (кардио, МФР, растяжка, etc.)
          const CYCLE_JUNK =
            /кардио|cardio|liss|hiit|мфр|foam.?roll|растяжк|stretch|мобильн|mobility|кошк.*корова|cat.?cow|практика|practice|стойк.*рук|handstand|выход.*сил|muscle.?up|вис.*полотен|вис.*гриф|вис.*турник|l.?сит|l.?sit|йога|yoga|отдых|rest|med.?ball|медбол|ходьб|walking|колесо|ab.?wheel|dead.?bug|мертв.*жук|русск.*твист|russian.*twist|горн.*ключ|mountain.*climb|супермен|superman|гусениц|inchworm|аллигатор|gator|птиц.*собак|bird.?dog|планк|plank|поворот|rotation|рубк|chop|wood/i;
          if (CYCLE_JUNK.test((exSpec.name || '').toLowerCase())) return null as any;
          const exGroup = exSpec.group || muscleGroupFromExName(exSpec.name, EXERCISE_CATALOG);
          // PL→BB замена — safety-фильтр, применяется в ОБИХ режимах (faithful/adapt).
          // ПЛ-упражнения (становая, жим стоя, рывок и др.) несовместимы с ББ-гипертрофией.
          const bbReplaced = replacePLForBB(exSpec.name, exGroup);
          if (bbReplaced === null) {
            // Пропустить упражнение (ПЛ/мусор без ББ-аналога)
            return null as any;
          }
          const bbExName = bbReplaced.name;
          // Дедупликация: если упражнение уже есть в этом дне — пропустить
          if (seenNames.has(bbExName)) return null as any;
          // JUNK-фильтр: проверить trueMuscleOf — пропустить если null (hinge/carry/junk).
          // L8: после replacePLForBB дополнительно фильтруем выжившие ПЛ-импонанты по trueMuscleOf
          // (def DL/sumo/deficit/Oly lift → null после фикса в movement-pattern.ts).
          const catCheck = EXERCISE_CATALOG.find((e) => e.name === bbExName);
          if (catCheck && trueMuscleOf(catCheck) === null) return null as any;
          // Rear delt фильтр: не ставить rear delt в Push/Chest/Shoulders-дни
          const _tag = (daySpec as any)._sessionTag || '';
          const sessionTagLower = _tag.toLowerCase() || muscleGroupFromExName(bbExName, EXERCISE_CATALOG).toLowerCase();
          // Определить тип дня по упражнениям в дне
          const dayMuscles = (daySpec.exercises as any[]).map((ex: any) =>
            muscleGroupFromExName(ex.name, EXERCISE_CATALOG),
          );
          const isPushDay = dayMuscles.includes('chest') && !dayMuscles.includes('back');
          if (isPushDay && isRearDeltExercise(bbExName)) return null as any;
          const bbExGroup = bbReplaced.group;
          // Проверка: исключённое упражнение (по ID, имени или partial-match) → замена
          let finalExName = bbExName;
          let catEntry = EXERCISE_CATALOG.find((e) => e.name === bbExName);
          const refreshCat = () => {
            catEntry = EXERCISE_CATALOG.find((e) => e.name === finalExName);
          };
          const catId = catEntry?.id || '';
          const isExcluded =
            weekExclNameSet.has(bbExName) ||
            weekExclIdSet.has(catId) ||
            weekExclPartial.some((n) => n.includes(bbExName) || bbExName.includes(n));
          if (isExcluded) {
            const rep = findReplacementForCycle(
              bbExName,
              muscleGroupFromExName(bbExName, EXERCISE_CATALOG),
              favNames,
              favIdSet,
              seenNames,
              weekCycleSafety,
            );
            if (rep) {
              finalExName = rep.name;
              refreshCat();
            } else {
              return null as any;
            }
          }
          // Проверка: осевая нагрузка (если weekAvoidAxialCycle) → замена на не-осевую
          if (weekAvoidAxialCycle && catEntry && isAxialLoadExercise(catEntry)) {
            const rep = findReplacementForCycle(
              finalExName,
              muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
              favNames,
              favIdSet,
              seenNames,
              weekCycleSafety,
            );
            if (rep) {
              finalExName = rep.name;
              refreshCat();
            } else {
              return null as any;
            }
          }
          // Проверка: силовые лифты (становая/жим стоя) — только при allowStrengthLifts
          if (
            input.allowStrengthLifts !== true &&
            /становая|сумо|армейск|жим стоя|швунг/.test(finalExName.toLowerCase())
          ) {
            const rep = findReplacementForCycle(
              finalExName,
              muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
              favNames,
              favIdSet,
              seenNames,
              weekCycleSafety,
            );
            if (rep) {
              finalExName = rep.name;
              refreshCat();
            } else {
              return null as any;
            }
          }
          // Проверка: меньше многосуставных (fewerCompound) → сместить к машинам/Смит/поддержанным
          if (input.fewerCompound) {
            const cat = EXERCISE_CATALOG.find((e) => e.name === finalExName);
            const n = (finalExName || '').toLowerCase();
            if (cat && /присед|squat|тяга.*штанг|тяга.*наклон|жим.*штанг/.test(n)) {
              const rep = findReplacementForCycle(
                finalExName,
                muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
                favNames,
                favIdSet,
                seenNames,
                weekCycleSafety,
              );
              if (rep && /гакк|смит|жим ногами|тренаж|поддержан|на лавке|chest.?supported/.test(rep.name.toLowerCase())) {
                finalExName = rep.name;
                refreshCat();
              }
            }
          }
          // PRO: mobility restrictions + суставные синдромы — замена упражнений по биомеханике
          if (weekCycleMob.length > 0 && catEntry && isMobilityRestricted(catEntry, weekCycleMob)) {
            const rep = findReplacementForCycle(
              finalExName,
              muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
              favNames,
              favIdSet,
              seenNames,
              weekCycleSafety,
            );
            if (rep) {
              finalExName = rep.name;
              refreshCat();
            } else {
              return null as any;
            }
          }
          // Проверка: оборудование (если указано) → замена если упражнение требует недоступного оборудования
          if (equipment.length > 0 && catEntry) {
            const rawEq = (catEntry as any).equipment;
            const exEq: string[] = Array.isArray(rawEq) ? rawEq : rawEq ? [String(rawEq)] : [];
            if (exEq.length > 0 && !exEq.includes('bodyweight') && !exEq.some((eq) => equipment.includes(eq))) {
              const rep = findReplacementForCycle(
                finalExName,
                muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
                favNames,
                favIdSet,
                seenNames,
                weekCycleSafety,
              );
              if (rep) {
                finalExName = rep.name;
                refreshCat();
              } else {
                return null as any;
              }
            }
          }
          const exRir0 = computeRirForEx(w, totalWeeks, rirProg, phases);
          // Training focus RIR shift (Schoenfeld 2021, Roberts 2022): strength → harder (−1), endurance → easier (+1).
          const focusShift = input.trainingFocus
            ? FOCUS_RIR_TABLE[input.trainingFocus].base - FOCUS_RIR_TABLE.hypertrophy.base
            : 0;
          const exRir = Math.max(0, Math.min(5, exRir0 + focusShift));
          let isPrimary = isPrimaryByLoad(exSpec.load);
          if (isPrimary && isIsolationByName(finalExName)) {
            isPrimary = false;
          }
          let character: 'тяж' | 'памп' = exSpec.load === 'Тяжелая' ? 'тяж' : 'памп';
          if (!isPrimary && character === 'тяж') {
            character = 'памп';
          }
          const workMaxVal = calcWorkMaxForEx(finalExName, workMax);
          const muscle = muscleGroupFromExName(finalExName, EXERCISE_CATALOG);
          // Пропускаем упражнения на исключённые мышцы (травмы) — per-week
          if (weekExcluded.has(muscle)) return null as any;
          // Добавить в seen (дедупликация)
          seenNames.add(finalExName);
          // P0-3 (audit 2026-08): используем isWeak из bb-builder для маппинга гранулярных групп
          const isWeakMuscle = isSpecializationWeak(muscle, weekSpec);
          const isFocus = isSpecializationFocus(muscle, weekSpec);
          const isSubstituted = finalExName !== exSpec.name;

          // Volume boost: weak groups + PED adaptation + volumeGoal + specialization + focusGroup.
          // PED: primary × mrvMult, accessory × max(1, mrvMult×0.8) — как в buildBBPlan.
          // Для натуральных в adapt-режиме учитываем питание/восстановление/возраст/фазу цикла.
          // Faithful: pedFactor=1.0 — не меняем объём программы.
          const envFactor = Math.max(0.75, recoveryMult * nutritionMult * labMult * ageMultCycle * weekCycleDayMult);
          const pedFactor =
            mode === 'adapt'
              ? peds.length > 0
                ? (isPrimary ? mrvMult : Math.max(1.0, mrvMult * 0.8))
                : envFactor
              : 1.0;
          // Единый фактор акцентов НЕДЕЛИ (блок специализации или баланс):
          // focus ×1.3 / цель блока ×1.1 / weak ×1.2 / остальные ×0.7 — без
          // стэкинга (1.2×1.3) и без реза фокус-мышцы (0.7×1.3).
          const specFactor = specializationVolumeFactor(muscle, weekSpec);
          // focusGroup: +30% (входит в specFactor)
          const focusFactor = 1.0;
          // P0-1: female posterior boost ×1.2 (как в buildBBPlan: glutes + parity hamstrings —
          // Plotkin 2023: хамсы не растут от приседа/хип-траста, женщинам нужен прямой объём задней цепи).
          // Волна 5.4: единый источник — femalePosteriorBoost (bb-demographics).
          const femaleGluteBoost = femalePosteriorBoost(muscle, input.sex);
          // Goal→объём (паритет с bb-builder: cut 0.72 / recomp 0.92 / maintenance 0.80 / mass 1.05 / strength_mass 1.03)
          const goalMult =
            mode === 'faithful'
              ? 1.0
              : (() => {
                  const g = (input.goal || 'mass').toLowerCase();
                  if (g === 'cut') return 0.72;
                  if (g === 'recomp') return 0.92;
                  if (g === 'maintenance') return 0.8;
                  if (g === 'mass') return 1.05;
                  if (g === 'strength_mass') return 1.03;
                  return 1.0;
                })();
          // volumeGoal: MEV×0.7 / MAV×1.0 / MRV×1.15
          const setMult = specFactor * pedFactor * volGoalMult * goalMult * focusFactor * femaleGluteBoost;
          const setBlocks = Array.isArray(exSpec.sets) && exSpec.sets.length > 0 ? exSpec.sets : [{ sets: 3, reps: 10, pct: 0.65 }];
          const baseSets = setBlocks.reduce((sum: number, b: any) => sum + (Number(b?.sets) || 0), 0) || 3;
          let targetSets = Math.max(1, Math.round(baseSets * setMult));
          // Минимум 2 сета для любого упражнения (ББ-практика)
          if (targetSets < 2) targetSets = 2;
          // PED arm boost (как в buildBBPlan): arms/shoulders ×1.4 при mrvMult≥1.3
          if (mode === 'adapt' && mrvMult >= 1.3 && ['triceps', 'biceps', 'shoulders', 'forearms'].includes(muscle)) {
            targetSets = Math.round(targetSets * 1.4);
          }
          // MRV cap (как в buildBBPlan normalizeWeekMrv): не превышать MRV×mrvMult.
          // Недельный MEV покрывается на уровне мышцы (expandPlanToTargets/MEV feeders).
          if (mode === 'adapt') {
            const lm = (allLandmarks as any)[muscle];
            if (lm && lm.mrv) {
              const mrvCap = Math.round(lm.mrv * mrvMult * specializationMrvFactor(muscle, weekSpec));
              targetSets = Math.min(targetSets, mrvCap);
            }
          }

          // RIR: weak groups get 0.5 harder
          const effectiveRir = isWeakMuscle ? Math.max(0, exRir - 1) : exRir;
          // Flatten pyramid/ramp blocks from exSpec.sets
          const expandedSpec: Array<{ reps: number; pct: number }> = [];
          for (const blk of setBlocks) {
            const cnt = Math.max(1, Number(blk?.sets) || 1);
            const r = Number(blk?.reps) || 10;
            const p = Number(blk?.pct) || 0.65;
            for (let bi = 0; bi < cnt; bi++) expandedSpec.push({ reps: r, pct: p });
          }
          const lastSpec = expandedSpec[expandedSpec.length - 1] || { reps: 10, pct: 0.65 };
          const targetReps = lastSpec.reps;
          const pct = lastSpec.pct;
          const restSeconds = isPrimary ? 90 : 60;

          // Create work sets preserving pyramid progression across blocks
          const workSets: BBSet[] = [];
          for (let si = 0; si < targetSets; si++) {
            const specAt = expandedSpec[Math.min(si, expandedSpec.length - 1)] || lastSpec;
            const setDrift = setBlocks.length > 1 ? 1 : 1 + si * 0.02;
            const pctAdjusted = specAt.pct * setDrift;
            const ws = createBBSet(pctAdjusted, specAt.reps, effectiveRir, workMaxVal);
            ws.restSeconds = restSeconds;
            workSets.push(ws);
          }

          // Per-week graded injury adaptation in adapt mode (volumePct, weightPct, RIR+1).
          let finalExSets = workSets.length;
          let finalExRir = effectiveRir;
          if (mode === 'adapt' && weekGraded.length > 0) {
            const gradedInj = weekGraded.find((gi) => normalizeBBMuscle((gi as any).muscle || '') === muscle);
            if (gradedInj) {
              const volPct = Number.isFinite((gradedInj as any).volumePct) ? Number((gradedInj as any).volumePct) : 0.7;
              const wtPct = Number.isFinite((gradedInj as any).weightPct) ? Number((gradedInj as any).weightPct) : 0.8;
              const reduced = Math.max(1, Math.round(workSets.length * volPct));
              workSets.splice(reduced);
              for (const ws of workSets) {
                if (ws.weight > 0) ws.weight = Math.round(ws.weight * wtPct * 10) / 10;
                ws.rir = Math.min(5, (ws.rir ?? finalExRir) + 1);
              }
              finalExSets = workSets.length;
              finalExRir = Math.min(5, finalExRir + 1);
            }
          }

          const ex: BBExercise = {
            name: finalExName,
            muscle,
            role: isPrimary ? 'primary' : 'accessory',
            character,
            sets: finalExSets,
            repsRange: [targetReps, targetReps + 2],
            rir: finalExRir,
            workSets,
            restSeconds,
            comment: `${isPrimary ? '🎯 Основное' : '📌 Добивочное'}: ${muscle}. ${finalExSets}×${targetReps} @${workSets[0]?.weight ?? Math.round(workMaxVal * pct)}кг, RIR ${finalExRir}.${isSubstituted ? ' ⚠ Замена (было: ' + exSpec.name + ').' : ''}${isFocus ? ' ⭐ Фокус.' : ''} ${formatExerciseInstructions({ exerciseName: finalExName, muscle, role: isPrimary ? 'primary' : 'accessory', trainingFocus: input.trainingFocus, restSeconds })}`,
            executionProfile: buildExerciseInstructions({
              exerciseName: finalExName,
              muscle,
              role: isPrimary ? 'primary' : 'accessory',
              trainingFocus: input.trainingFocus,
              restSeconds,
            }),
            warmupSets: isPrimary
              ? (() => {
                  const w = Math.round(workMaxVal * pct);
                  if (w <= 0) return [];
                  const steps = w <= 60 ? 2 : w <= 100 ? 3 : 4;
                  const wu: { load: number; reps: number }[] = [];
                  for (let i = 1; i <= steps; i++)
                    wu.push({ load: Math.round(w * (0.3 + (0.55 / steps) * i)), reps: Math.max(4, 12 - i * 2) });
                  return wu;
                })()
              : [],
          };
          return ex;
        })
        .filter(Boolean) as BBExercise[];
      // Сортировка: primary первыми, accessory после.
      // Внутри каждой группы — по strengthRank (barbell > dumbbell > machine > cable > one-arm).
      const cycleStrengthRank = (ex: BBExercise): number => {
        const cat = EXERCISE_CATALOG.find((e) => e.name === ex.name);
        if (!cat) return 5;
        const n = (ex.name || '').toLowerCase();
        const eq = String(cat.equipment || '').toLowerCase();
        if (/одной рукой|одной руке|single.?arm|unilateral/i.test(n)) return 7;
        if (cat.type !== 'compound') return 6;
        if (eq.includes('barbell') || eq.includes('smith')) return 1;
        if (eq.includes('dumbbell')) return 2;
        if (eq.includes('machine')) return 3;
        if (eq.includes('cable')) return 4;
        if (eq.includes('bodyweight') || eq.includes('suspension')) return 5;
        return 5;
      };
      // Determine session tag from actual exercises (BEFORE tidy, so tidy can use it)
      const dayMuscles = [...new Set(exercises.map((e) => e.muscle))];
      const sessionTag = classifySessionTag(dayMuscles);
      // Determine session character from exercises
      const hasHeavy = exercises.some((e) => e.character === 'тяж');
      // Faithful: сохраняем оригинальный порядок программы (не переупорядочиваем).
      // Adapt: tidy с sessionTag → orderSessionExercises ставит lead-muscle compound первым.
      if (mode !== 'faithful') {
        const _tidy = tidySessionExercises(exercises, undefined, sessionTag, undefined, input.methodology);
        exercises.length = 0;
        exercises.push(..._tidy);
      }
      const session: BBSession = {
        day: dayIdx + 1,
        weekOffset: (w - 1) * daysPerWeek + dayIdx + 1,
        character: hasHeavy ? 'тяж' : 'памп',
        sessionTag,
        exercises,
      };
      return session;
    });

    // Apply deload if this week is a deload week
    const isDeload = effDeloadWeeks.includes(w);
    if (isDeload) {
      // Волна-2.3: единый resolver BB-протокола (неизвестный токен → pump,
      // без undefined-краша); Волна-1.10 (Delphi): упражнения СОХРАНЯЮТСЯ.
      const protocol = resolveDeloadProtocol(deloadType);
      const deloadWeek = applyDeloadToWeek({ week: w, sessions }, protocol);
      sessions.splice(0, sessions.length, ...deloadWeek.sessions);
      rationale.push(`🔋 Разгрузка нед ${w}: ${protocol.description} — ${protocol.instructions}`);
    }

    // Phase labels: deload-недели по meta.deloadWeeks, остальное 30/70
    // (accumulation → intensification). Фазы нужны финализатору (bbRir/
    // repShift/tempoFor читают phaseMap) — P2-13 матрица ждёт «фазы везде»
    // для cycle-пути, как в generic buildBBPlan.
    // Двойной делод невозможен (нужен ACWR-гейт). Пиковую фазу НЕ ставим:
    // BB-циклы (mass) не пикают по фазам buildBBPlan — метка 'peaking' на
    // последних неделях давала ложные taper_volume_increased в валидаторе
    // (объём гипертрофийного цикла к финалу растёт, а не падает).
    const weekPhase = isDeload ? 'deload' : w <= Math.ceil(totalWeeks * 0.3) ? 'accumulation' : 'intensification';

    weeks.push({ week: w, phase: weekPhase, deload: isDeload, isDeloadLike: isDeload, sessions });
  }

  // Compute rotationMuscleVolume
  const rotationMuscleVolume: Record<string, number> = {};
  for (const w of weeks) {
    for (const sess of w.sessions) {
      for (const ex of sess.exercises) {
        rotationMuscleVolume[ex.muscle] = (rotationMuscleVolume[ex.muscle] || 0) + ex.sets;
      }
    }
  }

  // Build pattern info from cycle metadata
  const pattern = {
    id: meta.id,
    name: meta.title,
    description: meta.description || '',
    rotationDays: 7,
    sessionsPerRotation: daysPerWeek,
    level: [meta.level || 'advanced'],
    schedule: week1Days.map((_, i) => ({
      kind: 'тренировка' as const,
      character: null,
      sessionTag: [
        'Upper',
        'Lower',
        'Push',
        'Pull',
        'Legs',
        'FullBody',
        'Arms',
        'Shoulders',
        'ChestBack',
        'ShouldersArms',
      ][i % 10],
    })),
  };

  if (mode !== 'faithful') rationale.push(SESSION_TIDY_RATIONALE);
  let finalPlan: BBPlan = { pattern, weeks, rotationMuscleVolume, rationale };

  // L8: ACWR из реальных sRPE-сессий пользователя (PED-логика первого режима):
  // mode 1 (buildBBPlan) рассчитывает acwrRatio = computeAcwr() и подаёт в
  // applyPostPhaseProcessing → авто-делод при >1.5. Mode 2 раньше передавал acwrRatio=1
  // (хардкод) → авто-делод никогда не срабатывал. Теперь — единый расчёт.
  const acwrInfo = computeAcwrCyclePlan();
  const acwrRatio = acwrInfo.ratio;
  if (acwrRatio > 1.3) {
    rationale.push(`⚠ ACWR=${acwrRatio.toFixed(2)} (${acwrInfo.zone}) → план может потребовать разгрузочной недели`);
  }

  // Применяем пост-обработку (техники/авто-делод/загрузка/авторег) — как в buildBBPlan.
  // Только в adapt: faithful сохраняет программу как есть (без изменения объёма/RIR/делода).
  // ACWR-warning показывается в обоих режимах (см. выше).
  if (
    mode === 'adapt' &&
    ((intensityTechnique && intensityTechnique !== 'none') ||
      weakPoints.length > 0 ||
      loadStrategy ||
      autoDeload ||
      autoRegResult)
  ) {
    finalPlan = applyPostPhaseProcessing({
      plan: finalPlan,
      totalWeeks,
      workMax,
      loadStrategy: loadStrategy as LoadStrategy,
      autoDeload,
      deloadType,
      acwrRatio, // ← теперь единый расчёт ACWR с mode 1
      autoRegResult,
      skipPhaseRedistribution: true,
      // 'none' — явный запрет; undefined означал бы «возьми дефолт фазы».
      intensityTechnique: intensityTechnique === 'none' ? 'none' : intensityTechnique,
      weakPoints: weakPoints.length > 0 ? weakPoints : undefined,
    });
  }

  // Plan-vs-fact feedback is shared with generic BB generation. Faithful
  // intentionally remains source-preserving; adapt consumes the same diary
  // data and double-progression strategy as the generic path.
  if (mode === 'adapt') {
    if ((input as any).planStartWeek && !(finalPlan as any).planStartWeek) {
      (finalPlan as any).planStartWeek = (input as any).planStartWeek;
    }
    const workoutSessions = loadWorkoutSessions();
    if (workoutSessions.length > 0) {
      finalPlan = applyFeedbackToBuild(finalPlan, workoutSessions, workMax, loadStrategy as LoadStrategy);
      const volCorr = applyDiaryVolumeCorrection(finalPlan, workoutSessions);
      if (volCorr.changes.length > 0) finalPlan = volCorr.plan;
      const plateau = autoReplaceOnPlateau(finalPlan, workoutSessions, {
        equipment,
        avoidAxialLoad: effAvoidAxialCycle,
        excludedExercises,
        mobilityRestrictions: effCycleMob,
      });
      if (plateau.changes.length > 0) {
        finalPlan = plateau.plan;
        rationale.push(...plateau.changes);
      }
    }
  }

  // Volume-landmarks (единый источник, как в generic split)
  const pedMrvMult = pedAdapt.combinedMrvMultiplier ?? 1;
  // P0-4 (audit 2026-08): применяем eccentricMult к primary-упражнениям (только в adapt)
  if (mode === 'adapt') {
    finalPlan = applyEccentricOverloadToPlan(finalPlan, input.eccentricMult);
  }
  // 🔁 Донорское перераспределение специализации (adapt): слой поверх
  // рассчитанного объёма, базовые коэффициенты не меняются.
  if (mode === 'adapt' && specSchedule.active) {
    const tradeoffMrvByMuscle: Record<string, number> = {};
    // Parity с generic (bb-builder mrvByMuscle): капы целей специализации
    // поднимаются specMrv (weak ×1.2 / focus ×1.3) — иначе перенос объёма
    // в цель упирался бы в базовый MRV и «съедался» капом переноса.
    const tradeoffTargets = Array.from(new Set(specSchedule.blocks.flatMap((b) => b.targets)));
    const tradeoffSpecRes = {
      targets: tradeoffTargets,
      focus: specSchedule.focus,
      weak: tradeoffTargets,
      active: tradeoffTargets.length > 0,
    };
    for (const [m, lm] of Object.entries(allLandmarks)) {
      tradeoffMrvByMuscle[m] = Math.round((lm as any).mrv * mrvMult * specializationMrvFactor(m, tradeoffSpecRes));
    }
    const capLevel = String(level);
    const tradeoffReports = applyTradeoffToPlan(
      finalPlan,
      (w) => tradeoffForWeek(specSchedule, w),
      (w) => specResForWeekSchedule(specSchedule, w).targets,
      {
        level,
        mrvByMuscle: tradeoffMrvByMuscle,
        workMax,
        equipment,
        maxExercisesPerSession: centralizedSessionLimits({ level: capLevel, trainingYears: input.trainingYears })
          .maxExercises,
        maxWorkingSetsPerSession: centralizedSessionLimits({ level: capLevel, trainingYears: input.trainingYears })
          .maxWorkingSets,
      },
    );
    for (const report of tradeoffReports) {
      if (report.removedSets > 0 || report.transferredSets > 0) {
        rationale.push(
          `🔁 Донорское перераспределение (нед ${report.week}): доноры [${report.donors.join(', ')}] — снято ${ruCount(report.removedSets, RU_SETS)}, перенесено ${report.transferredSets}, не использовано ${report.unusedSets}${report.notes.length ? ` (${report.notes.join('; ')})` : ''}.`,
        );
      }
    }
  }
  const volumeLandmarks = getBBVolumeLandmarks(finalPlan, level, pedMrvMult);

  // muscleFrequency: вычислить из дней недели 1 — сколько раз каждая мышца тренируется
  const muscleFrequency: Record<string, number> = {};
  for (const day of week1Days) {
    const dayMuscles = new Set<string>();
    for (const exSpec of day.exercises) {
      const bbRep = replacePLForBB(exSpec.name, exSpec.group || muscleGroupFromExName(exSpec.name, EXERCISE_CATALOG));
      if (!bbRep) continue;
      const muscle = muscleGroupFromExName(bbRep.name, EXERCISE_CATALOG);
      if (!excludedMuscles.has(muscle)) dayMuscles.add(muscle);
    }
    for (const m of dayMuscles) {
      muscleFrequency[m] = (muscleFrequency[m] || 0) + 1;
    }
  }

  // Строгий A/B (adapt-only; faithful дословно — флаг игнится).
  if (mode === 'adapt' && input.abPatternRotation) stashAbAvoidForWeekSessions(finalPlan.weeks);
  const cyclePedMethod = !suppressPedCycle && peds.length > 0
    ? recommendPEDMethodology({
        peds: peds as any,
        pedDoses: pedDoses || {},
        level,
        goal: input.goal,
        focus: input.trainingFocus,
        targetMuscles: specRes?.active ? specRes.targets : [],
        totalWeeks: totalWeeks,
        phaseOverride: input.pedPhaseOverride || 'auto',
        estradiolPgMl: input.estradiolPgMl,
      })
    : null;
  const lowE2CycleGuard = Number.isFinite(input.estradiolPgMl) && (input.estradiolPgMl as number) < 15;
  const cycleJointGuard = !!cyclePedMethod?.jointGuard || lowE2CycleGuard;
  const cycleSoloInsulin = !!cyclePedMethod?.insulinSafety?.soloWithoutAasGh;
  const cycleVolumeScheme = resolveCycleVolumeScheme(input.volumeScheme, {
    mode,
    level,
    jointGuard: cycleJointGuard,
    soloInsulin: cycleSoloInsulin,
    rationale,
  });
  const cycleFst7Seven = cycleVolumeScheme === 'fst7' && mode === 'adapt';

  // Предписанные цели объёма по ВСЕМ мышцам (паритет с generic) — только adapt.
  const cycleVolumeTargets =
    mode === 'adapt'
      ? buildCycleVolumeTargets(allLandmarks as any, {
          level,
          trainingYears: input.trainingYears,
          onCourse,
          peds,
          courseIntensity,
          volumeRegime,
          goal: input.goal,
          volumeGoal: input.volumeGoal,
          labMrvMultiplier: input.labMrvMultiplier,
          nutritionRecoveryMult: nutritionMult * recoveryMult * ageMultCycle * cycleDayMult,
          trainingVolumeMode: (input as any).trainingVolumeMode,
          muscleFrequency,
          doseAwareMrv: pedAdapt.combinedMrvMultiplier,
        })
      : undefined;
  const cycleMrvByMuscle: Record<string, number> | undefined =
    mode === 'adapt'
      ? (() => {
          const mrvMap: Record<string, number> = {};
          for (const [m, lmRaw] of Object.entries(
            allLandmarks as Record<string, { mrv?: number; mev?: number } | undefined>,
          )) {
            const lm = lmRaw as { mrv?: number; mev?: number } | undefined;
            if (!lm?.mrv) continue;
            let capMrv = Math.round((lm as any).mrv * mrvMult);
            if ((input as any).trainingVolumeMode === 'high') {
              const boost = level === 'enhanced' && (input.trainingYears ?? 0) >= 6 ? 1.35 : level === 'enhanced' ? 1.3 : 1.25;
              capMrv = Math.round(capMrv * boost);
            }
            if (input.sex === 'female' && (m === 'glutes' || m === 'hamstrings')) capMrv = Math.round(capMrv * 1.2);
            mrvMap[m] = capMrv;
          }
          raiseBackCapToOwnerCanon(mrvMap, {
            level,
            trainingYears: input.trainingYears,
            onCourse,
            courseIntensity: input.courseIntensity,
          });
          const specTargets = new Set([...weakPoints, ...specSchedule.blocks.flatMap((b) => b.targets)]);
          for (const t of specTargets) {
            const lm = (allLandmarks as any)[t];
            if (lm?.mrv)
              mrvMap[t] = Math.round(
                mrvMap[t] * specializationMrvFactor(t, specResForWeekSchedule(specSchedule, 1)) || mrvMap[t],
              );
          }
          return mrvMap;
        })()
      : undefined;

  const finalized = finalizeBBPlan(
    {
      ...finalPlan,
      ...(cycleVolumeTargets ? { volumeTargets: cycleVolumeTargets } : {}),
      ...(cycleMrvByMuscle ? { mrvByMuscle: cycleMrvByMuscle } : {}),
      volumeLandmarks,
      muscleFrequency,
      // Ф1.1: цикл управляет своей периодизацией (meta.deloadWeeks или выведенные
      // делоды Ф3.1) — авто-taper финализатора не накладывается поверх.
      sourceDeloads: effDeloadWeeks.length > 0 ? true : undefined,
      // Контекст специализации/лимитов сохраняется для повторной финализации.
      specializationSchedule: specSchedule,
      priorityMuscles: [
        ...new Set([
          ...weakPoints,
          ...specSchedule.blocks.flatMap((b) => b.targets),
          ...(focusGroup ? [focusGroup] : []),
        ]),
      ],
      mrvMultiplier: mrvMult,
      maxWorkingSets: centralizedSessionLimits({
        level,
        trainingYears: input.trainingYears,
        peds,
        pedDoses,
        courseIntensity,
        volumeRegime,
      }).maxWorkingSets,
      maxExercises: centralizedSessionLimits({
        level,
        trainingYears: input.trainingYears,
        peds,
        pedDoses,
        courseIntensity,
        volumeRegime,
      }).maxExercises,
      gradedMuscles: [...new Set(gradedInjuries.map((inj) => inj.muscle))],
      mobilityRestrictions: input.mobilityRestrictions,
      volumeScheme: cycleVolumeScheme,
    },
    {
      // G8-tail: личная калибровка MEV должна доезжать и до ГАРДОВ финалайзера.
      // Цели уже учли её через withMEVCalibration(allLandmarks); без проброса
      // гарды floor/feeder/repair спорили бы с целями о разных цифрах.
      mevCalibration: loadMEVCalibration(),
      reorder: mode !== 'faithful',
      expandAllMuscles: mode === 'adapt',
      priorityMuscles: [
        ...new Set([
          ...weakPoints,
          ...specSchedule.blocks.flatMap((b) => b.targets),
          ...(focusGroup ? [focusGroup] : []),
        ]),
      ],
      specializationSchedule: specSchedule,
      methodology: input.methodology,
      // Паритет с generic-путём: goal управляет порядком (strength_mass/cut),
      // sex включает женские минимумы и female-проходы финалайзера. Без
      // проброса цикловой adapt-путь терял goal-aware порядок и женские полы.
      goal: input.goal as BBFinalizeOptions['goal'],
      sex: input.sex,
      level,
      volumeGoal,
      // Phase invariants are safety checks, not an adaptive rewrite. Faithful
      // keeps exercise selection/order but still receives deload validation.
      phaseSafety: true,
      controlledRotation: mode !== 'faithful',
      equipment,
      excludedExercises,
      avoidAxialLoad,
      allowStrengthLifts: input.allowStrengthLifts,
      excludedMuscles: [...excludedMuscles],
      gradedMuscles: [...new Set(gradedInjuries.map((inj) => inj.muscle))],
      gradedInjuries: gradedInjuries.map((inj) => ({
        muscle: inj.muscle,
        exclude: inj.exclude,
        weightPct: inj.weightPct,
        volumePct: inj.volumePct,
        repsCap: inj.repsCap,
      })),
      mobilityRestrictions: input.mobilityRestrictions,
      ensureMinimumVolume: mode !== 'faithful',
      workMax,
      mrvMultiplier: mrvMult,
      checkOrder: mode !== 'faithful',
      preserveSource: mode === 'faithful',
      trainingYears: input.trainingYears,
      bodyweightCapability: input.bodyweightCapability,
      // Проход 17: режим (пептиды/курс) — финализатор масштабирует MRV той же кривой,
      // иначе IGF1-цели ×1.24 срезались натуральным weeklyCapFor.
      volumeRegime,
      // Явный флаг режима — в контекст финализатора (quality-weekly читает его
      // как «факт сборки»; без него фазовый off терялся при повторной оценке).
      onCourse,
      supersetMode: (input as any).supersetMode,
      volumeScheme: cycleVolumeScheme,
      fst7Seven: cycleFst7Seven,
      // Явный 'none' в UI — запрет авто-техник, а не «не выбрано».
      autoIntensityTechniques: intensityTechnique !== 'none',
    },
  );
  // Прямое расширение до предписанных целей (все мышцы) — до MRV-трима ниже.
  if (mode === 'adapt' && cycleVolumeTargets) {
    const expandCaps: Record<string, number> = {};
    for (const [m, lm] of Object.entries(allLandmarks as any)) {
      const l = lm as any;
      if (l?.mrv) {
        let capMrv = Math.round(l.mrv * mrvMult);
        if ((input as any).trainingVolumeMode === 'high') {
          const boost = level === 'enhanced' && (input.trainingYears ?? 0) >= 6 ? 1.35 : level === 'enhanced' ? 1.3 : 1.25;
          capMrv = Math.round(capMrv * boost);
        }
        expandCaps[m] = capMrv;
      }
    }
    if (input.sex === 'female') {
      if (expandCaps.glutes) expandCaps.glutes = Math.round(expandCaps.glutes * 1.2);
      if (expandCaps.hamstrings) expandCaps.hamstrings = Math.round(expandCaps.hamstrings * 1.2);
    }
    raiseBackCapToOwnerCanon(expandCaps, {
      level,
      trainingYears: input.trainingYears,
      onCourse,
      courseIntensity: input.courseIntensity,
    });
    expandPlanToTargets(finalized, cycleVolumeTargets, {
      level,
      trainingYears: input.trainingYears,
      onCourse,
      caps: expandCaps,
      maxWorkingSets: centralizedSessionLimits({
        level,
        trainingYears: input.trainingYears,
        peds,
        pedDoses,
        courseIntensity,
        volumeRegime,
      }).maxWorkingSets,
    });
  }
  (finalized as any).trainingVolumeMode = (input as any).trainingVolumeMode || 'standard';
  (finalized as any).level = level;
  (finalized as any).volumeScheme = cycleVolumeScheme;
  (finalized as any).volumeGoal = input.volumeGoal;
  (finalized as any).goal = input.goal;
  (finalized as any).trainingFocus = input.trainingFocus;
  (finalized as any).methodology = input.methodology;
  (finalized as any).methodologyApplied = mode !== 'faithful';
  (finalized as any).trainingYears = input.trainingYears;
  (finalized as any).courseIntensity = courseIntensity;
  (finalized as any).workMax = { ...workMax };
  (finalized as any).inputSnapshot = {
    level: input.level,
    goal: input.goal,
    workMax: { ...inputWorkMax },
    trainingVolumeMode: (input as any).trainingVolumeMode || 'standard',
    volumeGoal: input.volumeGoal,
    trainingFocus: input.trainingFocus,
    methodology: input.methodology,
    trainingYears: input.trainingYears,
    courseIntensity,
    fewerCompound: input.fewerCompound,
    rotationMode: input.rotationMode,
    abPatternRotation: input.abPatternRotation,
    intensityLevel: input.intensityLevel,
    avoidAxialLoad: input.avoidAxialLoad,
    equipment: input.equipment,
    injuries: input.injuries,
    mobilityRestrictions: input.mobilityRestrictions,
    favoriteExercises: input.favoriteExercises,
    excludedExercises: input.excludedExercises,
    autoDeload: input.autoDeload,
    deloadType: input.deloadType,
    loadStrategy: input.loadStrategy,
    eccentricMult: input.eccentricMult,
    calorieSurplus: input.calorieSurplus,
    proteinPerKg: input.proteinPerKg,
    labMrvMultiplier: input.labMrvMultiplier,
    labWarnings: (input as any).labWarnings,
    labIntensityNote: (input as any).labIntensityNote,
    planStartWeek: (input as any).planStartWeek,
    supersetMode: (input as any).supersetMode,
    volumeScheme: (input as any).volumeScheme,
    bodyFat: input.bodyFat,
    targetBodyFat: input.targetBodyFat,
    leanMass: input.leanMass,
    age: input.age,
    cycleDay: input.cycleDay,
    hrvMs: input.hrvMs,
    sleepHours: input.sleepHours,
    stressLevel: input.stressLevel,
    weakPoints: input.weakPoints,
    focusGroup: input.focusGroup,
    specialization: input.specialization,
    availablePlates: input.availablePlates,
    rehabMuscles: input.rehabMuscles,
    rehabWeekStart: input.rehabWeekStart,
    dcMode: input.dcMode,
    tempoProfile: input.tempoProfile,
    mesoTemplate: input.mesoTemplate,
    maxSessionMinutes: input.maxSessionMinutes,
    pedPhase: input.pedPhase,
    pedPhaseOverride: input.pedPhaseOverride,
    estradiolPgMl: input.estradiolPgMl,
    bannedPatterns: input.bannedPatterns,
    vbt: input.vbt,
    dupMode: input.dupMode,
    dupMuscles: input.dupMuscles,
    cycleLength: input.cycleLength,
    wearable: input.wearable ? true : undefined,
  };
  if (mode === 'adapt') {
    const mrvByMuscle: Record<string, number> = cycleMrvByMuscle ? { ...cycleMrvByMuscle } : {};
    const floorSetsFor = (muscle: string, ex: any): number => {
      const cap = perExerciseCap(level, muscle, input.trainingYears, onCourse);
      return Math.min(2, cap);
    };
    if (
      (input as any).volumeRamp === 'preloaded' &&
      finalized.weeks[0] &&
      finalized.weeks[0].phase !== 'deload' &&
      (finalized.weeks[0].phase as string) !== 'resensitization'
    ) {
      for (const s of finalized.weeks[0].sessions) {
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          e.sets = Math.max(1, Math.round(e.sets * 1.12));
        }
      }
      finalized.rationale.push('🚀 Вход «Сразу разогнанный»: стартовая неделя увеличена до целевого объёма.');
    }
    for (const w of finalized.weeks) {
      const isDeloadWeek = w.phase === 'deload' || (w as any).deload === true;
      const caps: Record<string, number> = { ...mrvByMuscle };
      const weekRes = specResForWeekSchedule(specSchedule, w.week);
      for (const t of weekRes.targets) {
        const lm = (allLandmarks as any)[t];
        if (lm?.mrv) {
          let baseCap = Math.round(lm.mrv * mrvMult);
          if ((input as any).trainingVolumeMode === 'high') {
            const boost = level === 'enhanced' && (input.trainingYears ?? 0) >= 6 ? 1.35 : level === 'enhanced' ? 1.3 : 1.25;
            baseCap = Math.round(baseCap * boost);
          }
          if (input.sex === 'female' && (t === 'glutes' || t === 'hamstrings')) baseCap = Math.round(baseCap * 1.2);
          caps[t] = Math.round(baseCap * specializationMrvFactor(t, weekRes));
        }
      }
      normalizeWeekMrv(w.sessions, caps, isDeloadWeek, { level, trainingYears: input.trainingYears, onCourse });
      // Эффективный трим: валидатор меряет direct+indirect против plan.mrvByMuscle.
      // Ключи aggregateBBVolume канонические (core→abs, delt_*→shoulders), а
      // e.muscle может быть сырым — матчим через trueMuscleOf.
      // Аудит 2026-10: допуск должен совпадать с валидатором бит-в-бит — иначе
      // cycle/program-планы резались на ~15% жёстче, чем измеряет validateBBPlan
      // (generic-путь и validator используют cap × BB_MRV_TOLERANCE, цели
      // специализации — cap × 1.2; здесь стоял строгий `> cap`).
      const weekSpecSet = new Set(weekRes.targets.map((t) => String(t || '').toLowerCase()));
      const tolFor = (muscle: string): number => {
        const isSpecTarget = weekSpecSet.has(muscle) || (/^delt_/.test(muscle) && weekSpecSet.has('shoulders'));
        return isSpecTarget ? 1.2 : BB_MRV_TOLERANCE;
      };
      for (let guard = 0; guard < 40; guard++) {
        const vol = aggregateBBVolume(w.sessions);
        let worst: { muscle: string; over: number; cap: number } | null = null;
        for (const [muscle, values] of Object.entries(vol)) {
          const cap = caps[muscle] || mrvByMuscle[muscle];
          if (cap > 0 && values.effectiveSets > cap * tolFor(muscle)) {
            const over = values.effectiveSets - cap * tolFor(muscle);
            if (!worst || over > worst.over) worst = { muscle, over, cap };
          }
        }
        if (!worst) break;
        const canon = (e: any): string => {
          try {
            return trueMuscleOf(e as any) || e.muscle;
          } catch {
            return e.muscle;
          }
        };
        // Кандидаты на срез: изоляции/accessory этой мышцы, не primary, с сетами > floor.
        // Схемные финишеры (FST-7/GVT/8×8) — назначенный протокол, не режем.
        const all = w.sessions.flatMap((s) =>
          s.exercises.filter(
            (e: any) =>
              !(e as any).warmupActivator &&
              !SCHEME_MARK_RE.test(String((e as any).comment || '')) &&
              (canon(e) === worst!.muscle || isDirectContributor(e, worst!.muscle)),
          ),
        );
        const cands = all
          .filter((e: any) => e.role !== 'primary' && e.sets > floorSetsFor(worst!.muscle, e))
          .sort((a: any, b: any) => a.sets - b.sets);
        if (cands.length > 0) {
          const victim = cands[0];
          victim.sets -= 1;
          if (Array.isArray(victim.workSets) && victim.workSets.length > victim.sets)
            victim.workSets = victim.workSets.slice(0, victim.sets);
        } else if (all.length > 1) {
          // Ф1.1: все по floor, перебор остался — убрать последнее accessory
          // упражнение мышцы целиком (сохраняем ≥1 упражнение/мышцу/неделю).
          const removable = all.filter((e: any) => e.role !== 'primary');
          if (removable.length === 0) break;
          const victim = removable[removable.length - 1];
          const s = w.sessions.find((ss) => ss.exercises.includes(victim));
          if (s) s.exercises = s.exercises.filter((e: any) => e !== victim);
        } else {
          break;
        }
      }
    }
    syncBBPlanSetShape(finalized);
    // Честный кап на плане — валидатор меряет против него (паритет с buildBBPlan).
    (finalized as any).mrvByMuscle = mrvByMuscle;
    // Ф1.1: цикл управляет своей периодизацией (meta.deloadWeeks) — авто-taper
    // финализатора не накладывается поверх (taper W2-W4 рабочего мезоцикла).
    if (meta.deloadWeeks?.length) (finalized as any).sourceDeloads = true;
  }
  if (mode === 'adapt') {
    // J: тот же класс, что и у программа-пути — `expandPlanToTargets` и MRV-трим
    // меняют сеты уже после назначения схемы объёма, а комментарий продолжал
    // обещать протокол. Замер: до 56 упражнений на цикл с «GVT 10×10» при
    // 4 сетах в плане (gironda — до 52, fst7 — до 8); generic/программа-путь
    // после своих сверок дают 0.
    {
      const schemeFix = reconcileSchemeComments(finalized as any, {
        reason: (a, m) => `после сборки цикла: ${a} из ${m} сетов`,
      });
      if (schemeFix.fixed > 0) {
        const parts: string[] = [];
        if (schemeFix.aspects.sets) parts.push(`${schemeFix.aspects.sets} — сеты`);
        if (schemeFix.aspects.reps) parts.push(`${schemeFix.aspects.reps} — повторы`);
        if (schemeFix.aspects.rest) parts.push(`${schemeFix.aspects.rest} — отдых`);
        finalized.rationale.push(
          `🎛 Схема объёма: у ${schemeFix.fixed} упр. комментарий приведён к факту после сборки цикла (${parts.join(', ')}).`,
        );
      }
    }
    if (input.rehabMuscles && input.rehabMuscles.length > 0) {
      const rehabResult = applyRehabToPlan(finalized as any, input.rehabMuscles, input.rehabWeekStart ?? 1);
      if (rehabResult.changes.length > 0) {
        for (const m of input.rehabMuscles) finalized.rationale.push(rehabNotes(m, input.rehabWeekStart ?? 1));
      }
    }
    if (input.tempoProfile && input.tempoProfile !== 'auto') {
      for (const w of finalized.weeks) {
        if ((w as any).phase === 'deload' || (w as any).deload) continue;
        for (const s of w.sessions) {
          for (const e of s.exercises) {
            if ((e as any).warmupActivator) continue;
            const tSpec = tempoFor((e.character || 'памп') as any, undefined, (w as any).phase, e.name, {
              tempoProfile: input.tempoProfile,
              eccentricMult: input.eccentricMult,
            });
            (e as any).tempoSpec = tSpec.notation;
            for (const ws of e.workSets || []) (ws as any).tempo = tSpec.notation;
          }
        }
      }
    }
    if (input.vbt && Number.isFinite(input.vbt.bestVelocity) && Number.isFinite(input.vbt.lastVelocity)) {
      const vbtRec = bbVbtRecommendation(
        input.vbt.lift || '',
        input.vbt.bestVelocity,
        input.vbt.lastVelocity,
        input.vbt.weightKg,
        { goal: input.goal === 'strength_mass' ? 'strength' : 'mass' },
      );
      finalized.rationale.push(`⚡ VBT: ${vbtRec.recommendation}`);
      const vMult = vbtRec.lossPct >= 40 ? 0.8 : vbtRec.lossPct >= 25 ? 0.9 : 1;
      const rShift = vbtRec.lossPct >= 40 ? 2 : vbtRec.lossPct >= 25 ? 1 : 0;
      if (vMult < 1 && finalized.weeks[0] && (finalized.weeks[0] as any).phase !== 'deload') {
        for (const s of finalized.weeks[0].sessions) {
          for (const e of s.exercises) {
            if ((e as any).warmupActivator) continue;
            e.sets = Math.max(1, Math.round((e.sets || 0) * vMult));
            e.rir = Math.min(5, (Number(e.rir) || 2) + rShift);
            if (Array.isArray(e.workSets)) {
              e.workSets = e.workSets.slice(0, e.sets);
              for (const ws of e.workSets) ws.rir = e.rir;
            }
          }
        }
      }
    }
    // Pre-exhaust: −10 % базы только там, где изоляция-праймер реально осталась
    // перед компаундом той же мышцы в выданной сессии. Generic-путь делает это
    // в конце buildBBPlan; cycle/program-путь финализирует план здесь, поэтому
    // без этого pass'а методика меняла только порядок, но не вес базы.
    if (input.methodology === 'pre_exhaust') applyPreExhaustLoadsToPlan(finalized);
    if (input.dupMode && input.dupMode !== 'none' && level !== 'beginner') {
      const dupPlan = applyDUPOverlay(finalized, {
        mode: input.dupMode,
        cycleDays: input.dupMode === 'full_dup' ? 3 : 2,
        muscles: input.dupMuscles && input.dupMuscles.length ? input.dupMuscles : undefined,
      });
      finalized.weeks = dupPlan.weeks;
      finalized.rationale = dupPlan.rationale;
    }
    if (input.availablePlates?.length) {
      applyPlateRoundingToPlan(finalized as any, input.availablePlates, 20);
    }
    applyLateMethodologyEnforcement(finalized, input.methodology, input.tempoProfile);
    enforceMaxSessionMinutes(finalized, input.maxSessionMinutes, input.methodology);
    // Аудит Y: после недельного MRV-трима план меняет состав/сеты уже ПОСЛЕ
    // finalizeBBPlan, поэтому снимки факта (weeklyVolume/validation/fatigueReport/
    // expandedSummary/report) описывали до-тримовую версию. Замер: cycle-08 —
    // 59/175 ячеек объёма, 90 issue в validation против 51 фактических,
    // 30/72 сессий fatigue; program-путь — 9/42, 25 против 11, 6/12.
    refreshBBPlanSnapshots(finalized, {
      validationOptions: {
        level,
        trainingYears: input.trainingYears,
        equipment,
        excludedExercises,
        excludedMuscles: [...excludedMuscles],
        avoidAxialLoad,
        checkOrder: true,
        methodology: input.methodology,
        specializationTargets: (finalized as any).priorityMuscles,
        onCourse,
        trainingVolumeMode: (input as any).trainingVolumeMode,
        maxWorkingSets: (finalized as any).maxWorkingSets,
        maxExercises: (finalized as any).maxExercises,
      },
      specTargets: (finalized as any).priorityMuscles || [],
      canonicalMuscle: (m: string) => WEAK_TO_MUSCLE[m] || m,
      refreshFrequency: true,
      // Паритет с билдером: строки «⚠ Валидация» в rationale тоже к факту —
      // иначе после среза в тексте остаются предупреждения, которых уже нет.
      refreshValidationRationale: true,
      refreshRotationRationale: true,
    });
  } else {
    finalized.report = buildBBPlanReport(finalized);
  }
  return finalized;
}

// ──────────────────────────────────────────────────────────────────────
// DIRECT CONVERTER: FullProgram → BBPlan (FAITHFUL MODE).
// Использует ВСЕ недели из program.weeks[], сохраняя реальную прогрессию,
// RIR/множители/фазы (!), warmup/rest/reps/notes/progression каждого упражнения.
// Не пересоздаёт недели из week1 — это устраняет искажение готовых программ.
// ──────────────────────────────────────────────────────────────────────

export interface ProgramToBBPlanOpts {
  workMax: Record<string, number>;
  weakPoints?: string[];
  focusGroup?: string;
  injuries?: Injury[];
  intTechnique?: IntensityTechnique;
  autoDeload?: boolean;
  deloadType?: DeloadType;
  loadStrategy?: LoadStrategy;
  autoRegResult?: { volumeMultiplier: number; topSetPctMultiplier: number; rirShift: number; deload?: boolean };
  favoriteExercises?: string[];
  excludedExercises?: string[];
  avoidAxialLoad?: boolean;
  equipment?: string[];
  peds?: PED[];
  pedDoses?: Record<string, number>;
  /** Проход 17: явный режим фармы (true — курс, false — фаза off). Не задан —
   *  режим выводится из peds/pedDoses общим правилом `bb-ped-profile`. */
  onCourse?: boolean;
  courseIntensity?: CourseIntensity;
  level?: string;
  trainingYears?: number;
  trainingVolumeMode?: 'standard' | 'high';
  /** Способность к bodyweight-упражнениям (подтягивания при отсутствии → pulldown). */
  bodyweightCapability?: {
    pullUpsStrict?: number;
    chinUpsStrict?: number;
    dipsStrict?: number;
    pushUpsStrict?: number;
    weightedPullUpLoad?: number;
    assistedPullUpLoad?: number;
  };
  volumeGoal?: BBVolumeGoal;
  /**
   * G1: сценарий входа в мезоцикл для program-пути (паритет с generic).
   * 'standard' (дефолт) = прежнее поведение (рампа 0.85→1.10).
   */
  volumeRamp?: 'standard' | 'preloaded' | 'flat';
  volumeWave?: boolean;
  hrvBaseline?: number;
  /** Цель пользователя (mass/cut/recomp/maintenance/strength_mass): объём-множитель
   *  adapt-пути (паритет с generic/convert). Без поля — 'mass' (легаси-вызовы). */
  goal?: string;
  specialization?: boolean;
  /** Явное расписание блоков специализации (недели + цели 1-2 мышцы; [] = баланс). */
  specializationSchedule?: SpecializationBlock[];
  /** Режим адаптации: 'faithful' = программа дословно (только safety-фильтры), 'adapt' = + добивка слабых групп */
  mode?: 'faithful' | 'adapt';
  /** A/B-ротация паттернов (opt-in): только adapt — sibling-сессии получают
   *  stash avoid, weak-гарантии/фидеры финализатора его уважают. В faithful
   *  флаг игнится (программа дословно). Без флага — legacy 1-в-1. */
  abPatternRotation?: boolean;
  /** Единая методика порядка упражнений для всех BB-источников. */
  methodology?: SessionMethodology;
  /**
   * P3-3 (аудит 2026-11, ядро, остаток): DUP-волна програмной ветки.
   * Раньше вход волну не принимал — UI накладывал её снаружи, уже после сборки:
   * снимок и replan описывали план БЕЗ методики. Теперь поле читает сама сборка.
   */
  dupMode?: DUPMode;
  /** Per-muscle DUP: применять волну только к primary этих мышц. */
  dupMuscles?: string[];
  trainingFocus?: BBTrainingFocus;
  /** P0-1: Пол атлета — female активирует gluteBoost ×1.2, female_glute_5 split. */
  sex?: 'male' | 'female';
  bodyFat?: number;
  leanMass?: number;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  /** Nutrition-метрики → MRV soft-cap (Helms 2022). */
  calorieSurplus?: number;
  proteinPerKg?: number;
  /** Eccentric overload multiplier (1.0=норма, 1.1-1.2=overload). Schoenfeld 2021. */
  eccentricMult?: number;
  /** Меньше многосуставных (кнопка): машина/Смит/поддержанные выше. */
  fewerCompound?: boolean;
  /** Разрешить силовые лифты (становая/жим стоя) — только в силовом цикле по кнопке. */
  allowStrengthLifts?: boolean;
  /** Режим вариативности упражнений (запрет/строгий/разнообразие). */
  rotationMode?: 'forbid' | 'strict' | 'variety';
  /** Интенсивность тренинга (light/moderate/high) — модулирует отдых. */
  intensityLevel?: 'light' | 'moderate' | 'high';
  /** PRO: ограничения мобильности — фильтр упражнений по биомеханике. */
  mobilityRestrictions?: string[];
  labMrvMultiplier?: number;
  /** P1: целевой % жира — уточняет агрессивность объёма на cut/recomp (паритет с generic). */
  targetBodyFat?: number;
  /** Женский цикл: день цикла (1-35) — лютеиновая фаза снижает объём (паритет с generic). */
  cycleDay?: number;
  /** Длина менструального цикла (дней), дефолт 28. */
  cycleLength?: number;
  /** Ручной оверрайд множителя восстановления (0.6-1.5) — паритет с generic-оверрайдами. */
  recoveryMultOverride?: number;
  /** Возраст (полных лет). Opt-in: 40+ → MRV×0.95/0.88/0.80 (паритет с generic). */
  age?: number;
  /** G5: боль-мониторинг (green/yellow/red) — срез объёма по локации (паритет с generic). */
  painLevel?: 'green' | 'yellow' | 'red';
  painLocation?: string | null;
  /** Крепатура/усталость 0-10 (wellness-чек). >=7 → объём ×0.9. */
  soreness010?: number | null;
  /** P0-5: текстовые предупреждения лаборатории (пробрасываются в rationale плана). */
  labWarnings?: string[];
  /** P0-5: рекомендация по интенсивности из лаборатории (пробрасывается в rationale). */
  labIntensityNote?: string;
  /** ISO-дата начала мезоцикла (неделя 1) — для per-week оценки травм (fix F). */
  planStartWeek?: string;
  /** Суперсеты-антагонисты (грудь↔спина, бицепс↔трицепс, квадры↔хамсы). */
  supersetMode?: 'none' | 'antagonist' | 'same_muscle' | 'giant';
  /** Схема объёма памп-изоляций: GVT 10×10 / FST-7 / 8×8 Gironda. */
  volumeScheme?: 'standard' | 'gvt' | 'fst7' | 'gironda';
  /** BFR-режим: окклюзия 20-30% 1RM, 30-15-15-15, 30с. Только для памп-изоляций. */
  bfrMode?: boolean;
  /** Blast/Cruise: 8н blast (×1.15) / 4н cruise (×0.85), повторяется. */
  blastCruiseEnabled?: boolean;
  blastWeeks?: number;
  cruiseWeeks?: number;
  /** P1-7 (audit 2026-08): предыдущий мезоцикл — для cross-mesocycle continuity. */
  previousPlan?: BBPlan;
  // ── P0-12 (аудит 2026-09): паритет program↔generic. ─────────────────────────
  // Реально исполняются в program-пути: wearable (сливается в recovery-вход),
  // availablePlates (пост-округление), rehabMuscles (пост-рампа), dcMode
  // (widowmaker в finalize), targetBodyFat/cycleDay (множители объёма adapt),
  // recoveryMultOverride (ручной множитель). packingV2 остаётся
  // buildSession-механикой generic-пути (заливка до капов переписывала бы
  // авторскую структуру программы) — UI не показывает его в режиме программ
  // (честная недоступность вместо тихого no-op).
  wearable?: WearableDaily | null;
  /** Гимназический набор пластин — пост-округление весов плана. */
  availablePlates?: number[];
  /** Реабилитация: прогрессивная рампа возврата мышц. */
  rehabMuscles?: string[];
  rehabWeekStart?: number;
  /** DC-лайт: widowmaker по гейту (уровень+доза ААС), как в builder. */
  dcMode?: boolean;
  /** Профиль темпа, VBT, фаза курса, эстрадиол, запрещённые паттерны, история (паритет с generic). */
  tempoProfile?: TempoProfile;
  mesoTemplate?: 'classic' | 'resensitization' | 'metabolite';
  maxSessionMinutes?: number;
  pedPhase?: 'auto' | 'on' | 'cruise' | 'pct' | 'off';
  pedPhaseOverride?: 'auto' | 'proliferation' | 'differentiation';
  estradiolPgMl?: number;
  bannedPatterns?: string[];
  vbt?: { lift?: string; bestVelocity: number; lastVelocity: number; weightKg?: number };
  previousPlans?: BBPlan[];
  cooldownHistory?: Array<{ exerciseName: string; pattern?: string }>;
}

function parseReps(repsStr: string | undefined): number {
  if (!repsStr) return 8;
  const s = String(repsStr).trim();
  if (/^(amrap|max|\d\+)$/i.test(s)) return 5;
  const slash = s.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
  if (slash) return parseInt(slash[1], 10); // For 5/3/1 — primary rep = first (5)
  const m = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return Math.round((parseInt(m[1], 10) + parseInt(m[2], 10)) / 2);
  // L10: суперсет reps '12+12' → берём максимум (12), иначе теряем 2-ю часть
  // L11: '15+AMRAP' / '5+AMRAP' / '5+BP' → AMRAP (5 reps, маркер /i)
  if (/^\d+\+\s*amrap$/i.test(s)) return parseInt(s, 10);
  if (/^\d+\+\d+$/.test(s)) return parseInt(s.split('+')[1], 10); // '12+12' → 12
  const first = s.match(/(\d+)/);
  if (first) return parseInt(first[1], 10);
  return 8;
}

function parseRepsRange(repsStr: string | undefined): [number, number] {
  if (!repsStr) return [8, 12];
  const s = String(repsStr).trim();
  if (/^(amrap|max|\d\+)$/i.test(s)) return [4, 10];
  const m = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return [parseInt(m[1], 10), parseInt(m[2], 10)];
  const slash = s.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)/);
  if (slash) return [parseInt(slash[3], 10), parseInt(slash[1], 10)];
  const first = s.match(/(\d+)/);
  if (first) {
    const v = parseInt(first[1], 10);
    return [v, v];
  }
  return [8, 12];
}

/**
 * FAITHFUL-PARSER: парсит notes/reps/sets/rir/rpe упражнений из FullProgram
 * и возвращает массив work-sets с явным pct (если найдено в notes) или fallback (PCT_FOR_RIR).
 *
 * Поддерживаемые форматы notes:
 *   "65%×5, 75%×5, 85%×5+ (AMRAP)" — 3 разных подхода с разными pct/reps (5/3/1 style)
 *   "50-60% TM", "40-60% TM"        — диапазон pct для BBB подсобки
 *   "70% 1RM"                       — единый pct
 * Если pct не найден — fallback к PCT_FOR_RIR[rir] × intMult недели.
 *
 * Возвращает work-sets массив (1-to-N) для прогрессивной或多-set одной схемой.
 */
interface WorkSetSpec {
  pct: number; // доля 1RM (0..1)
  reps: number; // повторения в сете
  rir: number; // RIR (если не указан — берём из упражнения)
  amrap?: boolean;
  restSec?: number;
}

function parseWorkSetSpecs(
  ex: {
    name: string;
    sets: number;
    reps: string;
    rpe?: number;
    rir?: number;
    restSec?: number;
    notes?: string;
    progression?: string;
  },
  totalSets: number,
  rirDefault: number,
  intMultWeek: number,
): WorkSetSpec[] {
  const notes = (ex.notes || '') + ' ' + (ex.progression || '');
  const result: WorkSetSpec[] = [];

  // 1) Найти в notes явные pct-схемы: "65%×5", "75% × 5", "65% x 5", "65% 5,"
  //    Поддерживаем "+AMRAP" / "5+" / "max" для финального подхода.
  const pattern = /(\d+(?:\.\d+)?)\s*%\s*[×x*\-]\s*(\d+)(\+)?/gi;
  const matches: { pct: number; reps: number; amrap: boolean }[] = [];
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(notes)) !== null) {
    matches.push({
      pct: parseFloat(m[1]) / 100,
      reps: parseInt(m[2], 10),
      amrap: !!m[3] || /amrap|max/i.test(notes.slice(m.index, m.index + 40)),
    });
  }
  if (matches.length > 0) {
    // Использовать pct-схему напрямую; если matches.length === totalSets — отлично.
    // Если matches.length < totalSets — добить последним pct дополнительно.
    for (let i = 0; i < totalSets; i++) {
      const spec = matches[Math.min(i, matches.length - 1)];
      result.push({
        pct: spec.pct,
        reps: spec.reps,
        rir: ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 8)) ?? rirDefault,
        amrap: spec.amrap,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  // 2) Диапазон pct в notes: "50-60% TM" → несколько подходов одинаковым pct (max из диапазона)
  const rangePattern = /(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*%[^×x*\-]/i;
  const rm = notes.match(rangePattern);
  if (rm) {
    const pctMax = parseFloat(rm[2]) / 100;
    const reps = parseReps(ex.reps);
    for (let i = 0; i < totalSets; i++) {
      result.push({
        pct: pctMax,
        reps,
        rir: ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 7)) ?? rirDefault,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  // 3) Простой pct: "70% 1RM", "60% TM"
  const simplePct = notes.match(/(\d+(?:\.\d+)?)\s*%\s*(?:tm|1rm|1rm)?\b/i);
  if (simplePct) {
    const pct = parseFloat(simplePct[1]) / 100;
    const reps = parseReps(ex.reps);
    for (let i = 0; i < totalSets; i++) {
      result.push({
        pct,
        reps,
        rir: ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 7)) ?? rirDefault,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  // 4) Reps как схема: "5/3/1" → три подхода 5/3/1 с pct из rir (RIR-based)
  const repsStr = String(ex.reps || '').trim();
  const slashScheme = repsStr.match(/^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/);
  if (slashScheme && totalSets === 3) {
    const repsArr = [parseInt(slashScheme[1], 10), parseInt(slashScheme[2], 10), parseInt(slashScheme[3], 10)];
    // 5/3/1: RIR для схем — обычно RIR 1-2; веса же ~65/75/85/95% (используем прогрессию RIR-based)
    const rirFor5 = ex.rir ?? 2;
    const pctFor5 = PCT_FOR_RIR[rirFor5] ?? 0.9;
    const pctProgress = [pctFor5 * 0.78, pctFor5 * 0.86, pctFor5 * 0.94]; // ≈ 70/77/85%
    for (let i = 0; i < 3; i++) {
      result.push({
        pct: pctProgress[i],
        reps: repsArr[i],
        rir: Math.max(0, rirFor5 - (i === 2 ? 1 : 0)), // финальный подход — RIR 1
        amrap: i === 2,
        restSec: ex.restSec,
      });
    }
    return result;
  }

  // 5) Fallback: единый pct из RIR (PCT_FOR_RIR[rir]) × intMult недели
  const rir = ex.rir ?? Math.max(0, 10 - (ex.rpe ?? 8)) ?? rirDefault;
  const pctBase = PCT_FOR_RIR[rir] ?? 0.82;
  const pctFinal = Math.max(0.3, Math.min(1.0, pctBase * intMultWeek));
  const reps = parseReps(ex.reps);
  for (let i = 0; i < totalSets; i++) {
    result.push({ pct: pctFinal, reps, rir, restSec: ex.restSec });
  }
  return result;
}

/** warmup parsing: "3 ramp-up sets per exercise" → ramp 30/60/80% */
function parseWarmup(workWeight: number, dayWarmup: string | undefined): { load: number; reps: number }[] {
  const wu: { load: number; reps: number }[] = [];
  if (!dayWarmup || workWeight <= 0) return wu;
  // Если heat weight указан — строим ramp по % рабочего веса (обратная пирамида повторов: лёгкий 10-12 → предрабочий 4-6)
  const steps = workWeight <= 60 ? 2 : workWeight <= 100 ? 3 : 4;
  for (let i = 1; i <= steps; i++) {
    const pct = 0.3 + 0.55 * (i / steps);
    wu.push({ load: Math.round(workWeight * pct), reps: Math.max(4, 12 - i * 2) });
  }
  return wu;
}

export function programToBBPlan(program: FullProgram, opts: ProgramToBBPlanOpts): BBPlan {
  const mode = opts.mode || 'adapt';
  const totalWeeks = program.weeks.length;
  const daysPerWeek = program.daysPerWeek;
  const level = opts.level || 'intermediate';
  // P1-7 (audit 2026-08): cross-mesocycle continuity — auto-progress весов из предыдущего плана.
  // Применяется только в adapt режиме (faithful сохраняет программу дословно).
  let workMax = opts.workMax || {};
  if (mode === 'adapt' && opts.previousPlan) {
    const progression = extractMesocycleProgression(opts.previousPlan, level, (opts.goal || 'mass') as any);
    workMax = applyWeightProgression(workMax, progression);
  }
  const weakPoints = mode === 'faithful' ? [] : opts.weakPoints || [];
  const focusGroup = mode === 'faithful' ? undefined : opts.focusGroup;
  // Единый резолвер акцентов (program-путь): без стэкинга, канонический top-2.
  const specRes = resolveSpecialization(focusGroup, weakPoints, opts.specialization);
  // Расписание блоков специализации (методика: блок 6-10 нед → баланс/другие цели).
  const specSchedule = buildSpecializationSchedule(
    focusGroup,
    weakPoints,
    opts.specialization,
    totalWeeks,
    opts.specializationSchedule,
  );
  // Проход 200: опорный день для травм — календарный, как и в цикловом пути.
  const _todayProgram = (opts as any).planStartWeek || localIsoDate();
  const excludedMuscles = getExcludedMuscles(opts.injuries || [], _todayProgram);
  const gradedInjuries = getGradedInjuries(opts.injuries || [], _todayProgram);
  const synProgram = resolveInjurySyndromeFilters(opts.injuries || [], _todayProgram, opts.mobilityRestrictions || []);
  const effMobProgram = synProgram.mobilityRestrictions;
  const progBannedNeedles = [...(opts.bannedPatterns || []), ...synProgram.syndromeBannedNeedles]
    .map((b) =>
      String(b || '')
        .toLowerCase()
        .trim(),
    )
    .filter(Boolean);
  const exclIds = new Set([
    ...(opts.excludedExercises || []),
    ...(progBannedNeedles.length > 0
      ? EXERCISE_CATALOG.filter((ex: any) => {
          const hay = `${ex.id || ''} ${ex.name || ''} ${ex.movementPattern || ''}`.toLowerCase();
          return progBannedNeedles.some((n) => hay.includes(n));
        }).flatMap((ex: any) => [ex.id, ex.name].filter(Boolean))
      : []),
  ]);
  const favIds = new Set(opts.favoriteExercises || []);
  // favoriteExercises могут быть id или именами — строим множество имён для приоритета при замене.
  const favNames = new Set<string>(
    (opts.favoriteExercises || []).flatMap((id) => {
      const cat = EXERCISE_CATALOG.find((e) => e.id === id);
      return cat ? [cat.name] : [id];
    }),
  );
  const eqList = normalizeEquipmentIds(opts.equipment || []);
  const avAxial = !!opts.avoidAxialLoad || synProgram.avoidAxialLoad;

  // PED adaptation для MRV-кап (добивка слабых групп не превышает MRV)
  // 'enhanced' использует СВОИ лендмарки (+15% к advanced) — паритет с convert-путём
  // и generic; раньше маппился в 'intermediate' → цикловой UI-путь недооценивал
  // объём про-на-курсе.
  const levelForLandmarks = (
    ['beginner', 'intermediate', 'advanced', 'enhanced'].includes(level) ? level : 'intermediate'
  ) as 'beginner' | 'intermediate' | 'advanced' | 'enhanced';
  const allLandmarks = withMEVCalibration(levelForLandmarks, getAllVolumeLandmarks(levelForLandmarks));
  const landmarks = Object.fromEntries(Object.entries(allLandmarks).map(([m, v]) => [m, (v as { mrv: number }).mrv]));
  const isPctProgram = opts.pedPhase === 'pct';
  const isOffProgram = opts.pedPhase === 'off' || opts.onCourse === false;
  const isCruiseProgram = opts.pedPhase === 'cruise';
  const suppressPedProgram = isPctProgram || isOffProgram;
  const effPedsProgram = suppressPedProgram ? [] : opts.peds || [];
  const effPedDosesProgram = suppressPedProgram ? {} : opts.pedDoses;
  const pedAdapt = suppressPedProgram
    ? adaptForPEDs([], landmarks, undefined, undefined)
    : adaptForPEDs(effPedsProgram, landmarks, effPedDosesProgram, opts.courseIntensity);
  const mrvMult = isPctProgram
    ? 0.8
    : isOffProgram
      ? 1.0
      : isCruiseProgram
        ? Math.min(1.15, pedAdapt.combinedMrvMultiplier || 1.0)
        : pedAdapt.combinedMrvMultiplier || 1.0;
  // P0-12 (аудит 2026-09): wearable-данные сливаются в recovery-вход — паритет с generic.
  const wearableRecoveryProgram = mergeWearableIntoRecovery(
    { hrvMs: opts.hrvMs, sleepHours: opts.sleepHours, stressLevel: opts.stressLevel },
    opts.wearable ?? null,
  );
  const _recoveryOverrideProgram = Number.isFinite(opts.recoveryMultOverride)
    ? Math.max(0.6, Math.min(1.5, opts.recoveryMultOverride as number))
    : 1;
  const recoveryMult =
    computeBBRecoveryMultiplier({
      ...opts,
      hrvMs: wearableRecoveryProgram.hrvMs,
      sleepHours: wearableRecoveryProgram.sleepHours,
      stressLevel: wearableRecoveryProgram.stressLevel,
    }) * _recoveryOverrideProgram;
  // P0-12: DC-лайт в program-пути — тот же гейт, что в builder
  // (уровень advanced/enhanced + AAS-эквивалент ≥750 мг/нед).
  const dcDoseProgram = computeAASEquivDose(effPedDosesProgram);
  const dcGateProgram =
    !suppressPedProgram && !!opts.dcMode && (level === 'advanced' || level === 'enhanced') && dcDoseProgram >= 750;
  const nutritionMult = computeBBNutritionMultiplier(opts);
  const _labMultProgram = opts.labMrvMultiplier ?? 1;
  // Аудит 2026-11: возраст учитывался только в generic-пути. 45-летний на
  // программе получал MRV как 25-летний.
  const ageMultProgram =
    Number.isFinite(opts.age) && (opts.age as number) >= 40 ? mastersAdjust(opts.age as number).mrvMultiplier : 1;
  const effectiveMrvMult = mrvMult * recoveryMult * nutritionMult * _labMultProgram * ageMultProgram;
  const pedMrvMult = effectiveMrvMult;
  const _labWarningsProgram: string[] = (opts as any).labWarnings || [];
  const _labIntensityNoteProgram: string | undefined = (opts as any).labIntensityNote;

  const rationale: string[] = [];
  rationale.push(`📚 Программа: ${program.name} (${program.author})`);
  rationale.push(`📅 ${totalWeeks} нед, ${daysPerWeek}×/нед, уровень ${program.level}`);
  // Аудит 2026-11: прозрачная пометка, что возраст применил masters-множитель.
  if (ageMultProgram < 1) rationale.push(`👤 Возраст ${opts.age}: MRV ×${ageMultProgram} (masters-коррекция).`);
  rationale.push(
    `🎯 Цель: ${program.goal}${program.direction && program.direction !== program.goal ? ` (${program.direction})` : ''}`,
  );
  if (program.progressionModel) rationale.push(`📈 Прогрессия: ${program.progressionModel}`);
  if (program.deloadProtocol) rationale.push(`🔋 Разгрузка: ${program.deloadProtocol}`);
  if (mode === 'faithful') rationale.push(`🔒 Режим: Точно по программе (прогрессия/RIR/warmup сохранены дословно)`);
  else rationale.push(`🔧 Режим: Адаптация (структура программы сохранена + добивка слабых групп)`);
  if (weakPoints.length > 0) rationale.push(`🔥 Слабые группы (+accessory добивка): ${weakPoints.join(', ')}`);
  if (specSchedule.active) rationale.push(`🎯 Специализация (блоки): ${specializationScheduleText(specSchedule)}`);
  if (focusGroup) rationale.push(`⭐ Фокус-группа (+30% объём): ${focusGroup}`);
  if (excludedMuscles.size > 0) rationale.push(`⚠ Исключены мышцы (травма): ${[...excludedMuscles].join(', ')}`);
  if (!suppressPedProgram && effPedsProgram.length > 0)
    rationale.push(`💉 PED${isCruiseProgram ? ' (cruise)' : ''}: MRV ×${mrvMult.toFixed(2)}`);
  else if (isPctProgram) rationale.push('💊 ПКТ: MRV ×0.80 (восстановительный режим)');
  else if (isOffProgram) rationale.push('🧬 Фаза Off: расчёт без ААС');
  if (mode === 'adapt' && _recoveryOverrideProgram !== 1) {
    rationale.push(
      `⚙️ Ручной множитель восстановления: ×${_recoveryOverrideProgram.toFixed(2)} (объём/капы скорректированы).`,
    );
  }
  if (mode === 'adapt') {
    const _bcNote = bodyCompStrategyNote(opts.bodyFat, opts.targetBodyFat, opts.goal || 'mass');
    if (_bcNote) rationale.push(`🧬 ${_bcNote}`);
    if (cycleVolumeFactor(opts.cycleDay, opts.cycleLength ?? 28, opts.sex ?? 'male') !== 1.0) {
      rationale.push('🌸 Женский цикл: лютеиновая фаза — объём скорректирован (−5%).');
    }
  }
  if ((opts as any).bfrMode) rationale.push(`🩸 BFR включен (памп-добивка 30-15-15-15)`);
  if (dcGateProgram)
    rationale.push(`🎯 DC-лайт: widowmaker 20 повторов (гейт: ${level} + AAS-экв ${dcDoseProgram} мг/нед ≥ 750)`);
  else if (opts.dcMode)
    rationale.push(
      `⚠ DC-лайт пропущен: гейт не пройден (нужен уровень advanced/enhanced и AAS-эквивалент ≥750 мг/нед).`,
    );
  if ((opts as any).blastCruiseEnabled)
    rationale.push(
      `🔄 Blast/Cruise: ${(opts as any).blastWeeks || 8}н blast / ${(opts as any).cruiseWeeks || 4}н cruise`,
    );
  if (avAxial) rationale.push(`🦴 Без осевой нагрузки`);
  if (_labMultProgram < 1) {
    rationale.push(
      `🧪 Лабораторная коррекция: MRV ×${_labMultProgram.toFixed(2)} (печень/почки/воспаление/гормоны) → эффективный MRV-множитель ×${effectiveMrvMult.toFixed(2)}.`,
    );
    if (_labWarningsProgram.length > 0) rationale.push(..._labWarningsProgram.map((w: string) => `⚠ ${w}`));
    if (_labIntensityNoteProgram) rationale.push(`🧪 Интенсивность: ${_labIntensityNoteProgram}`);
  } else if (_labWarningsProgram.length > 0) {
    rationale.push(..._labWarningsProgram.map((w: string) => `⚠ ${w}`));
    if (_labIntensityNoteProgram) rationale.push(`🧪 Интенсивность: ${_labIntensityNoteProgram}`);
  }

  // Build weeks — все недели из program.weeks[] напрямую (faithful) — per-week травмы
  const weeks: BBWeek[] = [];
  for (let wIdx = 0; wIdx < program.weeks.length; wIdx++) {
    const pw = program.weeks[wIdx];
    const weekNum = pw.week || wIdx + 1;
    const weekDateProgram = addDaysISO(_todayProgram, (weekNum - 1) * 7);
    const weekExcludedProgram = wIdx === 0 ? excludedMuscles : getExcludedMuscles(opts.injuries || [], weekDateProgram);
    const weekSynProgram =
      wIdx === 0
        ? synProgram
        : resolveInjurySyndromeFilters(opts.injuries || [], weekDateProgram, opts.mobilityRestrictions || []);
    const weekMobProgram = weekSynProgram.mobilityRestrictions;
    const weekAvAxial = !!opts.avoidAxialLoad || weekSynProgram.avoidAxialLoad;
    const weekExclIds =
      weekSynProgram.syndromeBannedNeedles.length > 0
        ? new Set([
            ...exclIds,
            ...EXERCISE_CATALOG.filter((ex: any) => {
              const hay = `${ex.id || ''} ${ex.name || ''} ${ex.movementPattern || ''}`.toLowerCase();
              return weekSynProgram.syndromeBannedNeedles.some((n) => hay.includes(n));
            }).flatMap((ex: any) => [ex.id, ex.name].filter(Boolean)),
          ])
        : exclIds;
    const progSafety: CycleReplacementSafety = {
      exclIds: weekExclIds,
      avoidAxialLoad: weekAvAxial,
      mobilityRestrictions: weekMobProgram,
      equipment: eqList,
      cooldownNames: new Set(
        [
          ...(Array.isArray(opts.cooldownHistory)
            ? opts.cooldownHistory.map((c) => c?.exerciseName).filter(Boolean)
            : []),
          ...(opts.previousPlan
            ? extractMesocycleProgression(opts.previousPlan, level, (opts.goal || 'mass') as any).previousExercises
            : []),
        ].filter(Boolean) as string[],
      ),
    };
    const isSafeCandidateProgram = (cand: any): boolean => {
      if (!cand) return false;
      if (weekExclIds.has(cand.id) || weekExclIds.has(cand.name)) return false;
      if (weekAvAxial && isAxialLoadExercise(cand)) return false;
      if (weekMobProgram.length > 0 && isMobilityRestricted(cand, weekMobProgram)) return false;
      if (eqList.length > 0) {
        const rawEq = cand.equipment;
        const exEq: string[] = Array.isArray(rawEq) ? rawEq : rawEq ? [String(rawEq)] : [];
        if (exEq.length > 0 && !exEq.some((eq) => eqList.includes(eq))) return false;
      }
      return true;
    };
    // Акценты НЕДЕЛИ по расписанию блоков специализации.
    const weekSpec = specResForWeekSchedule(specSchedule, weekNum);
    const isDeload = !!pw.deload;
    const volMult = pw.volumeMultiplier ?? 1.0;
    const intMult = pw.intensityMultiplier ?? 1.0;

    const sessions: BBSession[] = [];
    for (let dIdx = 0; dIdx < pw.days.length; dIdx++) {
      const pd = pw.days[dIdx];
      if (!pd.exercises || pd.exercises.length === 0) continue;
      const musclesInDay = pd.exercises.map((e) => muscleGroupFromExName(e.name, EXERCISE_CATALOG));
      // Determine primary muscle of day (first muscle appearing with RPE >= 8 or just first exercise)
      const firstExerciseMuscle = musclesInDay[0] || 'chest';
      let sessionTag = classifySessionTag(musclesInDay);
      const hasHeavy = pd.exercises.some((e) => (e.rpe || 7) >= 8);

      // Track per-muscle первичного упражнения — для primary/accessory роли
      const seenMusclesPrimary = new Set<string>();
      const exercises: BBExercise[] = [];
      // L12: очередь суперсет-пар для добавления в конец дня (чтобы не сломать порядок)
      const pendingSupersets: { rightName: string; leftName: string; exIdx: number }[] = [];

      // ★ JUNK-фильтр: выбрасываем нерабочие «упражнения» — кардио, МФР, растяжка, мобильность,
      // практика стоек/выходов, висы, йога, кошка-корова, колесо пресса, dead bug,
      // русский твист, горный ключ, медбол и т.д. Скручивания на пресс (crunches) — НЕ мусор,
      // это легитимное ab-упражнение, оставляем.
      const BB_JUNK_NAME =
        /кардио|cardio|liss|hiit|мфр|foam.?roll|растяжк|stretch|мобильн|mobility|кошк.*корова|cat.?cow|практика|practice|стойк.*рук|handstand|выход.*сил|muscle.?up|вис.*полотен|вис.*гриф|вис.*турник|l.?сит|l.?sit|йога|yoga|отдых|rest|med.?ball|медбол|ходьб|walking|скольжен.*стен|wall.?slide|медицинск|колесо|ab.?wheel|dead.?bug|мертв.*жук|русск.*твист|russian.*twist|горн.*ключ|mountain.*climb|супермен|superman|гусениц|inchworm|аллигатор|gator|птиц.*собак|bird.?dog|планк|plank|поворот|rotation|рубк|chop|wood/i;
      const bbFiltered = pd.exercises.filter((e) => !BB_JUNK_NAME.test((e.name || '').toLowerCase()));

      for (let eIdx = 0; eIdx < bbFiltered.length; eIdx++) {
        let ex = bbFiltered[eIdx];
        let muscle = muscleGroupFromExName(ex.name, EXERCISE_CATALOG);
        if (weekExcludedProgram.has(muscle)) continue;

        // L12: парсить `+` notation в суперсетах. Исходная запись `Суперсет: Жим + Тяга` —
        // ищется в EXERCISE_CATALOG целиком, не находится, выкидывается. Здесь:
        // если name содержит `+` или `Суперсет:` — разбиваем на 2 упражнения.
        const isSupersetName = /суперсет|superset/i.test(ex.name) || (ex.name.includes(' + ') && ex.name.length > 12);
        if (isSupersetName) {
          // L12.1 (legs-leak): раньше sepIdx считался на исходной строке, а slice(0, sepIdx)
          // применялся к строке ПОСЛЕ replace("Суперсет: " удалён) — sepIdx не совпадал,
          // leftName обрезался (например "Молотки + Разгиба" вместо "Молотки"). Теперь
          // сначала replace, потом ищем ' + ' в уже очищенной строке.
          const cleaned = ex.name.replace(/^.*?суперсет\s*[:—\-]?\s*/i, '').trim();
          const sepIdx = cleaned.indexOf(' + ');
          if (sepIdx > 0) {
            const leftName = cleaned.slice(0, sepIdx).trim();
            const rightName = cleaned.slice(sepIdx + 3).trim();
            if (leftName && rightName) {
              // Заменяем ex на первое упражнение, потом добавим второе в конец дня.
              ex = { ...ex, name: leftName, notes: (ex.notes || '') + ' [Суперсет с: ' + rightName + ']' };
              muscle = muscleGroupFromExName(leftName, EXERCISE_CATALOG);
              // Запоминаем в sessionTags для добавления после
              pendingSupersets.push({ rightName, leftName, exIdx: exercises.length });
            }
          }
        }

        // L8: PL→BB-замена (стандартизация для BB-auto). Покрывает "Жим стоя 5/3/1",
        // "Становая тяга BBB", "Наклоны", "Жим гантелей" (без уточнения) и др.
        // Раньше программы сохраняли ПЛ-имена дословно → в BB-плане появлялись жимы стоя,
        // становые тяги без альтернативы. Теперь — единая замена через replacePLForBB.
        {
          const exGroup = exGroupForPLMap(muscle);
          const bbRep = replacePLForBB(ex.name, exGroup);
          if (!bbRep) continue; // ПЛ/олимпийский/мусор без ББ-аналога — пропускаем
          if (bbRep.name !== ex.name) {
            const originalName = ex.name;
            ex = { ...ex, name: bbRep.name };
            muscle = muscleGroupFromExName(bbRep.name, EXERCISE_CATALOG);
            ex = {
              ...ex,
              notes: (ex.notes ? ex.notes + '. ' : '') + '⚠ Замена ПЛ→ББ: ' + originalName + ' → ' + bbRep.name,
            };
          }
        }

        // Find catalog entry (for safety filters)
        let catEntry = EXERCISE_CATALOG.find((e) => e.name === ex.name);
        const catId = catEntry?.id || '';

        // excluded exercise / banned pattern (user prefs + active joint syndrome) — заменить на альтернативу
        let finalExName = ex.name;
        const usedInDay = new Set(exercises.map((e) => e.name));
        if (weekExclIds.has(catId) || weekExclIds.has(ex.name)) {
          const rep = findReplacementForCycle(
            ex.name,
            muscleGroupFromExName(ex.name, EXERCISE_CATALOG),
            favNames,
            favIds,
            usedInDay,
            progSafety,
          );
          if (rep) {
            finalExName = rep.name;
            catEntry = EXERCISE_CATALOG.find((e) => e.name === finalExName) || catEntry;
            muscle = muscleGroupFromExName(finalExName, EXERCISE_CATALOG);
          } else continue;
        }
        // avoidAxialLoad filter (вкл. активный суставной синдром поясницы)
        {
          const curCat = EXERCISE_CATALOG.find((e) => e.name === finalExName) || catEntry;
          if (weekAvAxial && curCat && isAxialLoadExercise(curCat)) {
            const rep = findReplacementForCycle(
              finalExName,
              muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
              favNames,
              favIds,
              usedInDay,
              progSafety,
            );
            if (rep) {
              finalExName = rep.name;
              catEntry = EXERCISE_CATALOG.find((e) => e.name === finalExName) || curCat;
              muscle = muscleGroupFromExName(finalExName, EXERCISE_CATALOG);
            } else continue;
          }
        }
        // PRO: mobility restrictions filter (user + resolved joint syndromes)
        {
          const curCat = EXERCISE_CATALOG.find((e) => e.name === finalExName) || catEntry;
          if (weekMobProgram.length > 0 && curCat && isMobilityRestricted(curCat, weekMobProgram)) {
            const rep = findReplacementForCycle(
              finalExName,
              muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
              favNames,
              favIds,
              usedInDay,
              progSafety,
            );
            if (rep) {
              finalExName = rep.name;
              catEntry = EXERCISE_CATALOG.find((e) => e.name === finalExName) || curCat;
              muscle = muscleGroupFromExName(finalExName, EXERCISE_CATALOG);
            } else continue;
          }
        }
        // equipment filter
        if (eqList.length > 0) {
          const curCat = EXERCISE_CATALOG.find((e) => e.name === finalExName) || catEntry;
          if (curCat) {
            const rawEq = (curCat as any).equipment;
            const exEq: string[] = Array.isArray(rawEq) ? rawEq : rawEq ? [String(rawEq)] : [];
            if (exEq.length > 0 && !exEq.some((eq) => eqList.includes(eq))) {
              const rep = findReplacementForCycle(
                finalExName,
                muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
                favNames,
                favIds,
                usedInDay,
                progSafety,
              );
              if (rep) {
                finalExName = rep.name;
                catEntry = EXERCISE_CATALOG.find((e) => e.name === finalExName) || curCat;
                muscle = muscleGroupFromExName(finalExName, EXERCISE_CATALOG);
              } else continue;
            }
          }
        }
        // fewerCompound: сместить к машинам/Смит/поддержанным (как в convertCycleToBBPlan)
        if ((opts as any).fewerCompound && catEntry) {
          const n = (finalExName || '').toLowerCase();
          if (/присед|squat|тяга.*штанг|тяга.*наклон|жим.*штанг/.test(n)) {
            const rep = findReplacementForCycle(
              finalExName,
              muscleGroupFromExName(finalExName, EXERCISE_CATALOG),
              favNames,
              favIds,
              usedInDay,
              progSafety,
            );
            if (rep && /гакк|смит|жим ногами|тренаж|поддержан|на лавке|chest.?supported/i.test(rep.name.toLowerCase())) {
              finalExName = rep.name;
              catEntry = EXERCISE_CATALOG.find((e) => e.name === finalExName) || catEntry;
              muscle = muscleGroupFromExName(finalExName, EXERCISE_CATALOG);
            }
          }
        }

        // JUNK-фильтр: проверить trueMuscleOf → skip ПЛ-движения (ПЛ-становая, overs/deficit
        // трап-гриф, ол. snatch — все они дают trueMuscleOf === null после моего предыдущего фикса).
        if (catEntry && trueMuscleOf(catEntry) === null) {
          // Через replacePLForBB должно быть уже обработано, но для страховки если name
          // прошёл (например, unclassified день), дублируем фильтр.
          continue;
        }

        const rir = ex.rir ?? (ex.rpe !== undefined ? Math.max(0, 10 - ex.rpe) : 2);
        const reps = parseReps(ex.reps);
        const [repMin, repMax] = parseRepsRange(ex.reps);
        const sets = ex.sets || 3;
        const restSec = ex.restSec || (rir <= 2 ? 150 : 90);

        // Primary/accessory role by load label OR first muscle in day
        const isMainLoad = /тяж|heavy/i.test((ex as any).notes || '') || (ex.rpe || 0) >= 8;
        let role: 'primary' | 'accessory' = 'accessory';
        if (!seenMusclesPrimary.has(muscle) && (isMainLoad || eIdx === 0) && !isIsolationByName(finalExName)) {
          role = 'primary';
          seenMusclesPrimary.add(muscle);
        }

        // Weight calculation — faithful:_pct honour program's notes (5/3/1, BBB 50-60% TM), then RIR fallback.
        const workMaxVal = (function () {
          if (workMax[muscle]) return workMax[muscle];
          if (muscle === 'quads' && workMax['legs']) return workMax['legs'];
          if (muscle === 'hamstrings' && workMax['legs']) return Math.round(workMax['legs'] * 0.65);
          if (workMax['chest']) return workMax['chest'];
          return 80;
        })();

        // 📌 FAITHFUL: work set specs парсят notes/reps/sets/rpe/rir → конкретные pct/reps/amrap/rest
        const wsSpecs = parseWorkSetSpecs(ex as any, sets, rir, intMult);
        const workSets: BBSet[] = wsSpecs.map((spec) => ({
          reps: spec.reps,
          rir: spec.rir,
          weight: Math.round(workMaxVal * spec.pct * 10) / 10, // вес = workMax × pct (точные %)
          restSeconds: spec.restSec || restSec,
          tempo: undefined,
        }));

        // Adapt mode: weak/focus/PED/volumeGoal boost — добираем добавочные сеты (НЕ меняем faithfull %
        // основной прогрессии). Apply к RIR слабой группы (стимул упорнее), увеличиваем sets.
        let adjSets = sets;
        let adjRir = rir;
        let usedSets = workSets;
        if (mode === 'adapt') {
          // volumeGoal scaling: MEV=0.7, MAV=1.0, MRV=1.15 (как в convertCycleToBBPlan)
          const volGoalMultProgram =
            (opts as any).volumeGoal === 'mev' ? 0.7 : (opts as any).volumeGoal === 'mrv' ? 1.15 : 1.0;
          if (volGoalMultProgram !== 1.0) adjSets = Math.round(adjSets * volGoalMultProgram);
          // Goal→объём (паритет с bb-builder)
          const g = ((opts as any).goal || 'mass').toLowerCase();
          const goalMultProgram =
            g === 'cut'
              ? 0.72
              : g === 'recomp'
                ? 0.92
                : g === 'maintenance'
                  ? 0.8
                  : g === 'mass'
                    ? 1.05
                    : g === 'strength_mass'
                      ? 1.03
                      : 1.0;
          if (goalMultProgram !== 1.0) adjSets = Math.round(adjSets * goalMultProgram);
          // P1: состав тела (далеко от целевого % жира → объём к MEV) + женский цикл
          // (лютеиновая −5%) — паритет с generic-путём; дефолты (нет данных) = 1.0.
          const bodyCompFProgram = bodyCompVolumeFactor(opts.bodyFat, opts.targetBodyFat, g);
          if (bodyCompFProgram !== 1.0) adjSets = Math.round(adjSets * bodyCompFProgram);
          const cycleLenProg = opts.cycleLength ?? 28;
          const dynCycleDayProg = Number.isFinite(opts.cycleDay)
            ? (((Number(opts.cycleDay) - 1 + wIdx * 7) % cycleLenProg) + cycleLenProg) % cycleLenProg + 1
            : opts.cycleDay;
          const cycleFProgram = cycleVolumeFactor(dynCycleDayProg, cycleLenProg, opts.sex ?? 'male');
          if (cycleFProgram !== 1.0) adjSets = Math.round(adjSets * cycleFProgram);
          // Единый резолвер акцентов НЕДЕЛИ: focus ×1.3 / weak ×1.2 / non-target ×0.7 — без стэкинга.
          const isWeakMuscle = isSpecializationWeak(muscle, weekSpec);
          const specFactorProgram = specializationVolumeFactor(muscle, weekSpec);
          if (specFactorProgram !== 1.0) adjSets = Math.round(adjSets * specFactorProgram);
          if (isWeakMuscle) adjRir = Math.max(0, rir - 1);
          // P0-1: female posterior boost ×1.2 (паритет с generic-путём: glutes + hamstrings).
          // Волна 5.4: единый источник — femalePosteriorBoost (bb-demographics).
          adjSets = Math.round(adjSets * femalePosteriorBoost(muscle, opts.sex));
          // PED volume boost (как в buildBBPlan): primary × mrvMult, accessory × max(1, mrvMult×0.8)
          if (!suppressPedProgram && effPedsProgram.length > 0) {
            const pedFactor = role === 'primary' ? mrvMult : Math.max(1.0, mrvMult * 0.8);
            adjSets = Math.round(adjSets * pedFactor);
          }
          // PED arm boost (как в buildBBPlan): arms/shoulders ×1.4 при mrvMult≥1.3
          if (
            !suppressPedProgram &&
            effPedsProgram.length > 0 &&
            mrvMult >= 1.3 &&
            ['triceps', 'biceps', 'shoulders', 'forearms'].includes(muscle)
          ) {
            adjSets = Math.round(adjSets * 1.4);
          }
          // Фаза Cruise: умеренное снижение объёма (×0.85) и запас RIR +1
          if (isCruiseProgram) {
            adjSets = Math.max(1, Math.round(adjSets * 0.85));
            adjRir = Math.min(5, adjRir + 1);
          }
          // BFR: памп-изоляции получают +1 сет (как в buildBBPlan) — только accessory памп
          if ((opts as any).bfrMode && role === 'accessory') {
            adjSets = adjSets + 1;
          }
          // Blast/Cruise: blast +15%, cruise -15% (цикл 8/4)
          if ((opts as any).blastCruiseEnabled) {
            const bw = (opts as any).blastWeeks || 8;
            const cw = (opts as any).cruiseWeeks || 4;
            const cycleLen = bw + cw;
            const isBlast = (weekNum - 1) % cycleLen < bw;
            adjSets = Math.round(adjSets * (isBlast ? 1.15 : 0.85));
            if (!isBlast) adjRir = Math.min(5, adjRir + 1);
          }
          // MRV cap (как в buildBBPlan normalizeWeekMrv): не превышать MRV×mrvMult.
          // Parity с generic: кап цели специализации поднимается specMrv (weak ×1.2,
          // focus ×1.3), иначе буст акцента недели стирается капом.
          const lm = (allLandmarks as any)[muscle];
          if (lm && lm.mrv) {
            const mrvCap = Math.round(lm.mrv * mrvMult * specializationMrvFactor(muscle, weekSpec));
            adjSets = Math.min(adjSets, mrvCap);
          }
          if (adjSets !== sets) {
            // Доп-сеты берут pct и rir последнего сета
            usedSets = Array.from({ length: Math.max(1, adjSets) }, (_, si) => {
              const spec = wsSpecs[Math.min(si, wsSpecs.length - 1)];
              return {
                reps: spec.reps,
                rir: adjRir,
                weight: Math.round(workMaxVal * spec.pct * 10) / 10,
                restSeconds: spec.restSec || restSec,
              };
            });
          }
        }

        // Graded injury adaptation (per-week, canonical muscle match)
        const weekGradedProgram = wIdx === 0 ? gradedInjuries : getGradedInjuries(opts.injuries || [], weekDateProgram);
        const gradedInj = weekGradedProgram.find(
          (i) => normalizeBBMuscle((i as any).muscle || i.muscle || '') === normalizeBBMuscle(muscle),
        );
        if (gradedInj) {
          const volPct = (gradedInj as any).volumePct ?? 1.0;
          const wtPct = (gradedInj as any).weightPct ?? 1.0;
          const reduced = Math.max(1, Math.round(adjSets * volPct));
          usedSets.forEach((ws, i) => {
            if (i >= reduced) usedSets.splice(i);
          });
          usedSets.forEach((ws) => {
            ws.weight = Math.round(ws.weight * wtPct * 10) / 10;
            ws.rir = Math.min(5, ws.rir + 1);
          });
        }

        const workWeight = usedSets[0]?.weight || Math.round(workMaxVal * 0.8 * 10) / 10;
        exercises.push({
          name: finalExName,
          muscle,
          role,
          character: role === 'primary' && (ex.rpe || 7) >= 8 ? 'тяж' : 'памп',
          sets: usedSets.length,
          repsRange: [Math.min(repMin, reps), Math.max(repMax, reps)],
          rir: adjRir,
          workSets: usedSets,
          restSeconds: restSec,
          exerciseName: finalExName,
          comment: `${role === 'primary' ? '🎯 Основное' : '📌 Добивочное'}: ${muscle}. ${usedSets.length}×${reps} @${Math.round(workWeight)} кг, RIR ${adjRir}.${ex.notes ? ' ' + ex.notes : ''}${ex.progression ? ' ' + ex.progression : ''}${mode === 'adapt' && isSpecializationWeak(muscle, specRes) ? ' 🔥 Слабая группа.' : ''}${mode === 'adapt' && isSpecializationFocus(muscle, specRes) ? ' ⭐ Фокус.' : ''} ${formatExerciseInstructions({ exerciseName: finalExName, muscle, role, trainingFocus: opts.trainingFocus, restSeconds: restSec })}`,
          executionProfile: buildExerciseInstructions({
            exerciseName: finalExName,
            muscle,
            role,
            trainingFocus: opts.trainingFocus,
            restSeconds: restSec,
          }),
          warmupSets: role === 'primary' ? parseWarmup(workWeight, pd.warmup) : [],
          rationale: `${finalExName} (${muscle}) из программы «${program.name}» недели ${weekNum}`,
        });
      }

      // ▓▓ ADAPT MODE: добивка слабых групп accessory упражнениями в конце дня ▓▓
      const adaptWeakPoints = [...new Set([...weakPoints, ...weekSpec.weak])];
      if (mode === 'adapt' && adaptWeakPoints.length > 0 && exercises.length > 0) {
        const allDayMuscles = new Set(exercises.map((e) => e.muscle));
        const seenNames = new Set(exercises.map((e) => e.name));
        // 1. Слабая группа, уже представленная в дне (но не primary) → +1 isolation добивка
        for (const wp of adaptWeakPoints) {
          if (weekExcludedProgram.has(wp)) continue;
          if (allDayMuscles.has(wp)) {
            const candidates = EXERCISE_CATALOG.filter(
              (e) =>
                (e.group || '').toLowerCase() === wp &&
                !seenNames.has(e.name) &&
                trueMuscleOf(e) !== null &&
                isSafeCandidateProgram(e),
            );
            if (candidates.length > 0) {
              const iso = candidates.find((c) => c.type === 'isolation') || candidates[0];
              const wm = workMax[wp] || workMax['chest'] || 60;
              const w = Math.round(wm * 0.55 * 10) / 10; // 55% 1RM — памп-добивка
              exercises.push({
                name: iso.name,
                muscle: wp,
                role: 'accessory',
                character: 'памп',
                sets: 3,
                repsRange: [12, 15],
                rir: 3,
                workSets: Array.from({ length: 3 }, () => ({ reps: 12, rir: 3, weight: w, restSeconds: 60 })),
                restSeconds: 60,
                exerciseName: iso.name,
                comment: `🔥 Слабая группа — памп-добивка: ${iso.name}, 3×12 @${w} кг, RIR 3.`,
                warmupSets: [],
                rationale: `Pump finisher для слабой группы ${wp}`,
              });
              seenNames.add(iso.name);
              allDayMuscles.add(wp);
            }
          }
        }
        // 2. Слабая группа НЕ представлена в дне, но день совместим (Push/Pull/Legs/Shoulders/Arms):
        // добивка в дни-антагонисты или synergist (Push-день + biceps/triceps weak → ok)
        const isLegsDay = sessionTag === 'Legs' || String(sessionTag).startsWith('Lower');
        const isUpperDay = !isLegsDay;
        for (const wp of adaptWeakPoints) {
          if (allDayMuscles.has(wp) || weekExcludedProgram.has(wp)) continue;
          // совместимость: arms/shoulders/calves/abs → в upper day; legs group → в legs day; иначе skip
          const isWpLegs = ['quads', 'hamstrings', 'glutes', 'calves'].includes(wp);
          const isWpUpper = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'arms'].includes(wp);
          const isWpAbs = wp === 'abs';
          if (isWpLegs && !isLegsDay) continue;
          if (isWpUpper && !isUpperDay && !isWpAbs) continue;
          // MRV soft-cap
          const lm = (allLandmarks as any)[wp];
          if (lm && lm.mrv) {
            // посчитать weekly объём этой мышцы — на недельном уровне кап тяжело, проверим session cap
            const sessionSetsThisMuscle = exercises.filter((e) => e.muscle === wp).reduce((a, e) => a + e.sets, 0);
            const sessionMrvCap = Math.round((lm.mrv * pedMrvMult) / Math.max(1, daysPerWeek));
            if (sessionSetsThisMuscle >= sessionMrvCap) continue;
          }
          const candidates = EXERCISE_CATALOG.filter(
            (e) =>
              (e.group || '').toLowerCase() === wp &&
              !seenNames.has(e.name) &&
              trueMuscleOf(e) !== null &&
              isSafeCandidateProgram(e),
          );
          if (candidates.length === 0) continue;
          const cat =
            candidates.find((c) => c.type === 'compound') ||
            candidates.find((c) => c.type === 'isolation') ||
            candidates[0];
          const wm = workMax[wp] || 70;
          const w = Math.round(wm * 0.65 * 10) / 10;
          exercises.push({
            name: cat.name,
            muscle: wp,
            role: 'accessory',
            character: 'памп',
            sets: 3,
            repsRange: [10, 12],
            rir: 3,
            workSets: Array.from({ length: 3 }, () => ({ reps: 10, rir: 3, weight: w, restSeconds: 60 })),
            restSeconds: 60,
            exerciseName: cat.name,
            comment: `🔥 Слабая группа ${wp} — accessory добивка: ${cat.name}, 3×10 @${w} кг, RIR 3.`,
            warmupSets: [],
            rationale: `Weak-group accessory для ${wp} (.DTO день-совместим)`,
          });
          seenNames.add(cat.name);
          allDayMuscles.add(wp);
        }
      }

      // Sort: primary first, then compound → isolation → pump finisher; faithful: respect original order
      // Adapt: tidy с sessionTag → orderSessionExercises ставит lead-muscle compound первым.
      if (mode !== 'faithful') {
        const _tidy = tidySessionExercises(exercises, undefined, sessionTag, undefined, opts.methodology);
        exercises.length = 0;
        exercises.push(..._tidy);
      }

      // ★ DUPE-дедупликация: удаляем упражнения с одинаковым именем (оставляем первое).
      // Дубликаты появляются когда программа содержит то же упражнение в разных ролях
      // (Deadlift → Row + Barbell Row → оба становятся "Тяга штанги в наклоне").
      {
        const seenIndex = new Map<string, number>();
        const deduped: typeof exercises = [];
        for (let i = 0; i < exercises.length; i++) {
          const name = exercises[i].exerciseName || exercises[i].name || '';
          const prevIdx = seenIndex.get(name);
          if (prevIdx !== undefined) {
            const kept = deduped[prevIdx];
            if (kept && exercises[i].sets > kept.sets) {
              const tail = kept.workSets[kept.workSets.length - 1] || exercises[i].workSets[0];
              while (kept.workSets.length < exercises[i].sets && tail) {
                kept.workSets.push({ ...tail });
              }
              kept.sets = exercises[i].sets;
            }
            continue;
          }
          seenIndex.set(name, deduped.length);
          deduped.push(exercises[i]);
        }
        if (deduped.length !== exercises.length) {
          exercises.length = 0;
          exercises.push(...deduped);
        }
      }

      // ★ Пересчёт sessionTag ПОСЛЕ всех преобразований (JUNK-фильтр, замены, дедупликация).
      // Раньше sessionTag вычислялся из исходных pd.exercises — после фильтрации состав
      // менялся (chest отфильтрован → остался только back → tag=ChestBack, но должен быть Back).
      // Теперь пересчитываем из финального состава упражлений → корректный tag для tidy.
      {
        const finalMuscles = exercises.map((e) => e.muscle);
        sessionTag = classifySessionTag(finalMuscles);
      }

      // L12: добавить суперсет-пары в конец дня (как отдельные упражнения)
      for (const ss of pendingSupersets) {
        const rMuscle = muscleGroupFromExName(ss.rightName, EXERCISE_CATALOG);
        if (weekExcludedProgram.has(rMuscle)) continue;
        const rCat = EXERCISE_CATALOG.find((e) => e.name === ss.rightName);
        if (!rCat || !isSafeCandidateProgram(rCat)) continue;
        exercises.push({
          muscle: rMuscle,
          name: rCat.name,
          role: 'accessory',
          character: 'памп' as any,
          sets: 3,
          repsRange: [10, 15],
          rir: 2,
          workSets: Array.from({ length: 3 }, () => ({ reps: 12, rir: 2, weight: 30, restSeconds: 30 })),
          exerciseName: rCat.name,
          comment: `[Суперсет с: ${ss.leftName}] Без отдыха между упражнениями.`,
          warmupSets: [],
          rationale: 'Суперсет: повышение плотности тренировки.',
        });
      }

      sessions.push({
        day: dIdx + 1,
        weekOffset: wIdx * daysPerWeek + dIdx + 1,
        character: hasHeavy ? 'тяж' : 'памп',
        sessionTag,
        exercises,
      });
    }

    // Deload: в adapt — снижение объёма (единственная точка применения
    // volumeMultiplier источника). Раньше формула 0.5/max(0.5, volMult) при
    // volMult=0.5 (cycleTemplateToFullProgram помечает делоды ×0.5) давала ×1 —
    // объём делода НЕ снижался (cycle-bb-m-beginner-ul-8 W8: 69 → 69 на enhanced,
    // dumbbell-8 W8 даже рос за счёт добивок). Faithful: НЕ применяется —
    // программа уже учитывает deload через volumeMultiplier/intensityMultiplier.
    if (isDeload && mode !== 'faithful') {
      const deloadVolMult = volMult < 1 ? volMult : 0.5;
      for (const sess of sessions) {
        for (const ex of sess.exercises) {
          ex.sets = Math.max(1, Math.round(ex.sets * deloadVolMult));
          ex.rir = Math.min(5, ex.rir + 1);
          for (const ws of ex.workSets) {
            ws.weight = Math.round(ws.weight * 0.85 * 10) / 10;
            ws.rir = Math.min(5, ws.rir + 1);
          }
        }
      }
      rationale.push(`🔋 Разгрузка нед ${weekNum}: объём ×${deloadVolMult}, RIR +1, вес -15%`);
    }

    // 3.8 (аудит BB-AUTO-EXHAUSTIVE): фаза/делод недели переносятся из источника.
    // Раньше program-путь терял их (weeks[].phase = ''), а applyPostPhaseProcessing
    // вызывался только при наличии опций → faithful и «минимальный» adapt шли без фаз,
    // а post-phase видел все недели как accumulation (делодные получали loadStrategy).
    const srcPhase = String(pw.phase || '').toLowerCase();
    const lastNonDeloadWeekIdx = program.weeks.reduce(
      (best, w2, idx2) => (!w2.deload && String(w2.phase || '').toLowerCase() !== 'deload' ? idx2 : best),
      -1,
    );
    let normPhase: BBPhase =
      srcPhase === 'deload' || isDeload
        ? 'deload'
        : srcPhase === 'peaking' || srcPhase === 'peak'
          ? 'peaking'
          : srcPhase === 'intensification'
            ? 'intensification'
            : 'accumulation';
    if (mode === 'adapt' && !isDeload) {
      if (opts.mesoTemplate === 'resensitization' && wIdx === 0) {
        normPhase = 'resensitization' as any;
        for (const sess of sessions) {
          for (const ex of sess.exercises) {
            const targetSets = Math.max(1, Math.round((ex.sets || 1) * 0.65));
            ex.sets = targetSets;
            ex.repsRange = [10, 14];
            (ex as any).tempoSpec = '3-1-1-0';
            if (Array.isArray(ex.workSets)) {
              ex.workSets = ex.workSets.slice(0, targetSets).map((ws) => ({
                ...ws,
                tempo: '3-1-1-0',
                weight: (ws as any).weight || 0,
              }));
            }
          }
        }
        rationale.push(`🌱 Ресенситизация нед ${weekNum}: объём ×0.65 (10–14 повт., темп 3-1-1-0).`);
      } else if (opts.mesoTemplate === 'metabolite' && wIdx === lastNonDeloadWeekIdx) {
        normPhase = 'metabolite' as any;
        for (const sess of sessions) {
          for (const ex of sess.exercises) {
            ex.repsRange = [15, 25];
            ex.restSeconds = 40;
            if (Array.isArray(ex.workSets)) {
              ex.workSets = ex.workSets.map((ws) => ({
                ...ws,
                reps: Math.max(Number(ws.reps) || 15, 15),
                restSeconds: 40,
              }));
            }
          }
        }
        rationale.push(`🔥 Метаболический блок нед ${weekNum}: 15–25 повт., отдых 40с.`);
      }
    }
    weeks.push({
      week: weekNum,
      phase: normPhase,
      ...(isDeload ? { deload: true } : {}),
      ...(normPhase === 'deload' ? { isDeloadLike: true } : {}),
      sessions,
    });
  }

  // Compute rotationMuscleVolume from week 1
  const rotationMuscleVolume: Record<string, number> = {};
  if (weeks.length > 0) {
    for (const sess of weeks[0].sessions) {
      for (const ex of sess.exercises) {
        rotationMuscleVolume[ex.muscle] = (rotationMuscleVolume[ex.muscle] || 0) + ex.sets;
      }
    }
  }

  // muscleFrequency — calculate from all weeks (avg per week)
  const muscleFrequency: Record<string, number> = {};
  if (weeks.length > 0) {
    for (const wk of weeks) {
      const weekMuscles = new Set<string>();
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          if (!excludedMuscles.has(ex.muscle)) weekMuscles.add(ex.muscle);
        }
      }
      for (const m of weekMuscles) muscleFrequency[m] = (muscleFrequency[m] || 0) + 1;
    }
    // normalize to per-week average
    for (const m of Object.keys(muscleFrequency)) {
      muscleFrequency[m] = Math.round((muscleFrequency[m] / weeks.length) * 10) / 10;
    }
  }

  // Pattern info for BBPlan
  const pattern = {
    id: program.id,
    name: program.name,
    description: program.description || '',
    rotationDays: 7,
    sessionsPerRotation: daysPerWeek,
    level: [program.level],
    schedule: (weeks[0]?.sessions || []).map((s, i) => ({
      kind: 'тренировка' as const,
      character: null,
      sessionTag: s.sessionTag || ['Upper', 'Lower', 'Push', 'Pull', 'Legs', 'FullBody'][i % 6],
    })),
  };

  if (mode !== 'faithful') rationale.push(SESSION_TIDY_RATIONALE);
  let finalPlan: BBPlan = { pattern, weeks, rotationMuscleVolume, rationale };

  // L8: ACWR из реальных sRPE-сессий (PED-логика первого режима) — единый расчёт
  // с mode 1 (buildBBPlan). Раньше mode 2 передавал acwrRatio: 1 (хардкод) → авто-делод
  // и ACWR-warning никогда не срабатывали.
  const acwrInfo = computeAcwrCyclePlan();
  const acwrRatio = acwrInfo.ratio;
  if (acwrRatio > 1.3) {
    rationale.push(`⚠ ACWR=${acwrRatio.toFixed(2)} (${acwrInfo.zone}) → план может потребовать разгрузочной недели`);
  }

  // Apply post-processing (интенс-техники/авто-делод/загрузка/авторег) — только adapt.
  // Faithful: программа сохраняется как есть (без изменения объёма/RIR/делода).
  // ACWR-warning показывается в обоих режимах (см. выше).
  if (
    mode === 'adapt' &&
    ((opts.intTechnique && opts.intTechnique !== 'none') ||
      weakPoints.length > 0 ||
      opts.loadStrategy ||
      opts.autoDeload ||
      opts.autoRegResult)
  ) {
    finalPlan = applyPostPhaseProcessing({
      plan: finalPlan,
      totalWeeks,
      workMax,
      loadStrategy: opts.loadStrategy as LoadStrategy,
      autoDeload: opts.autoDeload,
      deloadType: opts.deloadType,
      acwrRatio,
      autoRegResult: opts.autoRegResult,
      skipPhaseRedistribution: true,
      intensityTechnique: opts.intTechnique === 'none' ? 'none' : opts.intTechnique,
      weakPoints: weakPoints.length > 0 ? weakPoints : undefined,
    });
  }

  if (mode === 'adapt') {
    if ((opts as any).planStartWeek && !(finalPlan as any).planStartWeek) {
      (finalPlan as any).planStartWeek = (opts as any).planStartWeek;
    }
    const workoutSessions = loadWorkoutSessions();
    if (workoutSessions.length > 0) {
      finalPlan = applyFeedbackToBuild(finalPlan, workoutSessions, workMax, opts.loadStrategy as LoadStrategy);
      const volCorr2 = applyDiaryVolumeCorrection(finalPlan, workoutSessions);
      if (volCorr2.changes.length > 0) finalPlan = volCorr2.plan;
      const plateau = autoReplaceOnPlateau(finalPlan, workoutSessions, {
        equipment: eqList,
        avoidAxialLoad: avAxial,
        excludedExercises: opts.excludedExercises,
        mobilityRestrictions: effMobProgram,
      });
      if (plateau.changes.length > 0) {
        finalPlan = plateau.plan;
        rationale.push(...plateau.changes);
      }
    }
  }

  // Volume-landmarks
  // P0-4 (audit 2026-08): применяем eccentricMult к primary-упражнениям (только adapt)
  if (mode === 'adapt') {
    finalPlan = applyEccentricOverloadToPlan(finalPlan, opts.eccentricMult);
  }
  // 🔁 Донорское перераспределение специализации (adapt): слой поверх
  // рассчитанного объёма, базовые коэффициенты не меняются.
  if (mode === 'adapt' && specSchedule.active) {
    const tradeoffMrvByMuscle: Record<string, number> = {};
    // Пара с finalizeBBPlan (mrvMultiplier: pedMrvMult — ПОЛНЫЙ множитель):
    // floor донора и капы переноса масштабируются тем же effective
    // (PED × recovery × nutrition × lab), иначе recovery/lab занижали
    // floor донора в program-пути (mrvMult здесь — только PED).
    // + Parity с generic: капы целей поднимаются specMrv (weak ×1.2 / focus ×1.3).
    const tradeoffTargets = Array.from(new Set(specSchedule.blocks.flatMap((b) => b.targets)));
    const tradeoffSpecRes = {
      targets: tradeoffTargets,
      focus: specSchedule.focus,
      weak: tradeoffTargets,
      active: tradeoffTargets.length > 0,
    };
    for (const [m, lm] of Object.entries(allLandmarks)) {
      tradeoffMrvByMuscle[m] = Math.round((lm as any).mrv * pedMrvMult * specializationMrvFactor(m, tradeoffSpecRes));
    }
    const capLevel = String(opts.level ?? levelForLandmarks);
    const tradeoffReports = applyTradeoffToPlan(
      finalPlan,
      (w) => tradeoffForWeek(specSchedule, w),
      (w) => specResForWeekSchedule(specSchedule, w).targets,
      {
        level: levelForLandmarks,
        mrvByMuscle: tradeoffMrvByMuscle,
        workMax,
        equipment: eqList,
        maxExercisesPerSession: centralizedSessionLimits({ level: capLevel, trainingYears: opts.trainingYears })
          .maxExercises,
        maxWorkingSetsPerSession: centralizedSessionLimits({ level: capLevel, trainingYears: opts.trainingYears })
          .maxWorkingSets,
      },
    );
    for (const report of tradeoffReports) {
      if (report.removedSets > 0 || report.transferredSets > 0) {
        rationale.push(
          `🔁 Донорское перераспределение (нед ${report.week}): доноры [${report.donors.join(', ')}] — снято ${ruCount(report.removedSets, RU_SETS)}, перенесено ${report.transferredSets}, не использовано ${report.unusedSets}${report.notes.length ? ` (${report.notes.join('; ')})` : ''}.`,
        );
      }
    }
  }
  const volumeLandmarks = getBBVolumeLandmarks(finalPlan, levelForLandmarks, pedMrvMult);
  // Строгий A/B (adapt-only; faithful дословно — флаг игнится).
  if (mode === 'adapt' && opts.abPatternRotation) stashAbAvoidForWeekSessions(finalPlan.weeks);

  // Проход 17: режим объёма — общее правило (`bb-ped-profile`): пептиды (MGF/IGF-1)
  // — свой тир (кривая MRV ×1.13–1.24, капы по уровню), а не «список непуст».
  const programRegime: VolumeRegime = volumeRegimeOf({
    peds: effPedsProgram,
    pedDoses: effPedDosesProgram,
    onCourse: suppressPedProgram ? false : opts.onCourse,
  });
  const programOnCourse = programRegime === 'course';
  const programSessionLimits = centralizedSessionLimits({
    level: String(opts.level ?? levelForLandmarks),
    trainingYears: opts.trainingYears,
    peds: effPedsProgram,
    pedDoses: effPedDosesProgram,
    courseIntensity: opts.courseIntensity,
    // Аудит 2026-09 (методики должны применяться): объёмный режим и курс влияют
    // на лимиты сессии и в program-пути (раньше — NO-OP поле).
    trainingVolumeMode: opts.trainingVolumeMode,
    // Ядро P3-2 + проход 17: режим — дозо-зависимый профиль (пептиды ≠ курс).
    volumeRegime: programRegime,
  });
  // Единый passthrough методик program-пути (аудит 2026-09):
  //  • volumeScheme: FST-7 7-in-1 только enhanced без joint-guard (паритет с generic);
  //  • rotationMode / intensityLevel / onCourse / trainingVolumeMode — в finalize.
  const programVolumeScheme = (() => {
    const lvl = String(opts.level ?? levelForLandmarks);
    const pedMethod = recommendPEDMethodology({
      peds: effPedsProgram as any,
      pedDoses: effPedDosesProgram || {},
      level: lvl,
      goal: opts.goal,
      focus: opts.trainingFocus,
      phaseOverride: opts.pedPhaseOverride || 'auto',
    });
    const lowEstradiolGuard = Number.isFinite(opts.estradiolPgMl) && (opts.estradiolPgMl as number) < 15;
    if (lowEstradiolGuard) {
      rationale.push(
        `🦴 Суставной риск (E2 ${opts.estradiolPgMl} пг/мл < 15): FST-7 / агрессивная доработка ограничены.`,
      );
    }
    return resolveCycleVolumeScheme((opts as any).volumeScheme, {
      mode,
      level: lvl,
      jointGuard: !!pedMethod.jointGuard || lowEstradiolGuard,
      soloInsulin: !!pedMethod.insulinSafety?.soloWithoutAasGh,
    });
  })();
  const programFst7Seven = programVolumeScheme === 'fst7' && mode === 'adapt';
  // Частота МЫШЦЫ = число СЕССИЙ/нед (не «число недель»): спина в PPL = 2, не 1.
  // Берём максимум по неделям (делод-недели не урезают частоту).
  const sessionFreq: Record<string, number> = {};
  for (const wk of weeks) {
    const perWeek: Record<string, number> = {};
    for (const sess of wk.sessions) {
      const seen = new Set<string>();
      for (const ex of sess.exercises) seen.add(ex.muscle);
      for (const m of seen) perWeek[m] = (perWeek[m] || 0) + 1;
    }
    for (const [m, c] of Object.entries(perWeek)) sessionFreq[m] = Math.max(sessionFreq[m] || 0, c);
  }
  // Предписанные цели объёма по ВСЕМ мышцам (паритет с generic) — только adapt.
  const programVolumeTargets =
    mode === 'adapt'
      ? buildCycleVolumeTargets(allLandmarks as any, {
          level: levelForLandmarks,
          trainingYears: opts.trainingYears,
          onCourse: programOnCourse,
          peds: effPedsProgram,
          courseIntensity: opts.courseIntensity,
          volumeRegime: programRegime,
          goal: opts.goal,
          volumeGoal: opts.volumeGoal,
          labMrvMultiplier: (opts as any).labMrvMultiplier,
          nutritionRecoveryMult: nutritionMult * recoveryMult * ageMultProgram,
          trainingVolumeMode: opts.trainingVolumeMode,
          muscleFrequency: sessionFreq,
          doseAwareMrv: pedAdapt.combinedMrvMultiplier,
        })
      : undefined;
  const programMrvByMuscle: Record<string, number> | undefined =
    mode === 'adapt'
      ? (() => {
          const mrvMap: Record<string, number> = {};
          for (const [m, lmRaw] of Object.entries(allLandmarks as Record<string, { mrv?: number } | undefined>)) {
            const mrv = lmRaw?.mrv;
            if (!mrv) continue;
            let capMrv = Math.round(mrv * pedMrvMult);
            if (opts.trainingVolumeMode === 'high') {
              const lvl = String(opts.level ?? levelForLandmarks);
              const boost =
                lvl === 'enhanced' && (opts.trainingYears ?? 0) >= 6 ? 1.35 : lvl === 'enhanced' ? 1.3 : 1.25;
              capMrv = Math.round(capMrv * boost);
            }
            if (opts.sex === 'female' && (m === 'glutes' || m === 'hamstrings')) capMrv = Math.round(capMrv * 1.2);
            mrvMap[m] = capMrv;
          }
          raiseBackCapToOwnerCanon(mrvMap, {
            level: String(opts.level ?? levelForLandmarks),
            trainingYears: opts.trainingYears,
            onCourse: programOnCourse,
            courseIntensity: opts.courseIntensity,
          });
          const specTargetsProgram = new Set([...weakPoints, ...specSchedule.blocks.flatMap((b) => b.targets)]);
          for (const t of specTargetsProgram) {
            const lmSpec = (allLandmarks as any)[t];
            if (lmSpec?.mrv)
              mrvMap[t] = Math.round(
                mrvMap[t] * specializationMrvFactor(t, specResForWeekSchedule(specSchedule, 1)) || mrvMap[t],
              );
          }
          return mrvMap;
        })()
      : undefined;
  const finalized = finalizeBBPlan(
    {
      ...finalPlan,
      ...(programVolumeTargets ? { volumeTargets: programVolumeTargets } : {}),
      ...(programMrvByMuscle ? { mrvByMuscle: programMrvByMuscle } : {}),
      volumeLandmarks,
      muscleFrequency,
      // Контекст специализации/лимитов сохраняется для повторной финализации.
      specializationSchedule: specSchedule,
      priorityMuscles: [
        ...new Set([
          ...weakPoints,
          ...specSchedule.blocks.flatMap((b) => b.targets),
          ...(focusGroup ? [focusGroup] : []),
        ]),
      ],
      mrvMultiplier: pedMrvMult,
      maxWorkingSets: programSessionLimits.maxWorkingSets,
      maxExercises: programSessionLimits.maxExercises,
      volumeScheme: programVolumeScheme,
      trainingVolumeMode: opts.trainingVolumeMode,
      gradedMuscles: [...new Set(gradedInjuries.map((inj) => inj.muscle))],
      mobilityRestrictions: effMobProgram,
    },
    {
      // G8-tail: та же проброска калибровки MEV в гарды финалайзера (program-путь).
      mevCalibration: loadMEVCalibration(),
      reorder: mode !== 'faithful',
      expandAllMuscles: mode === 'adapt',
      priorityMuscles: [
        ...new Set([
          ...weakPoints,
          ...specSchedule.blocks.flatMap((b) => b.targets),
          ...(focusGroup ? [focusGroup] : []),
        ]),
      ],
      specializationSchedule: specSchedule,
      methodology: opts.methodology,
      // Паритет с generic/convert: goal-aware порядок и female-минимумы
      // должны работать и в program-пути (см. аналогичный комментарий выше).
      goal: opts.goal as BBFinalizeOptions['goal'],
      sex: opts.sex,
      level: opts.level ?? levelForLandmarks,
      volumeGoal: opts.volumeGoal,
      phaseSafety: true,
      controlledRotation: mode !== 'faithful',
      equipment: eqList,
      excludedExercises: [...exclIds],
      avoidAxialLoad: avAxial,
      allowStrengthLifts: opts.allowStrengthLifts,
      excludedMuscles: [...excludedMuscles],
      gradedMuscles: [...new Set(gradedInjuries.map((inj) => inj.muscle))],
      gradedInjuries: gradedInjuries.map((inj) => ({
        muscle: inj.muscle,
        exclude: inj.exclude,
        weightPct: inj.weightPct,
        volumePct: inj.volumePct,
        repsCap: inj.repsCap,
      })),
      mobilityRestrictions: effMobProgram,
      ensureMinimumVolume: mode !== 'faithful',
      // Dense-циклы (авторские сессии 11-13 упражнений при капе 14-20) упирались
      // в hardcoded-10 MEV-фидера — даём реальный лимит сессии.
      feederMaxExercises: programSessionLimits.maxExercises,
      workMax,
      mrvMultiplier: pedMrvMult,
      checkOrder: mode !== 'faithful',
      preserveSource: mode === 'faithful',
      trainingYears: opts.trainingYears,
      bodyweightCapability: opts.bodyweightCapability,
      supersetMode: (opts as any).supersetMode,
      volumeScheme: programVolumeScheme,
      fst7Seven: programFst7Seven,
      autoIntensityTechniques: opts.intTechnique !== 'none',
      rotationMode: (opts as any).rotationMode,
      onCourse: programOnCourse,
      // Проход 17: режим целиком (пептиды ≠ курс) — финализатор масштабирует
      // weeklyCapFor/MRV-гарды той же кривой, что и сборка.
      volumeRegime: programRegime,
      dcWidowmaker: dcGateProgram,
    },
  );
  // M3 (аудит BB-AUTO-EXHAUSTIVE §8.3): недельный MRV-кап program-пути —
  // паритет с convert-путём и generic. Раньше цикловой UI-путь
  // (cycleTemplateToFullProgram → programToBBPlan) не нёс ни mrvByMuscle,
  // ни недельного капа: cycle-08 beginner давал hamstrings effective 18 при
  // MRV 12, glutes 17.6 при 12 (валидатор — overflow на каждой неделе).
  if (mode === 'adapt') {
    // Проход 17: тот же режим, что у капов/целей (пептиды — не курс).
    const onCourseProgram = programOnCourse;
    const mrvByMuscle: Record<string, number> = {};
    for (const [m, lmRaw] of Object.entries(allLandmarks as Record<string, { mrv?: number } | undefined>)) {
      const mrv = lmRaw?.mrv;
      if (!mrv) continue;
      let capMrv = Math.round(mrv * pedMrvMult);
      // Аудит 2026-09: объёмный режим в program-adapt — паритет с generic
      // (+25/30/35% к потолкам; сам состав программы при этом не переписывается).
      if (opts.trainingVolumeMode === 'high') {
        const lvl = String(opts.level ?? levelForLandmarks);
        const boost = lvl === 'enhanced' && (opts.trainingYears ?? 0) >= 6 ? 1.35 : lvl === 'enhanced' ? 1.3 : 1.25;
        capMrv = Math.round(capMrv * boost);
      }
      // Female posterior boost: кап поднимается в такт объёмному ×1.2 (glutes/hams),
      // иначе кап стирает женский акцент (паритет convert/generic).
      if (opts.sex === 'female' && (m === 'glutes' || m === 'hamstrings')) capMrv = Math.round(capMrv * 1.2);
      mrvByMuscle[m] = capMrv;
    }
    raiseBackCapToOwnerCanon(mrvByMuscle, {
      level: String(opts.level ?? levelForLandmarks),
      trainingYears: opts.trainingYears,
      onCourse: onCourseProgram,
      courseIntensity: opts.courseIntensity,
    });
    const specTargetsProgram = new Set([...weakPoints, ...specSchedule.blocks.flatMap((b) => b.targets)]);
    for (const t of specTargetsProgram) {
      const lmSpec = (allLandmarks as any)[t];
      if (lmSpec?.mrv)
        mrvByMuscle[t] = Math.round(
          mrvByMuscle[t] * specializationMrvFactor(t, specResForWeekSchedule(specSchedule, 1)) || mrvByMuscle[t],
        );
    }
    const floorSetsFor = (muscle: string, _ex: any): number =>
      Math.min(2, perExerciseCap(level, muscle, opts.trainingYears, onCourseProgram));
    if (Array.isArray(opts.previousPlans) && opts.previousPlans.length >= 2) {
      const tp = tonnageProgression(opts.previousPlans as any);
      if (Number.isFinite(tp) && Math.abs(tp - 1) > 0.005) {
        for (const w of finalized.weeks) {
          if (w.phase === 'deload' || (w as any).deload || (w.phase as string) === 'resensitization') continue;
          for (const s of w.sessions) {
            for (const e of s.exercises) {
              if ((e as any).warmupActivator) continue;
              e.sets = Math.max(1, Math.round(e.sets * tp));
            }
          }
        }
        rationale.push(`📊 Тоннаж-прогрессия по серии планов: ×${tp.toFixed(2)}.`);
      }
    }
    if (
      opts.volumeRamp === 'preloaded' &&
      finalized.weeks[0] &&
      finalized.weeks[0].phase !== 'deload' &&
      (finalized.weeks[0].phase as string) !== 'resensitization'
    ) {
      for (const s of finalized.weeks[0].sessions) {
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          e.sets = Math.max(1, Math.round(e.sets * 1.12));
        }
      }
      rationale.push('🚀 Вход «Сразу разогнанный»: стартовая неделя увеличена до целевого объёма.');
    }
    if (opts.volumeWave === true) {
      let phaseW = 0;
      let lastPh = '';
      for (const w of finalized.weeks) {
        if (w.phase === 'deload' || (w as any).deload) continue;
        const ph = w.phase === 'intensification' || w.phase === 'peaking' ? w.phase : 'accumulation';
        phaseW = ph === lastPh ? phaseW + 1 : 1;
        lastPh = ph;
        const wf = getVolumeWaveFactor(phaseW, ph as BBPhase);
        if (Number.isFinite(wf) && wf > 0 && Math.abs(wf - 1) > 0.01) {
          for (const s of w.sessions) {
            for (const e of s.exercises) {
              if ((e as any).warmupActivator) continue;
              e.sets = Math.max(1, Math.round(e.sets * wf));
            }
          }
        }
      }
      rationale.push('🌊 Волновой объём внутри фаз применён.');
    }
    for (const w of finalized.weeks) {
      const isDeloadWeek = w.phase === 'deload' || (w as any).deload === true;
      const caps: Record<string, number> = { ...mrvByMuscle };
      const weekRes = specResForWeekSchedule(specSchedule, w.week);
      for (const t of weekRes.targets) {
        const lmSpec = (allLandmarks as any)[t];
        if (lmSpec?.mrv) {
          let baseCap = Math.round(lmSpec.mrv * pedMrvMult);
          if (opts.trainingVolumeMode === 'high') {
            const lvl = String(opts.level ?? levelForLandmarks);
            const boost = lvl === 'enhanced' && (opts.trainingYears ?? 0) >= 6 ? 1.35 : lvl === 'enhanced' ? 1.3 : 1.25;
            baseCap = Math.round(baseCap * boost);
          }
          if (opts.sex === 'female' && (t === 'glutes' || t === 'hamstrings')) baseCap = Math.round(baseCap * 1.2);
          caps[t] = Math.round(baseCap * specializationMrvFactor(t, weekRes));
        }
      }
      normalizeWeekMrv(w.sessions, caps, isDeloadWeek, {
        level,
        trainingYears: opts.trainingYears,
        onCourse: onCourseProgram,
      });
      // Эффективный трим: валидатор меряет direct+indirect против plan.mrvByMuscle.
      // Ключи aggregateBBVolume канонические (core→abs, delt_*→shoulders), а
      // e.muscle может быть сырым — матчим через trueMuscleOf.
      // Аудит 2026-10: допуск 1-в-1 как у validateBBPlan (BB_MRV_TOLERANCE,
      // цели специализации ×1.2) — строгий `> cap` резал program-планы
      // жёстче, чем их же измеряет валидатор.
      const weekSpecSet = new Set(weekRes.targets.map((t) => String(t || '').toLowerCase()));
      const tolFor = (muscle: string): number => {
        const isSpecTarget = weekSpecSet.has(muscle) || (/^delt_/.test(muscle) && weekSpecSet.has('shoulders'));
        return isSpecTarget ? 1.2 : BB_MRV_TOLERANCE;
      };
      for (let guard = 0; guard < 40; guard++) {
        const vol = aggregateBBVolume(w.sessions);
        let worst: { muscle: string; over: number } | null = null;
        for (const [muscle, values] of Object.entries(vol)) {
          const cap = caps[muscle] || mrvByMuscle[muscle];
          if (cap > 0 && values.effectiveSets > cap * tolFor(muscle)) {
            const over = values.effectiveSets - cap * tolFor(muscle);
            if (!worst || over > worst.over) worst = { muscle, over };
          }
        }
        if (!worst) break;
        const canon = (e: any): string => {
          try {
            return trueMuscleOf(e as any) || e.muscle;
          } catch {
            return e.muscle;
          }
        };
        // Схемные финишеры (FST-7/GVT/8×8) — назначенный протокол, не режем.
        const all = w.sessions.flatMap((s) =>
          s.exercises.filter(
            (e: any) =>
              !(e as any).warmupActivator &&
              !SCHEME_MARK_RE.test(String((e as any).comment || '')) &&
              (canon(e) === worst!.muscle || isDirectContributor(e, worst!.muscle)),
          ),
        );
        const cands = all
          .filter((e: any) => e.role !== 'primary' && e.sets > floorSetsFor(worst!.muscle, e))
          .sort((a: any, b: any) => a.sets - b.sets);
        if (cands.length > 0) {
          const victim = cands[0];
          victim.sets -= 1;
          if (Array.isArray(victim.workSets) && victim.workSets.length > victim.sets)
            victim.workSets = victim.workSets.slice(0, victim.sets);
        } else if (all.length > 1) {
          // Все на floor: удаляем самое мелкое упражнение мышцы за неделю
          // (accessory первыми; при их отсутствии — дубль-primary: cycle-bb-01
          // beginner держал 3 primary-упражнения хамстрингов → effective 15 > 12).
          // Сессию не опустошаем (последнее рабочее упражнение не трогаем).
          const accessories = all.filter((e: any) => e.role !== 'primary').sort((a: any, b: any) => a.sets - b.sets);
          const pool = accessories.length ? accessories : [...all].sort((a: any, b: any) => a.sets - b.sets);
          const victim = pool.find((e: any) => {
            const s = w.sessions.find((ss) => ss.exercises.includes(e));
            return !!s && s.exercises.filter((x: any) => !(x as any).warmupActivator).length > 1;
          });
          if (!victim) break;
          const s = w.sessions.find((ss) => ss.exercises.includes(victim));
          if (s) s.exercises = s.exercises.filter((e: any) => e !== victim);
        } else if (all.length === 1 && all[0].role === 'primary' && all[0].sets > 2) {
          // Единственное упражнение мышцы — режем сеты до floor 2.
          const only = all[0];
          only.sets -= 1;
          if (Array.isArray(only.workSets) && only.workSets.length > only.sets)
            only.workSets = only.workSets.slice(0, only.sets);
        } else {
          break;
        }
      }
    }
    syncBBPlanSetShape(finalized as any);
    (finalized as any).mrvByMuscle = mrvByMuscle;
  }
  // Сессионный кап рабочих сетов (beginner — hard-гарантия восстановления,
  // Волна-2.9): применяется и в faithful (авторские 19+ сетовые дни новичка
  // режутся по самому мелкому accessory до maxWorkingSets, сохраняя состав).
  if (mode === 'adapt' || levelForLandmarks === 'beginner') {
    for (const w of finalized.weeks) {
      for (const s of w.sessions) {
        for (let guard = 0; guard < 60; guard++) {
          const working = s.exercises.filter((e: any) => !(e as any).warmupActivator && !(e as any).optional);
          const totalSets = working.reduce((a: number, e: any) => a + e.sets, 0);
          if (totalSets <= programSessionLimits.maxWorkingSets) break;
          const cands = working
            .filter((e: any) => e.role !== 'primary' && e.sets > 1 && !/MGF\/IGF1 слот/.test(String(e.comment || '')))
            .sort((a: any, b: any) => {
              const sa =
                Number((a as any).schemeAssignedSets) > 0 || SCHEME_MARK_RE.test(String(a.comment || '')) ? 1 : 0;
              const sb =
                Number((b as any).schemeAssignedSets) > 0 || SCHEME_MARK_RE.test(String(b.comment || '')) ? 1 : 0;
              return sa - sb || (a.sets || 0) - (b.sets || 0);
            });
          if (cands.length === 0) break;
          const victim = cands[0];
          victim.sets -= 1;
          if (Array.isArray(victim.workSets) && victim.workSets.length > victim.sets)
            victim.workSets = victim.workSets.slice(0, victim.sets);
        }
      }
    }
    syncBBPlanSetShape(finalized as any);
  }
  // P0-12: платформенные пост-проходы program-пути — паритет с generic.
  if (Array.isArray(opts.availablePlates) && opts.availablePlates.length > 0) {
    const pl = applyPlateRoundingToPlan(finalized as any, opts.availablePlates, 20);
    if (pl.changed > 0) finalized.rationale.push(`🏋️ Пластины: ${pl.changed} весов приведены к доступному набору.`);
  }
  if (opts.rehabMuscles && opts.rehabMuscles.length > 0) {
    const rehabResult = applyRehabToPlan(finalized as any, opts.rehabMuscles, opts.rehabWeekStart ?? 1);
    if (rehabResult.changes.length > 0) {
      for (const m of opts.rehabMuscles) finalized.rationale.push(rehabNotes(m, opts.rehabWeekStart ?? 1));
    }
  }
  // Аудит 2026-09 (методики должны применяться): program-adapt получает те же
  // эффекты, что generic-путь — отдых по интенсивности и BFR-протокол.
  if (mode === 'adapt') {
    const intensityLevel = (opts as any).intensityLevel as 'light' | 'moderate' | 'high' | undefined;
    if (intensityLevel && intensityLevel !== 'moderate') {
      const restMult = intensityLevel === 'light' ? 1.2 : 0.8;
      let changed = 0;
      for (const w of finalized.weeks) {
        if ((w as any).phase === 'deload' || (w as any).deload) continue;
        for (const s of w.sessions)
          for (const e of s.exercises) {
            if ((e as any).warmupActivator) continue;
            if (e.restSeconds) {
              e.restSeconds = Math.round(e.restSeconds * restMult);
              changed++;
            }
            for (const ws of e.workSets || [])
              if ((ws as any).restSeconds) (ws as any).restSeconds = Math.round((ws as any).restSeconds * restMult);
          }
      }
      if (changed > 0)
        finalized.rationale.push(
          `⏱ Интенсивность «${intensityLevel === 'light' ? 'лёгкая' : 'высокая'}»: отдых ×${restMult} применён (${changed} упр.).`,
        );
    }
    if ((opts as any).bfrMode && !isPctProgram && !isCruiseProgram && levelForLandmarks !== 'beginner') {
      let bfrApplied = 0;
      for (const w of finalized.weeks) {
        if ((w as any).phase === 'deload' || (w as any).deload) continue;
        for (const sess of w.sessions) {
          for (const e of sess.exercises) {
            if ((e as any).warmupActivator || e.role !== 'accessory') continue;
            if (Number((e as any).schemeAssignedSets) > 0) continue;
            const isIso =
              (e as any).exerciseType === 'isolation' ||
              (e as any).type === 'isolation' ||
              /разгибан|сгибан|curl|raise|fly|мах|развод|шраг|pushdown|подъем|отведен|сведен|face.?pull|тяга.*лиц/i.test(
                e.name || '',
              );
            if (!isIso) continue;
            applyBfrPattern(e, (opts.workMax as any)?.[e.muscle] || 50);
            bfrApplied++;
          }
        }
      }
      if (bfrApplied > 0)
        finalized.rationale.push(
          `🩸 BFR-режим: ${bfrApplied} изоляций переведены в 30-15-15-15 @25% (объём и восстановление).`,
        );
    }
  }
  // Прямое расширение до предписанных целей (все мышцы).
  if (mode === 'adapt' && programVolumeTargets) {
    const expandCapsProgram: Record<string, number> = {};
    for (const [m, lm] of Object.entries(allLandmarks as any)) {
      const l = lm as any;
      if (l?.mrv) expandCapsProgram[m] = Math.round(l.mrv * pedMrvMult);
    }
    if (opts.sex === 'female') {
      if (expandCapsProgram.glutes) expandCapsProgram.glutes = Math.round(expandCapsProgram.glutes * 1.2);
      if (expandCapsProgram.hamstrings) expandCapsProgram.hamstrings = Math.round(expandCapsProgram.hamstrings * 1.2);
    }
    raiseBackCapToOwnerCanon(expandCapsProgram, {
      level: String(opts.level ?? levelForLandmarks),
      trainingYears: opts.trainingYears,
      onCourse: programOnCourse,
      courseIntensity: opts.courseIntensity,
    });
    expandPlanToTargets(finalized, programVolumeTargets, {
      level: levelForLandmarks,
      trainingYears: opts.trainingYears,
      onCourse: programOnCourse,
      caps: expandCapsProgram,
      maxWorkingSets: programSessionLimits.maxWorkingSets,
    });
  }
  (finalized as any).trainingVolumeMode = (opts as any).trainingVolumeMode || 'standard';
  (finalized as any).level = opts.level;
  (finalized as any).volumeScheme = programVolumeScheme;
  // Честность методик (аудит 2026-09): в режиме «точно по программе» порядок/
  // техники/схемы НЕ применяются (дословный источник). Флаг читает UI, чтобы
  // не показывать «выбрано = применено» там, где это не так.
  (finalized as any).methodologyApplied = mode !== 'faithful';
  (finalized as any).mrvMultiplier = pedMrvMult;
  (finalized as any).volumeGoal = opts.volumeGoal;
  (finalized as any).goal = (opts as any).goal;
  (finalized as any).trainingFocus = opts.trainingFocus;
  (finalized as any).methodology = opts.methodology;
  (finalized as any).trainingYears = opts.trainingYears;
  (finalized as any).courseIntensity = opts.courseIntensity;
  (finalized as any).workMax = { ...workMax };
  (finalized as any).inputSnapshot = {
    level: opts.level,
    goal: (opts as any).goal,
    workMax: opts.workMax ? { ...opts.workMax } : { ...workMax },
    trainingVolumeMode: (opts as any).trainingVolumeMode || 'standard',
    volumeGoal: opts.volumeGoal,
    trainingFocus: opts.trainingFocus,
    methodology: opts.methodology,
    trainingYears: opts.trainingYears,
    courseIntensity: opts.courseIntensity,
    fewerCompound: opts.fewerCompound,
    rotationMode: opts.rotationMode,
    abPatternRotation: opts.abPatternRotation,
    intensityLevel: opts.intensityLevel,
    avoidAxialLoad: opts.avoidAxialLoad,
    equipment: opts.equipment,
    injuries: opts.injuries,
    mobilityRestrictions: opts.mobilityRestrictions,
    favoriteExercises: opts.favoriteExercises,
    excludedExercises: opts.excludedExercises,
    autoDeload: opts.autoDeload,
    deloadType: opts.deloadType,
    loadStrategy: opts.loadStrategy,
    eccentricMult: opts.eccentricMult,
    calorieSurplus: opts.calorieSurplus,
    proteinPerKg: opts.proteinPerKg,
    labMrvMultiplier: opts.labMrvMultiplier,
    labWarnings: (opts as any).labWarnings,
    labIntensityNote: (opts as any).labIntensityNote,
    planStartWeek: (opts as any).planStartWeek,
    supersetMode: (opts as any).supersetMode,
    volumeScheme: (opts as any).volumeScheme,
    bodyFat: opts.bodyFat,
    leanMass: opts.leanMass,
    hrvMs: opts.hrvMs,
    sleepHours: opts.sleepHours,
    stressLevel: opts.stressLevel,
    weakPoints: opts.weakPoints,
    focusGroup: opts.focusGroup,
    specialization: opts.specialization,
    availablePlates: opts.availablePlates,
    rehabMuscles: opts.rehabMuscles,
    rehabWeekStart: opts.rehabWeekStart,
    dcMode: opts.dcMode,
    tempoProfile: opts.tempoProfile,
    mesoTemplate: opts.mesoTemplate,
    maxSessionMinutes: opts.maxSessionMinutes,
    pedPhase: opts.pedPhase,
    pedPhaseOverride: opts.pedPhaseOverride,
    estradiolPgMl: opts.estradiolPgMl,
    bannedPatterns: opts.bannedPatterns,
    vbt: opts.vbt,
    cooldownHistory: opts.cooldownHistory,
    cycleLength: opts.cycleLength,
    wearable: opts.wearable ? true : undefined,
    // P3-3: флаг методики доезжает до снимка — replan пересобирает остаток с DUP.
    dupMode: opts.dupMode,
    dupMuscles: opts.dupMuscles,
  };
  if (mode === 'adapt') {
    if (opts.tempoProfile && opts.tempoProfile !== 'auto') {
      for (const w of finalized.weeks) {
        if ((w as any).phase === 'deload' || (w as any).deload) continue;
        for (const s of w.sessions) {
          for (const e of s.exercises) {
            if ((e as any).warmupActivator) continue;
            const tSpec = tempoFor((e.character || 'памп') as any, undefined, (w as any).phase, e.name, {
              tempoProfile: opts.tempoProfile,
              eccentricMult: opts.eccentricMult,
            });
            (e as any).tempoSpec = tSpec.notation;
            for (const ws of e.workSets || []) (ws as any).tempo = tSpec.notation;
          }
        }
      }
    }
    if (opts.vbt && Number.isFinite(opts.vbt.bestVelocity) && Number.isFinite(opts.vbt.lastVelocity)) {
      const vbtRec = bbVbtRecommendation(
        opts.vbt.lift || '',
        opts.vbt.bestVelocity,
        opts.vbt.lastVelocity,
        opts.vbt.weightKg,
        {
          goal: opts.goal === 'strength_mass' ? 'strength' : 'mass',
        },
      );
      finalized.rationale.push(`⚡ VBT: ${vbtRec.recommendation}`);
      const vMult = vbtRec.lossPct >= 40 ? 0.8 : vbtRec.lossPct >= 25 ? 0.9 : 1;
      const rShift = vbtRec.lossPct >= 40 ? 2 : vbtRec.lossPct >= 25 ? 1 : 0;
      if (vMult < 1 && finalized.weeks[0] && (finalized.weeks[0] as any).phase !== 'deload') {
        for (const s of finalized.weeks[0].sessions) {
          for (const e of s.exercises) {
            if ((e as any).warmupActivator) continue;
            e.sets = Math.max(1, Math.round((e.sets || 0) * vMult));
            e.rir = Math.min(5, (Number(e.rir) || 2) + rShift);
            if (Array.isArray(e.workSets)) {
              e.workSets = e.workSets.slice(0, e.sets);
              for (const ws of e.workSets) ws.rir = e.rir;
            }
          }
        }
      }
    }
    // G5: боль/крепатура — паритет с generic-путём (adapt-only).
    if (opts.painLevel || (opts.soreness010 != null && Number.isFinite(opts.soreness010))) {
      try {
        const relief = applyRecoveryRelief(finalized, {
          painLevel: opts.painLevel,
          painLocation: opts.painLocation ?? null,
          soreness010: opts.soreness010 ?? null,
        });
        if (relief.changes.length > 0) {
          finalized.weeks = relief.plan.weeks;
          for (const ch of relief.changes) if (!finalized.rationale.includes(ch)) finalized.rationale.push(ch);
          syncBBPlanSetShape(finalized);
        }
      } catch {
        /* срез восстановления — best-effort, сборку не роняем */
      }
    }
    {
      const schemeFix = reconcileSchemeComments(finalized as any, {
        reason: (a, m) => `после сборки программы: ${a} из ${m} сетов`,
      });
      if (schemeFix.fixed > 0) {
        const parts: string[] = [];
        if (schemeFix.aspects.sets) parts.push(`${schemeFix.aspects.sets} — сеты`);
        if (schemeFix.aspects.reps) parts.push(`${schemeFix.aspects.reps} — повторы`);
        if (schemeFix.aspects.rest) parts.push(`${schemeFix.aspects.rest} — отдых`);
        finalized.rationale.push(
          `🎛 Схема объёма: у ${schemeFix.fixed} упр. комментарий приведён к факту после пост-проходов (${parts.join(', ')}).`,
        );
      }
    }
    if (opts.methodology === 'pre_exhaust') applyPreExhaustLoadsToPlan(finalized);
    if (opts.dupMode && opts.dupMode !== 'none' && level !== 'beginner') {
      const dupPlan = applyDUPOverlay(finalized, {
        mode: opts.dupMode,
        cycleDays: opts.dupMode === 'full_dup' ? 3 : 2,
        muscles: opts.dupMuscles && opts.dupMuscles.length ? opts.dupMuscles : undefined,
      });
      finalized.weeks = dupPlan.weeks;
      finalized.rationale = dupPlan.rationale;
    }
    if (opts.availablePlates?.length) {
      applyPlateRoundingToPlan(finalized as any, opts.availablePlates, 20);
    }
    applyLateMethodologyEnforcement(finalized, opts.methodology, opts.tempoProfile);
    enforceMaxSessionMinutes(finalized, opts.maxSessionMinutes, opts.methodology);
  }
  // Аудит Y: тот же класс, что и в цикл-пути — MRV-трим/rehab-relief правят
  // план после finalizeBBPlan, поэтому снимки факта пересобираются последними.
  refreshBBPlanSnapshots(finalized, {
    validationOptions: {
      level,
      trainingYears: opts.trainingYears,
      equipment: eqList,
      excludedExercises: opts.excludedExercises,
      excludedMuscles: [...excludedMuscles],
      avoidAxialLoad: avAxial,
      checkOrder: mode !== 'faithful',
      methodology: opts.methodology,
      specializationTargets: (finalized as any).priorityMuscles,
      onCourse: programOnCourse,
      trainingVolumeMode: opts.trainingVolumeMode,
      maxWorkingSets: (finalized as any).maxWorkingSets,
      maxExercises: (finalized as any).maxExercises,
    },
    specTargets: (finalized as any).priorityMuscles || [],
    canonicalMuscle: (m: string) => WEAK_TO_MUSCLE[m] || m,
    refreshFrequency: true,
    refreshValidationRationale: true,
    refreshRotationRationale: true,
  });
  return finalized;
}

// helper: get volume landmarks wrapper (used in adapt mode)
function _getLandmarksForMuscle(
  level: 'beginner' | 'intermediate' | 'advanced',
  muscle: string,
): { mev: number; mav: number; mrv: number } | null {
  try {
    const all = getAllVolumeLandmarks(level);
    return (all as any)[muscle] || null;
  } catch {
    return null;
  }
}
