import type { BBPlan } from './bb-builder.engine';
import type { VolumeRegime } from './bb-ped-profile';
import {
  syncBBPlanSetShape,
  validateBBPlan,
  resolveExerciseCatalogEntry,
  BB_MRV_TOLERANCE,
} from './bb-validator.engine';
import {
  tidySessionExercises,
  orderSessionExercises,
  arrangeSupersetBlocks,
  axialCostOf,
  isCompoundEx,
  shouldInterleave,
  MUSCLE_RU_SHORT,
  type SessionMethodology,
} from './bb-session-order.engine';
import { sanitizeTempoNotation } from './bb-tempo-rest';
import {
  aggregateBBVolume,
  buildBBVolumeTarget,
  exerciseVolumeContributions,
  indirectMuscleContributions,
  normalizeBBMuscle,
  sessionLimitsFor as centralizedSessionLimits,
  perExerciseCap,
  sessionMuscleRealismCap,
  sessionMuscleClass,
  prescribedSessionCap,
  weeklyCapFor,
  perSessionMuscleCap,
  sessionMuscleExerciseCap,
  distributeSetsByRole,
} from './bb-volume.engine';

/**
 * Indirect-вклад упражнения в мышцу с паритетом aggregateBBVolume
 * (exerciseVolumeContributions): self-indirect (французский жим → трицепс,
 * узкий жим на трицепс) НЕ считается — мышца уже получила direct за эти сеты.
 * Без этого капы режут глубже, чем меряет валидатор (фантомный overflow),
 * а топ-апы блокируются фантомным eff.
 */
function indirectToMuscle(ex: any, muscle: string): number {
  let v = 0;
  for (const c of indirectMuscleContributions(ex)) {
    if (c.muscle !== muscle) continue;
    if (normalizeBBMuscle(c.muscle) === normalizeBBMuscle((ex as any).muscle)) continue;
    v += (ex.sets || 0) * c.coefficient;
  }
  return v;
}
function finalizeSessionLimits(options: BBFinalizeOptions, plan?: any) {
  const lim = centralizedSessionLimits(
    {
      level: options.level,
      trainingYears: options.trainingYears,
      patternId: (options as any).patternId || plan?.pattern?.id,
      onCourse: (options as any).onCourse,
      peds: (options as any).peds,
      pedDoses: (options as any).pedDoses,
      volumeRegime: (options as any).volumeRegime,
      trainingVolumeMode: (options as any).trainingVolumeMode,
      volumeGoal: options.volumeGoal ?? (plan as any)?.volumeGoal,
    } as any,
    plan?.pattern ? ({ id: plan.pattern.id } as any) : undefined,
  );
  return {
    ...lim,
    maxWorkingSets: Number.isFinite(options.maxWorkingSets)
      ? Math.max(lim.maxWorkingSets, options.maxWorkingSets as number)
      : lim.maxWorkingSets,
    maxExercises: Number.isFinite(options.maxExercises)
      ? Math.max(lim.maxExercises, options.maxExercises as number)
      : lim.maxExercises,
  };
}

import { estimateBBSessionCost, fitBBSessionToBudget } from './bb-fatigue.engine';
import { REP_SCHEMES, isWidowmakerExercise } from './bb-rep-schemes.engine';
import { INTENSITY_TECHNIQUES, techniquesFor } from './bb-intensity-techniques';
import { buildProgressionRule } from './bb-progression-rule';
import { TAG_MUSCLES } from './bb-day-types';
import { analyzeBBRotation } from './bb-rotation.engine';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { catalogByMuscle, findCatalogExercise } from './bb-catalog-index';
import { trueMuscleOf, derivePattern } from '../movement-pattern';
import { bbExerciseTier, isInappropriateBB } from './bb-exercise-tier.engine';
import {
  isHardAdvanced,
  isPoolAllowed,
  isLevelAllowed,
  isCandidateAllowed,
  swapExerciseForLevel,
} from './bb-exercise-levels.engine';
import { isAxialLoadExercise } from '../exercise-selector.engine';
import { computeVolumeLandmarks, getVolumeLandmarks } from '../volume-landmarks.engine';
import { MUSCLE_LABEL_RU } from '../volume-landmarks.engine';
import { ruCount, ruAdjCount, RU_SETS, RU_EXERCISES, RU_ADJ_SECONDARY } from '../ru-plural';
import { calibratedLandmarksFor, type MEVCalibration } from './bb-mev-calibration.engine';
import {
  refreshBBPlanSnapshots,
  validationRationaleLines,
  rotationRationaleLines,
  VALIDATION_LINE_PREFIX,
  ERROR_LINE_PREFIX,
  ROTATION_LINE_PREFIX,
} from './bb-plan-snapshot.engine';
import { buildExerciseInstructions } from './bb-exercise-instructions.engine';
import { applyTaperToFinalWeeks, isDeloadLikeWeek } from './bb-autocoach.engine';
import {
  annotateBackExercise,
  verticalPullProfile,
  classifyLegExercise,
  annotateArmExercise,
  classifyArmExercise,
  classifyBackExercise,
} from './bb-back-quality.engine';
import { WEAK_TO_MUSCLE, isBBJunk } from './bb-builder.engine';
// G1-рампа: кап недельного потолка «Вход в мезоцикл» переустанавливается на
// revalidate (см. финал finalizeBBPlan). Импорт из билдера — функция уровня
// модуля, вызывается только внутри функций (циклическая связь bb-builder ↔
// bb-finalize существует и для normalizeWeekMrv ниже).
import { normalizeWeekMrv, enforceRampWeeklyCap } from './bb-builder.engine';
import { isMobilityRestricted } from './bb-mobility.engine';
import {
  expandDonorMuscles,
  isSpecializationFocus,
  isSpecializationWeak,
  specResForWeekSchedule,
  tradeoffForWeek,
  type SpecializationSchedule,
} from './bb-specialization.engine';
import { ANGLE_CLASSES, lengthenedBonus } from './bb-exercise-selection.engine';
import { SPLIT_PATTERNS } from './bb-split-patterns';
import { normalizeEquipmentIds, equipmentAllows } from './bb-equipment';

function bbLateCandidateOk(x: any, options: BBFinalizeOptions, strictLevel = true): boolean {
  if (!x || isBBJunk(x)) return false;
  const cap = options.bodyweightCapability;
  const nm = String(x.name || '');
  if (/подтяг|pull.?up|chin.?up/i.test(nm)) {
    const canPull =
      cap &&
      ((cap.pullUpsStrict ?? 0) >= 5 ||
        (cap.chinUpsStrict ?? 0) >= 5 ||
        (cap.weightedPullUpLoad ?? 0) > 0 ||
        (cap.assistedPullUpLoad ?? 0) > 0);
    if (!canPull) return false;
  }
  if (cap?.dipsStrict === 0 && /брус|\bdips?\b/i.test(nm) && !/гравитрон|трен|машин|assist/i.test(nm)) return false;
  if (cap?.pushUpsStrict === 0 && /отжиман.*пол|push.?up/i.test(nm)) return false;
  const lvl = String(options.level || '').toLowerCase();
  const maxTier = lvl === 'advanced' || lvl === 'enhanced' ? 3 : 2;
  return isCandidateAllowed(x, {
    level: options.level,
    strictLevel,
    equipment: options.equipment,
    excludedExercises: options.excludedExercises,
    avoidAxialLoad: options.avoidAxialLoad,
    mobilityRestrictions: options.mobilityRestrictions,
    maxTier,
  });
}

/** Слабая подгруппа → обязательный функциональный паттерн (специализация:
 *  не просто больше сетов, а целевое упражнение под слабое место).
 *  Волна 5.2 (BB-AUTO-EXHAUSTIVE-PRO): единый источник — экспортируется,
 *  потребители/тесты не держат локальных копий (паритет с ANGLE_CLASSES). */
export const WEAK_PATTERN_REQ: Record<string, RegExp> = {
  chest_upper: /жим.*(наклонн|incline)|(наклонн|incline).*жим/i,
  chest_mid: /жим лёжа|жим.*лёж|bench/i,
  chest_lower: /жим.*(нижн|decline)|decline.*press|брус|dip/i,
  back_width: /подтяг|верхн.*блок|lat.?pull|пуловер|прям.*рук/i,
  back_thickness: /тяга|row/i,
  upper_back: /лиц.*тяга|face.?pull|тяга.*груд|upper.?back/i,
  rear_delts: /обратн|rear|задн.*дельт|лиц.*тяга|face.?pull/i,
  traps: /шраг|shrug/i,
  quads: /присед|жим.*ног|leg.?press|разгибан.*ног/i,
  hamstrings: /сгибан.*ног|румын|rdl|гудморнинг|good.?morning/i,
  glutes: /мост|hip.?thrust|отведен.*бедр|abduction|kick.?back/i,
  calves: /носк|calf/i,
  delt_mid: /мах|lateral|отведен.*рук/i,
  delt_front: /жим.*стоя|жим.*сидя|армейск|front.?raise|перед.*собой/i,
  delt_rear: /обратн|rear|задн.*дельт|лиц.*тяга|face.?pull/i,
  biceps: /сгибан|curl/i,
  triceps: /разгибан|pushdown|француз|french|жим.*узк|close.?grip/i,
  forearms: /запяст|wrist|зоттман/i,
  abs: /скручиван|crunch|подъём.*ног/i,
  lower_back: /гиперэкстенз|back.?extension/i,
};

/** Канонические мышцы-доноры недели по tradeoff-политике расписания.
 *  Additive-проходы финализатора обязаны НЕ возвращать этим мышцам объём. */
function tradeoffDonorsForWeek(options: BBFinalizeOptions, week: number): Set<string> {
  const schedule = options.specializationSchedule;
  if (!schedule) return new Set();
  const policy = tradeoffForWeek(schedule, week);
  if (!policy || policy.mode === 'none' || policy.donorMuscles.length === 0) return new Set();
  return new Set(expandDonorMuscles(policy.donorMuscles).map((m) => WEAK_TO_MUSCLE[m] || m));
}

/**
 * Специализация/слабые группы: гарантирует целевой паттерн для каждой слабой
 * подгруппы в релевантной сессии. Не просто больше сетов — конкретное
 * упражнение под слабое место (chest_upper → наклонный жим, back_width →
 * вертикальная тяга и т.д.). Заменяет непрофильную изоляцию; при отсутствии
 * слотов добавляет 3 сета памп (в пределах лимитов сессии).
 */
function ensureWeakPatternCoverage(session: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const weakPoints = options.priorityMuscles || [];
  if (!weakPoints.length) return;
  // Строгий A/B (флаг вкл = выбор пользователя за ротацию): sibling-сессия
  // несёт stash'нутый avoid — кандидаты с избегаемым паттерном не форсируются.
  // Первая сессия тега (без avoid) гарантию держит, недельное покрытие цело.
  // Без stash — legacy 1-в-1 (weak-need побеждает всегда).
  const abAvoid: string[] = (session as any)?.abAvoidPatterns || [];
  const isAvoided = (x: any): boolean => {
    if (!abAvoid.length) return false;
    try {
      return abAvoid.includes(derivePattern(x));
    } catch {
      return false;
    }
  };
  // Кандидат целевого паттерна с учётом строгого A/B: предпочитаем
  // не-avoided; если ВСЕ кандидаты избегаемые — undefined (ротация побеждает
  // в этой сессии, первая сессия тега гарантию держит).
  const findCandidate = (wp: string, canonical: string, working: any[]): any => {
    const req = WEAK_PATTERN_REQ[wp];
    const matchPred = (strict: boolean) => (x: any) => {
      if (trueMuscleOf(x) !== canonical) return false;
      if (!req.test(x.name || '')) return false;
      if (working.some((e: any) => e.name === x.name)) return false;
      return bbLateCandidateOk(x, options, strict);
    };
    let matches = (EXERCISE_CATALOG as any[]).filter(matchPred(true));
    if (!matches.length) matches = (EXERCISE_CATALOG as any[]).filter(matchPred(false));
    if (!matches.length) return undefined;
    return matches.find((m) => !isAvoided(m)) || undefined;
  };
  const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
  for (const wp of weakPoints) {
    const pattern = WEAK_PATTERN_REQ[wp];
    if (!pattern) continue;
    const canonical = WEAK_TO_MUSCLE[wp] || wp;
    const hasAny = working.some((e: any) => (e.muscle || '') === canonical);
    if (!hasAny) continue; // сессия не релевантна слабой группе
    // Паттерн проверяем ТОЛЬКО на упражнениях canonical мышцы (иначе «Тяга
    // штанги в наклоне» или «Подъём на наклонной скамье» ловят чужие regex).
    const canonicalItems = working.filter((e: any) => (e.muscle || '') === canonical);
    if (canonicalItems.some((e: any) => pattern.test(e.name || ''))) continue; // паттерн уже есть
    // Замена: непрофильная изоляция слабой мышцы → целевой паттерн. Если
    // изоляций нет (все жимы primary) — заменяем второй primary (не главный
    // compound), чтобы слабая подгруппа получила целевое движение.
    const slot =
      canonicalItems.find((e: any) => e.role === 'accessory' && !pattern.test(e.name || '')) ||
      canonicalItems.filter((e: any) => e.role === 'primary' && !pattern.test(e.name || '')).slice(1)[0];
    if (slot) {
      const candidate = findCandidate(wp, canonical, working);
      if (candidate) {
        slot.name = candidate.name;
        slot.exerciseName = candidate.name;
        // Целевое движение слабой группы защищено от budget-фита (не удаляется).
        slot.role = 'primary';
        slot.rationale = `Специализация: слабая «${wp}» → ${candidate.name}`;
      }
      continue;
    }
    // Нет слотов — добавляем, если позволяет лимит упражнений сессии.
    const maxEx =
      options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
        ? 14
        : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 1
          ? 12
          : 10;
    if (working.length >= maxEx) continue;
    const candidate = findCandidate(wp, canonical, working);
    if (!candidate) continue;
    const baseWeight = options.workMax?.[canonical] || 50;
    session.exercises.push({
      muscle: canonical,
      name: candidate.name,
      exerciseName: candidate.name,
      role: 'accessory',
      character: 'памп',
      sets: 3,
      repsRange: [12, 18],
      rir: 3,
      restSeconds: 60,
      warmupSets: [],
      workSets: Array.from({ length: 3 }, () => ({
        reps: 15,
        rir: 3,
        weight: Math.round(baseWeight * 0.35 * 10) / 10,
        restSeconds: 60,
      })),
      rationale: `Специализация: слабая «${wp}» → ${candidate.name} (памп 3×12-18)`,
    });
  }
}

const SMALL_MUSCLES = new Set(['biceps', 'triceps', 'forearms', 'calves', 'traps', 'abs', 'shoulders']);

function dedupeAdaptivePatterns(
  session: { exercises: any[] },
  priorityMuscles: string[] = [],
  optionsHighVolumeBack = false,
  isPPL = false,
): void {
  const priority = new Set(priorityMuscles);
  const counts = new Map<string, number>();
  const ranked = session.exercises
    .map((exercise, index) => ({ exercise, index }))
    .sort((a: any, b: any) => {
      const primary = (b.exercise.role === 'primary' ? 1 : 0) - (a.exercise.role === 'primary' ? 1 : 0);
      if (primary) return primary;
      const priorityDiff = (priority.has(a.exercise.muscle) ? 1 : 0) - (priority.has(b.exercise.muscle) ? 1 : 0);
      return priorityDiff || a.index - b.index;
    });
  const keep = new Set<any>();
  for (const item of ranked) {
    const muscle = item.exercise.muscle || '';
    const pattern =
      item.exercise.muscle === 'back'
        ? annotateBackExercise(item.exercise).movementPattern || derivePattern(item.exercise)
        : derivePattern(item.exercise);
    const key = `${muscle}:${pattern}`;
    const highVolumeBack = muscle === 'back' && optionsHighVolumeBack;
    const cap = highVolumeBack
      ? pattern === 'vertical_pull'
        ? 1
        : pattern === 'heavy_row'
          ? 2
          : 1
      : isPPL && ['shoulders', 'biceps', 'triceps'].includes(muscle)
        ? 2
        : SMALL_MUSCLES.has(muscle)
          ? 1
          : 2;
    const count = counts.get(key) || 0;
    // Back specialization is not a license for repeated primary rows. Keep
    // the pattern cap even for primary exercises; volume is distributed into
    // distinct patterns/sets instead of duplicating the same row every day.
    if (count >= cap && (item.exercise.role !== 'primary' || (optionsHighVolumeBack && muscle === 'back'))) continue;
    counts.set(key, count + 1);
    keep.add(item.exercise);
  }
  session.exercises = session.exercises.filter((exercise) => keep.has(exercise));
}

/**
 * Финальная раскладка back-бюджета для experienced enhanced.
 * Нельзя оставлять вторую Upper/Pull-сессию с одним движением только из-за
 * freshness/rotation. Добавляются реальные упражнения из каталога, а не
 * переименованные копии; затем бюджет распределяется по ним.
 */
function syncExHeaderToSets(ex: any): void {
  if (!ex || !Array.isArray(ex.workSets)) return;
  const lo = ex.repsRange?.[0];
  const hi = ex.repsRange?.[1];
  for (const ws of ex.workSets) {
    if (!ws || ws.technique || ws.miniSets) continue;
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      if ((ws.reps || 0) < lo || (ws.reps || 0) > hi) {
        ws.reps = Math.round((lo + hi) / 2);
      }
    }
    if (Number.isFinite(ex.rir)) ws.rir = ex.rir;
    if (Number.isFinite(ex.restSeconds) && ws.restSeconds != null) ws.restSeconds = ex.restSeconds;
  }
}

function allocateExperiencedBackSession(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource || options.level !== 'enhanced' || (options.trainingYears ?? 0) < 3) return;
  if (tradeoffDonorsForWeek(options, (week as any)?.week ?? 0).has('back')) return;
  // FullBody уже планирует back штатно через buildSession; дополнительный
  // allocation здесь вытесняет ноги/руки/плечи из остальных FullBody-сессий.
  if (!/^(Upper|UpperPower|UpperHyp|Pull|Back|ChestBack|Torso)$/i.test(session.sessionTag || '')) return;
  // Чередование тяж/памп для про: нечётный день — тяж (horizontal rows 4-5×6-10
  // RIR 1-2, механическое напряжение); чётный — памп (vertical + lat-изоляции
  // 3-4×12-18 RIR 3, метаболический стресс).
  const heavyDay = (session.day ?? 1) % 2 === 1;

  let current: any[] = session.exercises.filter((e: any) => e.muscle === 'back' && !(e as any).warmupActivator);
  // Переработка существующих back-упражнений под характер дня (тяж/памп).
  for (const e of current) {
    if (heavyDay) {
      e.character = 'тяж';
      e.rir = Math.min(e.rir ?? 2, 2);
      e.repsRange = [6, 10];
    } else {
      e.character = 'памп';
      e.rir = 3;
      e.repsRange = [12, 18];
      if (e.sets > 4) {
        e.sets = 4;
        e.workSets = e.workSets.slice(0, 4);
      }
    }
    syncExHeaderToSets(e);
  }
  // В adapt библиотечная FullBody-программа может вообще не содержать back
  // после исходной фильтрации. Добавляем back-блок только в каждую вторую
  // подходящую сессию, чтобы не превратить FullBody в ежедневный Pull-день.
  if (!current.length) {
    if (session.day % 2 === 0) return;
    const eqAllowed = normalizeEquipmentIds(options.equipment || []);
    const seed = EXERCISE_CATALOG.find((x: any) => {
      if (trueMuscleOf(x) !== 'back' || !/row|тяга/i.test(x.name)) return false;
      if (isBBJunk(x) || isInappropriateBB(x)) return false;
      if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
      if (options.avoidAxialLoad && isAxialLoadExercise(x)) return false;
      if (isMobilityRestricted(x, options.mobilityRestrictions)) return false;
      if (!isPoolAllowed(options.level, x)) return false;
      if (eqAllowed.length > 0 && !equipmentAllows(eqAllowed, x.equipment as any)) return false;
      return true;
    });
    if (!seed) return;
    const wm = options.workMax?.back || 80;
    const base = {
      muscle: 'back',
      name: seed.name,
      exerciseName: seed.name,
      role: 'primary',
      character: 'тяж',
      sets: 4,
      repsRange: [8, 12],
      rir: 2,
      exerciseType: seed.type || 'compound',
      restSeconds: 150,
      workSets: Array.from({ length: 4 }, () => ({
        reps: 10,
        rir: 2,
        weight: Math.round(wm * 0.65 * 10) / 10,
        restSeconds: 150,
      })),
      warmupSets: [],
      rationale: 'Опытный уровень: адаптация — распределение объёма спины (добавлен полноценный блок из 4 сетов)',
      comment: 'Адаптация: добавлен полноценный блок спины для покрытия объёма (тяж, 4×8-12, RIR 2).',
    };
    session.exercises.push(base);
    current = [base];
  }
  const years = options.trainingYears ?? 0;
  // FullBody — не back-день: здесь спина не должна вытеснять ноги/руки/плечи.
  // В FullBody-сессии back-блок ограничен до 3 упражнений / 12 сетов.
  const isFullBody = /FullBody/i.test(session.sessionTag || '');
  // Аудит 2026-09 (Волна 0): цель сессии — из КАНОНА (недельный рецепт ÷ число
  // стимулов), а не зашитые 22/18 сетов и 6 упражнений. Для про-на-курсе канон
  // спины = 60/нед ÷ 2 Pull = 30 сетов/сессию и 7 упражнений (правило «6-8
  // упражнений на мышцу»). Зашитые числа делали недельный рецепт недостижимым.
  const canonWeeklyBack = weeklyCapFor({
    muscle: 'back',
    level: options.level,
    trainingYears: options.trainingYears,
    onCourse: options.onCourse,
    courseIntensity: options.courseIntensity,
    doseAwareMrv: options.doseAwareMrv,
    volumeRegime: options.volumeRegime,
  });
  const canonSessSets = Math.max(years >= 6 ? 22 : 18, Math.round(canonWeeklyBack / 2));
  const targetExercises = isFullBody ? 3 : Math.max(years >= 6 ? 6 : 5, sessionMuscleExerciseCap(canonSessSets));
  const targetSets = isFullBody ? 12 : Math.max(years >= 6 ? 22 : 18, canonSessSets);
  // Чередование тяж/памп для про: нечётный день — тяж (horizontal rows 4-5×6-10
  // RIR 1-2, механическое напряжение); чётный — памп (vertical + lat-изоляции
  // 3-4×12-18 RIR 3, метаболический стресс). Паттерны в памп-день не тяжёлые.
  const patternOrder = heavyDay
    ? ['heavy_row', 'supported_row', 'unilateral_row', 'vertical_pull', 'lat_isolation', 'upper_back']
    : ['vertical_pull', 'lat_isolation', 'upper_back', 'heavy_row', 'supported_row', 'unilateral_row'];
  const usedNames = new Set(current.map((e) => e.name));
  const usedPatterns = new Set(current.map((e) => annotateBackExercise(e).movementPattern));
  const template = current[0];
  const normEqBack = normalizeEquipmentIds(options.equipment || []);
  const excludedBack = new Set(options.excludedExercises || []);
  const allowed = (candidate: any) => {
    if (trueMuscleOf(candidate) !== 'back') return false;
    if (usedNames.has(candidate.name)) return false;
    if (excludedBack.has(candidate.id) || excludedBack.has(candidate.name)) return false;
    if (options.avoidAxialLoad && isAxialLoadExercise(candidate)) return false;
    if (isMobilityRestricted(candidate, options.mobilityRestrictions)) return false;
    // Bodyweight capability: без подтверждённой способности подтягивания не
    // выбираются как primary — берём pulldown/машину вместо.
    if (/подтяг|pull.?up|chin/i.test(candidate.name || '')) {
      const cap = options.bodyweightCapability;
      const canPullUp =
        cap &&
        ((cap.pullUpsStrict ?? 0) >= 5 ||
          (cap.chinUpsStrict ?? 0) >= 5 ||
          (cap.weightedPullUpLoad ?? 0) > 0 ||
          (cap.assistedPullUpLoad ?? 0) > 0);
      if (!canPullUp) return false;
    }
    if (normEqBack.length > 0 && !equipmentAllows(normEqBack, candidate.equipment as any)) return false;
    return true;
  };

  // Приоритет: закрыть разные функциональные классы, а не набрать ещё один
  // верхний блок. Каталог остаётся источником реального названия упражнения.
  // В памп-день вертикальные тяги/лат-изоляции получают приоритет над тяжёлыми
  // горизонтальными тягами (чередование тяж/памп).
  for (const wantedPattern of patternOrder) {
    if (current.length >= targetExercises) break;
    if (usedPatterns.has(wantedPattern)) continue;
    const candidate = EXERCISE_CATALOG.find(
      (x: any) =>
        allowed(x) && annotateBackExercise({ ...template, name: x.name } as any).movementPattern === wantedPattern,
    );
    if (!candidate) continue;
    const tagged: any = annotateBackExercise({ ...template, name: candidate.name } as any);
    const added: any = structuredClone(template);
    added.name = candidate.name;
    added.exerciseName = candidate.name;
    // Аудит Sep 2026 (качество цикла): не тащим чужой профиль/комментарий
    // лид-упражнения — enrich достроит инструкции по собственному имени.
    added.executionProfile = undefined;
    added.comment = undefined;
    added.movementPattern = tagged.movementPattern;
    added.backSubgroup = tagged.backSubgroup;
    added.role = 'primary';
    added.sets = Math.max(3, Math.min(5, template.sets || 4));
    // Тяж-день: rows тяжёлые (6-10 reps). Памп-день: vertical/lat лёгкие (12-18).
    if (!heavyDay) {
      added.character = 'памп';
      added.rir = 3;
      added.repsRange = [12, 18];
      const sample = template.workSets?.[template.workSets.length - 1] || { reps: 15, rir: 3, weight: 0 };
      added.workSets = Array.from({ length: added.sets }, () => ({ ...sample, reps: 15, rir: 3 }));
    } else {
      added.character = 'тяж';
      added.rir = Math.min(added.rir ?? 2, 2);
      added.repsRange = [6, 10];
    }
    session.exercises.push(added);
    current.push(added);
    usedNames.add(candidate.name);
    usedPatterns.add(wantedPattern);
  }

  // Если каталог не дал все классы, увеличиваем рабочие подходы в уже
  // выбранных реальных движениях до profile target.
  let total = current.reduce((sum, e) => sum + (e.sets || 0), 0);
  for (const exercise of current) {
    while (total < targetSets && exercise.sets < 5) {
      const sample = exercise.workSets?.[exercise.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
      exercise.sets += 1;
      exercise.workSets.push({ ...sample });
      total += 1;
    }
    if (total >= targetSets) break;
  }
  // Cap 5 сетов/упражнение: если target не достигнут (22-18 сетов), добираем
  // ДОПОЛНИТЕЛЬНЫМ упражнением (а не 6-8 подходами в одном движении).
  if (total < targetSets && current.length < targetExercises) {
    for (const candidate of EXERCISE_CATALOG) {
      if (total >= targetSets || current.length >= targetExercises) break;
      if (!allowed(candidate)) continue;
      if (usedNames.has(candidate.name)) continue;
      const candidatePattern = annotateBackExercise({ ...template, name: candidate.name } as any).movementPattern;
      if (usedPatterns.has(candidatePattern)) continue;
      const added: any = structuredClone(template);
      added.name = candidate.name;
      added.exerciseName = candidate.name;
      // Аудит Sep 2026: чужой профиль/комментарий не переносим (enrich пересоберёт).
      added.executionProfile = undefined;
      added.comment = undefined;
      added.movementPattern = candidatePattern;
      added.backSubgroup = annotateBackExercise({ ...template, name: candidate.name } as any).backSubgroup;
      added.role = 'primary';
      added.sets = Math.min(5, Math.max(3, targetSets - total));
      if (!heavyDay) {
        added.character = 'памп';
        added.rir = 3;
        added.repsRange = [12, 18];
      } else {
        added.character = 'тяж';
        added.rir = Math.min(added.rir ?? 2, 2);
        added.repsRange = [6, 10];
      }
      const sample = template.workSets?.[template.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
      added.workSets = Array.from({ length: added.sets }, () => ({ ...sample }));
      session.exercises.push(added);
      current.push(added);
      usedNames.add(candidate.name);
      usedPatterns.add(candidatePattern);
      total += added.sets;
    }
  }
  // Аудит 2026-09 (Волна 0): финальная форма сетов по ПРИНЦИПУ владельца —
  // якорное (первое) упражнение получает 5 подходов, дальше 4. Сумма РОВНО
  // равна цели: 30 по 7 → 5+5+4+4+4+4+4. Раньше добор шёл «до 5 в каждое по
  // кругу» и остаток валился в одно движение (3+3+3+3+3+3+8), из-за чего
  // недельный рецепт спины 60 не набирался.
  const roleDist = distributeSetsByRole(
    targetSets,
    current.length,
    current.map(() => perExerciseCap(options.level, 'back', options.trainingYears, options.onCourse)),
  );
  for (let i = 0; i < current.length; i++) {
    const ex = current[i];
    const want = roleDist[i];
    if ((ex.sets || 0) === want) continue;
    ex.sets = want;
    if (!Array.isArray(ex.workSets)) ex.workSets = [];
    const sampleWs = ex.workSets[ex.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
    while (ex.workSets.length < want) ex.workSets.push({ ...sampleWs });
    if (ex.workSets.length > want) ex.workSets = ex.workSets.slice(0, want);
  }
}

/**
 * Баланс спины width/thickness (план D): широчайшие (vertical + lat-изоляции)
 * не должны быть ниже 60% объёма толщины (rows), если не указана слабая
 * подгруппа. Добираем сеты width-упражнений до 5 (cap) или добавляем
 * vertical/lat-упражнение в пределах лимитов сессии.
 */
function ensureBackBalance(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  if (tradeoffDonorsForWeek(options, (week as any)?.week ?? 0).has('back')) return;
  // Deload: не добираем/не добавляем (объём восстановительный; добавление
  // новых упражнений в deload даёт 1-сетовые после deload-протокола).
  if (week && ((week as any).phase === 'deload' || (week as any).deload)) return;
  const back = session.exercises.filter((e: any) => e.muscle === 'back' && !(e as any).warmupActivator);
  if (!back.length) return;
  const isWidth = (p: string) => p === 'vertical_pull' || p === 'lat_isolation';
  const isThickness = (p: string) => p === 'heavy_row' || p === 'supported_row' || p === 'unilateral_row';
  let width = 0,
    thickness = 0;
  for (const e of back) {
    const p = annotateBackExercise(e).movementPattern || '';
    if (isWidth(p)) width += e.sets;
    else if (isThickness(p)) thickness += e.sets;
  }
  if (thickness <= 0 || width >= thickness * 0.6) return;
  const target = Math.ceil(thickness * 0.6);
  const usedNames = new Set(back.map((e: any) => e.name));
  const maxEx = options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3 ? 14 : 10;
  const workingCount = session.exercises.filter((e: any) => !(e as any).warmupActivator).length;
  // Vertical в сессии уже есть (любой профиль) → добираем lat_isolation (пуловер),
  // чтобы не создавать дубль vertical-профиля (repairBackFrequency не успевает).
  const hasVertical = back.some((e: any) => (annotateBackExercise(e).movementPattern || '') === 'vertical_pull');
  const wantedWidth = (p: string) => isWidth(p) && (hasVertical ? p === 'lat_isolation' : true);
  // 1. Добираем сеты существующих width-упражнений до 5.
  for (const e of back) {
    if (width >= target || e.sets >= 5) continue;
    const p = annotateBackExercise(e).movementPattern || '';
    if (!wantedWidth(p)) continue;
    while (e.sets < 5 && width < target) {
      const sample = e.workSets?.[e.workSets.length - 1] || { reps: 12, rir: 2, weight: 0 };
      e.workSets.push({ ...sample });
      e.sets += 1;
      width += 1;
    }
  }
  // 2. Если всё ещё мало — добавляем lat_isolation/vertical (в пределах лимитов).
  const eqNormBack = normalizeEquipmentIds(options.equipment || []);
  const exclMusclesBack = expandExcludedMuscles(options.excludedMuscles || []);
  if (exclMusclesBack.has('back')) return;
  const isBackCandAllowed = (x: any): boolean => {
    if (isBBJunk(x) || isInappropriateBB(x)) return false;
    if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
    if (options.avoidAxialLoad && isAxialLoadExercise(x)) return false;
    if (isMobilityRestricted(x, options.mobilityRestrictions)) return false;
    if (!isPoolAllowed(options.level, x)) return false;
    if (/подтяг|pull.?up|chin.?up/i.test(x.name || '')) {
      const cap = options.bodyweightCapability;
      const canPull =
        cap &&
        ((cap.pullUpsStrict ?? 0) >= 5 ||
          (cap.chinUpsStrict ?? 0) >= 5 ||
          (cap.weightedPullUpLoad ?? 0) > 0 ||
          (cap.assistedPullUpLoad ?? 0) > 0);
      if (!canPull) return false;
    }
    if (eqNormBack.length > 0 && !equipmentAllows(eqNormBack, x.equipment as any)) return false;
    return true;
  };
  if (width < target && workingCount < maxEx) {
    const candidate = EXERCISE_CATALOG.find((x: any) => {
      if (trueMuscleOf(x) !== 'back') return false;
      if (usedNames.has(x.name)) return false;
      const p = annotateBackExercise({ ...(back[0] as any), name: x.name } as any).movementPattern || '';
      if (!wantedWidth(p)) return false;
      return isBackCandAllowed(x);
    });
    if (candidate) {
      const base = back[0];
      const sample = base.workSets?.[0] || { reps: 12, rir: 2, weight: 0 };
      session.exercises.push({
        muscle: 'back',
        name: candidate.name,
        exerciseName: candidate.name,
        role: 'accessory',
        character: 'памп',
        sets: Math.min(5, target - width),
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 75,
        warmupSets: [],
        workSets: Array.from({ length: Math.min(5, target - width) }, () => ({
          ...sample,
          reps: 15,
          rir: 3,
          restSeconds: 75,
        })),
        rationale: 'Баланс спины: добивка широчайших (width) под 60% толщины',
      });
    }
  } else if (width < target && workingCount >= maxEx) {
    // Лимит упражнений исчерпан: заменяем accessory-row (толщина сохраняется
    // в других сессиях недели) на vertical/lat — ширину нельзя терять.
    const slot = back.find(
      (e: any) => e.role === 'accessory' && isThickness(annotateBackExercise(e).movementPattern || ''),
    );
    const candidate = slot
      ? EXERCISE_CATALOG.find((x: any) => {
          if (trueMuscleOf(x) !== 'back') return false;
          if (usedNames.has(x.name)) return false;
          const p = annotateBackExercise({ ...slot, name: x.name } as any).movementPattern || '';
          if (!wantedWidth(p)) return false;
          return isBackCandAllowed(x);
        })
      : undefined;
    if (slot && candidate) {
      const tagged = annotateBackExercise({ ...slot, name: candidate.name } as any);
      slot.name = candidate.name;
      slot.exerciseName = candidate.name;
      slot.movementPattern = tagged.movementPattern;
      slot.backSubgroup = tagged.backSubgroup;
      slot.rationale = `${slot.rationale || ''} Баланс спины: row заменена на ${tagged.movementPattern} (width под 60% толщины).`;
    }
  }
}

/** Гарантирует direct arm-блок после indirect overlap и поздних cap-pass. */
function allocateExperiencedArmSession(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource || options.level !== 'enhanced' || (options.trainingYears ?? 0) < 3) return;
  const tag = session.sessionTag || '';
  const targets: string[] = [];
  if (/Pull|Back|Upper|Arms/.test(tag)) targets.push('biceps');
  if (/Push|Chest|Upper|Arms/.test(tag)) targets.push('triceps');
  if (!targets.length) return;
  // Донорская политика недели и исключённые травмами мышцы.
  const donors = tradeoffDonorsForWeek(options, (week as any)?.week ?? 0);
  const weekExcl = expandExcludedMuscles((week as any)?.excludedMuscles ?? options.excludedMuscles ?? []);
  const eqNorm = normalizeEquipmentIds(options.equipment || []);
  const targetSets = (options.trainingYears ?? 0) >= 6 ? 6 : 5;
  for (const targetMuscle of targets) {
    if (donors.has(targetMuscle) || weekExcl.has(targetMuscle)) continue;
    const existing = session.exercises.filter((e: any) => !(e as any).warmupActivator && e.muscle === targetMuscle);
    let total = existing.reduce((sum: number, e: any) => sum + (e.sets || 0), 0);
    // В Upper/Arms одновременно доступны оба бюджета; в Pull/Push — соответствующий.
    if (total < targetSets && existing.length) {
      const exercise = existing[0];
      while (total < targetSets && exercise.sets < 5) {
        const sample = exercise.workSets?.[exercise.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
        exercise.sets += 1;
        exercise.workSets.push({ ...sample });
        total += 1;
      }
    }
    if (total >= targetSets) continue;
    const candidates = EXERCISE_CATALOG.filter((candidate: any) => {
      if (trueMuscleOf(candidate) !== targetMuscle) return false;
      if (isBBJunk(candidate) || isInappropriateBB(candidate)) return false;
      if (options.excludedExercises?.includes(candidate.id) || options.excludedExercises?.includes(candidate.name))
        return false;
      if (options.avoidAxialLoad && isAxialLoadExercise(candidate)) return false;
      if (isMobilityRestricted(candidate, options.mobilityRestrictions)) return false;
      if (!isPoolAllowed(options.level, candidate)) return false;
      if (eqNorm.length && !equipmentAllows(eqNorm, candidate.equipment as any)) return false;
      return true;
    });
    const candidate = candidates.find((e: any) => !session.exercises.some((x: any) => x.name === e.name));
    if (!candidate) continue;
    const baseWeight = options.workMax?.[targetMuscle] || 40;
    // Минимум 2 рабочих сета на упражнение (валидатор single_work_set).
    const sets = Math.min(5, Math.max(2, targetSets - total));
    session.exercises.push({
      muscle: targetMuscle,
      name: candidate.name,
      exerciseName: candidate.name,
      role: 'accessory',
      character: 'памп',
      sets,
      repsRange: [10, 15],
      rir: 3,
      workSets: Array.from({ length: sets }, () => ({
        reps: 12,
        rir: 3,
        weight: Math.round(baseWeight * 0.35 * 10) / 10,
        restSeconds: 75,
      })),
      restSeconds: 75,
      warmupSets: [],
      rationale: `Опытный уровень: ${targetMuscle} — остаточный прямой объём после учёта косвенной нагрузки (добивка для покрытия MEV)`,
    });
  }
}

/**
 * Ноги 2×/нед (PPL, UL, 8-дневный и др.): день 1 (нечётный) — тяжёлый quads
 * + памповый hamstrings; день 2 (чётный) — тяжёлый hamstrings + памповый quads.
 * Тяжёлый блок: compound 4-5 сетов × 6-10 + второй паттерн (quads → жим ногами
 * предпочтительно, hams → leg curl/RDL) 3-5 сетов; остаток — памп-изоляция.
 * Максимум 5 сетов на одно упражнение (про-объём добивается упражнениями,
 * а не 7-8 подходами в одном движении).
 */
function ensureLegHeavyBlock(
  session: any,
  options: BBFinalizeOptions,
  muscle: string,
  target: number,
  heavyQuads: boolean,
): void {
  let items: any[] = session.exercises.filter((e: any) => e.muscle === muscle && !(e as any).warmupActivator);
  // Тяж-день: все существующие compound-упражнения мышцы становятся тяжёлыми
  // (6-10 reps, RIR ≤2); изоляции не трогаем (они — памп-добивка шага 3).
  // heavyQuads — информативный флаг дня, тяжёлый характер ставится безусловно
  // для вызванной мышцы (функция вызывается только для heavyMuscle).
  for (const e of items) {
    const p = classifyLegExercise(e.name).pattern;
    const isCompound =
      p === 'compound_squat' ||
      p === 'lunge' ||
      p === 'belt_stepup' ||
      p === 'sissy_lengthened' ||
      p === 'rdl_hinge' ||
      /присед|жим.*ног|leg.?press|хак|hack|выпад|lunge|румын|rdl|гудморнинг|мёртв/i.test(e.name);
    if (!isCompound) continue;
    e.character = 'тяж';
    e.rir = Math.min(e.rir ?? 2, 2);
    e.repsRange = [6, 10];
    syncExHeaderToSets(e);
  }
  const used = (c: any) => options.excludedExercises?.includes(c.id) || options.excludedExercises?.includes(c.name);
  const equipmentOk = (c: any) => {
    if (!options.equipment?.length) return true;
    const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
    if (!eq.length) return true;
    if (eq.includes('bodyweight')) return true;
    return eq.some((e: string) => options.equipment!.includes(e));
  };
  // Аудит Sep 2026: вторичка/памп здесь брали из каталога БЕЗ уровневого
  // гейта — новичку ехал нордик (эксцентрик-скилл) вторым паттерном хамов.
  const findCatalog = (pred: (c: any) => boolean) =>
    EXERCISE_CATALOG.find(
      (c: any) =>
        trueMuscleOf(c) === muscle &&
        !used(c) &&
        equipmentOk(c) &&
        !isMobilityRestricted(c, options.mobilityRestrictions) &&
        !(options.avoidAxialLoad && isAxialLoadExercise(c)) &&
        isPoolAllowed(options.level, c) &&
        !isBBJunk(c) &&
        pred(c),
    );

  // 1. Primary compound: присед (quads) / RDL (hamstrings). Тяжёлая нагрузка.
  const compoundKey =
    muscle === 'quads'
      ? /присед|squat|хак|hack|гакк|фронт/i
      : /румын|rdl|гудморнинг|good.?morning|мёртв.*прям|колодец|колодце|well.?squat|гакк.*бицепс|hack.*ham/i;
  let compound = items.find(
    (e: any) =>
      classifyLegExercise(e.name).pattern === 'compound_squat' ||
      (muscle === 'hamstrings' && /румын|rdl|гудморнинг/i.test(e.name)),
  );
  if (!compound && muscle === 'hamstrings')
    compound = items.find((e: any) => /румын|rdl|гудморнинг|мёртв/i.test(e.name));
  if (!compound) {
    const candidate = findCatalog((c: any) => compoundKey.test(c.name || ''));
    if (candidate) {
      const wm = options.workMax?.[muscle] || 80;
      const added: any = {
        muscle,
        name: candidate.name,
        exerciseName: candidate.name,
        role: 'primary',
        character: 'тяж',
        sets: 5,
        repsRange: [6, 10],
        rir: 2,
        restSeconds: 150,
        warmupSets: [],
        workSets: Array.from({ length: 5 }, () => ({
          reps: 8,
          rir: 2,
          weight: Math.round(wm * 0.7 * 10) / 10,
          restSeconds: 150,
        })),
        rationale: `Опытный уровень: тяжёлый ${muscle} compound (день ${heavyQuads ? 'quads' : 'hamstrings'})`,
      };
      session.exercises.push(added);
      items.push(added);
      compound = added;
    }
  } else if (compound && !compound.warmupActivator) {
    // Уже есть compound — доводим до 5 сетов и ставим тяжёлый характер.
    compound.character = 'тяж';
    compound.rir = Math.min(compound.rir ?? 2, 2);
    compound.repsRange = [6, 10];
    while (compound.sets < 5 && compound.workSets.length < 5) {
      const sample = compound.workSets?.[compound.workSets.length - 1] || { reps: 8, rir: 2, weight: 0 };
      compound.workSets.push({ ...sample });
      compound.sets += 1;
    }
  }
  let total = items.reduce((n, e) => n + (e.sets || 0), 0);

  // 2. Второй паттерн: quads → жим ногами (приоритет пользователя); hams → leg curl / RDL.
  const usedPatterns = new Set(items.map((e: any) => classifyLegExercise(e.name).pattern));
  const usedNames = new Set(items.map((e: any) => e.name));
  // Аудит Sep 2026: вторичка/памп добираются по classify-паттернам, а инвариант
  // аудита — по derivePattern («1 изоляция-паттерн/сессия», для advanced+
  // допускается 2). Гвардим выбор по derivePattern, иначе TRX-сгибание ехало
  // вторым «уникальным» паттерном поверх leg curl.
  const lvlRank =
    options.level === 'advanced' || options.level === 'enhanced' ? 2 : options.level === 'intermediate' ? 1 : 0;
  const isoAllowed = lvlRank >= 2 ? 2 : 1;
  const isoPatternCount = (m: string) => {
    try {
      const p = derivePattern({ name: m } as any);
      if (!/^isolation/.test(p)) return 0;
      return items.filter((e: any) => {
        try {
          return derivePattern({ name: e.name } as any) === p;
        } catch {
          return false;
        }
      }).length;
    } catch {
      return 0;
    }
  };
  const isoOk = (c: any) => isoPatternCount(c.name) < isoAllowed;
  const hasLegPress = items.some((e: any) => /жим.*ног|leg.?press|хак|hack/i.test(e.name));
  const hasCurl = items.some((e: any) => classifyLegExercise(e.name).pattern === 'leg_curl');
  let second: any = null;
  if (muscle === 'quads' && !hasLegPress && items.length < 4) {
    second = findCatalog((c: any) => /жим.*ног|leg.?press/i.test(c.name || '') && !usedNames.has(c.name) && isoOk(c));
    if (!second) second = findCatalog((c: any) => /хак|hack/i.test(c.name || '') && !usedNames.has(c.name) && isoOk(c));
  } else if (muscle === 'hamstrings' && !hasCurl && items.length < 4) {
    second = findCatalog((c: any) => /сгибан.*ног|leg.?curl/i.test(c.name || '') && !usedNames.has(c.name) && isoOk(c));
  } else if (items.length < 4) {
    second = findCatalog(
      (c: any) => !usedNames.has(c.name) && !usedPatterns.has(classifyLegExercise(c.name).pattern) && isoOk(c),
    );
  }
  if (second) {
    const base = compound || items[0];
    const added: any = structuredClone(base);
    added.name = second.name;
    added.exerciseName = second.name;
    added.role = 'accessory';
    added.character = 'тяж';
    added.sets = Math.min(5, Math.max(3, target - total));
    added.repsRange = [8, 12];
    added.rir = 2;
    added.restSeconds = 120;
    const sample = base?.workSets?.[0] || { reps: 10, rir: 2, weight: 0 };
    added.workSets = Array.from({ length: added.sets }, () => ({ ...sample, reps: 10, rir: 2, restSeconds: 120 }));
    added.rationale = `Опытный уровень: второй паттерн ${muscle} (${second.name})`;
    session.exercises.push(added);
    items.push(added);
    usedNames.add(second.name);
    total += added.sets;
  }

  // 3. Остаток до target — памп-изоляция мышцы (max 5 сетов на упражнение).
  if (total < target) {
    const pumpKey = muscle === 'quads' ? /разгибан.*ног|leg.?extension/i : /сгибан.*ног|leg.?curl/i;
    const pump =
      findCatalog((c: any) => pumpKey.test(c.name || '') && !usedNames.has(c.name) && isoOk(c)) ||
      findCatalog(
        (c: any) => !usedNames.has(c.name) && !usedPatterns.has(classifyLegExercise(c.name).pattern) && isoOk(c),
      );
    if (pump) {
      const base = items[0];
      const added: any = structuredClone(base);
      added.name = pump.name;
      added.exerciseName = pump.name;
      added.role = 'accessory';
      added.character = 'памп';
      added.sets = Math.min(5, Math.min(4, target - total));
      added.repsRange = [12, 18];
      added.rir = 3;
      added.restSeconds = 60;
      const sample = base?.workSets?.[0] || { reps: 15, rir: 3, weight: 0 };
      added.workSets = Array.from({ length: added.sets }, () => ({ ...sample, reps: 15, rir: 3, restSeconds: 60 }));
      added.rationale = `Опытный уровень: памп-добивка ${muscle} (растянутая позиция)`;
      session.exercises.push(added);
      items.push(added);
      total += added.sets;
    }
  }
  // 4. Только для 6+ лет: ещё одно упражнение, если target большой (16 сетов).
  if (total < target && (options.trainingYears ?? 0) >= 6 && items.length < 5) {
    const extra = findCatalog((c: any) => !usedNames.has(c.name));
    if (extra) {
      const base = items[0];
      const added: any = structuredClone(base);
      added.name = extra.name;
      added.exerciseName = extra.name;
      added.role = 'accessory';
      added.character = 'памп';
      added.sets = Math.min(5, Math.min(3, target - total));
      added.repsRange = [10, 15];
      added.rir = 2;
      added.restSeconds = 90;
      const sample = base?.workSets?.[0] || { reps: 12, rir: 2, weight: 0 };
      added.workSets = Array.from({ length: added.sets }, () => ({ ...sample, reps: 12, rir: 2, restSeconds: 90 }));
      added.rationale = 'Опытный уровень 6+: дополнительное leg-упражнение (5-сетовый потолок)';
      session.exercises.push(added);
      total += added.sets;
    }
  }
}

/** Памп-блок пассивной мышцы ног (hamstrings в quads-день и наоборот): 4×12-15.
 *  Существующие compound-упражнения памп-мышцы перерабатываются в лёгкий памп
 *  (≤3 сета, 12-20 reps, RIR 3) — в памп-день не должно быть тяжёлой работы. */
function ensureLegPumpBlock(
  session: any,
  options: BBFinalizeOptions,
  muscle: string,
  target: number,
  totalCap = false,
): void {
  const existing = session.exercises.filter((e: any) => e.muscle === muscle && !(e as any).warmupActivator);
  for (const e of existing) {
    // Памп-мышца: любое упражнение становится лёгким (12-20 reps, RIR 3, ≤4 сета).
    e.character = 'памп';
    e.rir = 3;
    e.repsRange = [12, 20];
    if (e.sets > 4) {
      e.sets = 4;
      e.workSets = e.workSets.slice(0, 4);
    }
    if (e.workSets?.length && e.workSets.length > 4) e.workSets = e.workSets.slice(0, 4);
  }
  {
    const isScheme = (e: any) => /GVT|FST-?7|8\s*[x×]\s*8|Gironda/i.test(String(e.comment || ''));
    const nonScheme = () => existing.filter((e: any) => !isScheme(e));
    let total = existing.reduce((a: number, e: any) => a + (e.sets || 0), 0);
    const trim = (e: any) => {
      e.sets -= 1;
      if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
    };
    if (totalCap) {
      const bySets = [...nonScheme()].sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
      for (const e of bySets) {
        while (total > target && (e.sets || 0) > 2) {
          trim(e);
          total -= 1;
        }
      }
      let guard = 0;
      while (total > target && nonScheme().length > 1 && guard++ < 8) {
        const victim = [...nonScheme()].sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
        total -= victim.sets || 0;
        session.exercises = session.exercises.filter((x: any) => x !== victim);
        existing.splice(existing.indexOf(victim), 1);
      }
    }
  }
  const wantPat = muscle === 'quads' ? 'leg_extension' : 'leg_curl';
  const wantRe = muscle === 'quads' ? /разгибан.*ног|leg.?extension/i : /сгибан.*ног|leg.?curl/i;
  if (existing.some((e: any) => classifyLegExercise(e.name).pattern === wantPat || wantRe.test(e.name))) return;
  const key = muscle === 'quads' ? /разгибан.*ног|leg.?extension/i : /сгибан.*ног|leg.?curl/i;
  const candidate =
    EXERCISE_CATALOG.find(
      (c: any) => trueMuscleOf(c) === muscle && key.test(c.name || '') && bbLateCandidateOk(c, options, true),
    ) ||
    EXERCISE_CATALOG.find(
      (c: any) => trueMuscleOf(c) === muscle && key.test(c.name || '') && bbLateCandidateOk(c, options, false),
    );
  if (!candidate) return;
  const baseWeight = options.workMax?.[muscle] || 50;
  const sets = Math.min(4, target);
  session.exercises.push({
    muscle,
    name: candidate.name,
    exerciseName: candidate.name,
    role: 'accessory',
    character: 'памп',
    sets,
    repsRange: [12, 18],
    rir: 3,
    restSeconds: 60,
    warmupSets: [],
    workSets: Array.from({ length: sets }, () => ({
      reps: 15,
      rir: 3,
      weight: Math.round(baseWeight * 0.3 * 10) / 10,
      restSeconds: 60,
    })),
    rationale: `Опытный уровень: памповый ${muscle} (день ${muscle === 'quads' ? 'hamstrings' : 'quads'})`,
  });
}

/** Glutes: тяжёлый hip thrust в quads-день, памп-отведение в hamstrings-день. */
function ensureGlutesBlock(session: any, options: BBFinalizeOptions, target: number, heavyQuads: boolean): void {
  const existing = session.exercises.filter((e: any) => e.muscle === 'glutes' && !(e as any).warmupActivator);
  if (existing.some((e: any) => /мост|hip.?thrust|glute.?bridge/i.test(e.name))) {
    // Доводим существующий hip thrust до 5 сетов (тяж).
    const thrust = existing.find((e: any) => /мост|hip.?thrust|glute.?bridge/i.test(e.name));
    if (thrust && heavyQuads) {
      thrust.character = 'тяж';
      while (thrust.sets < 5 && thrust.workSets.length < 5) {
        const sample = thrust.workSets?.[thrust.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
        thrust.workSets.push({ ...sample });
        thrust.sets += 1;
      }
    }
    return;
  }
  const pattern = heavyQuads
    ? /мост|hip.?thrust|glute.?bridge/i
    : /отведен.*бедр|abduction|kick.?back|ягодичн.*отвед|мах.*ног/i;
  const candidate =
    EXERCISE_CATALOG.find(
      (c: any) => trueMuscleOf(c) === 'glutes' && pattern.test(c.name || '') && bbLateCandidateOk(c, options, true),
    ) ||
    EXERCISE_CATALOG.find(
      (c: any) => trueMuscleOf(c) === 'glutes' && pattern.test(c.name || '') && bbLateCandidateOk(c, options, false),
    );
  if (!candidate) return;
  const baseWeight = options.workMax?.glutes || 60;
  const sets = heavyQuads ? Math.min(5, target) : Math.min(4, target);
  session.exercises.push({
    muscle: 'glutes',
    name: candidate.name,
    exerciseName: candidate.name,
    role: 'accessory',
    character: heavyQuads ? 'тяж' : 'памп',
    sets,
    repsRange: heavyQuads ? [8, 12] : [12, 18],
    rir: heavyQuads ? 2 : 3,
    restSeconds: heavyQuads ? 120 : 60,
    warmupSets: [],
    workSets: Array.from({ length: sets }, () => ({
      reps: heavyQuads ? 10 : 15,
      rir: heavyQuads ? 2 : 3,
      weight: Math.round(baseWeight * (heavyQuads ? 0.5 : 0.25) * 10) / 10,
      restSeconds: heavyQuads ? 120 : 60,
    })),
    rationale: `Опытный уровень: glutes ${heavyQuads ? 'тяж (hip thrust)' : 'памп (отведение)'}`,
  });
}

function ensureQuadsCoverageForGluteTags(plan: any, options: BBFinalizeOptions): void {
  const hasGluteTags = plan.weeks.some((w: any) =>
    (w.sessions || []).some((s: any) => /Glutes/i.test(s.sessionTag || '')),
  );
  if (!hasGluteTags) return;
  const excludedMuscles = expandExcludedMuscles(options.excludedMuscles || []);
  const gradedMuscles = new Set(options.gradedMuscles || []);
  if (excludedMuscles.has('quads') || gradedMuscles.has('quads')) return;
  const lm = lmForFinalize(options, 'quads');
  if (!lm) return;
  // Порог = валидаторный deficit-порог (0.7×MEV), минимум 3 сета.
  const floor = Math.max(3, Math.round(lm.mev * 0.7));
  const pickQuads = (patterns: RegExp[], usedNames: Set<string>) => {
    for (const pattern of patterns) {
      const c = (EXERCISE_CATALOG as any[]).find(
        (x: any) =>
          trueMuscleOf(x) === 'quads' &&
          pattern.test(x.name || '') &&
          !usedNames.has(x.name) &&
          bbLateCandidateOk(x, options, true),
      );
      if (c) return c;
    }
    for (const pattern of patterns) {
      const c = (EXERCISE_CATALOG as any[]).find(
        (x: any) =>
          trueMuscleOf(x) === 'quads' &&
          pattern.test(x.name || '') &&
          !usedNames.has(x.name) &&
          bbLateCandidateOk(x, options, false),
      );
      if (c) return c;
    }
    return undefined;
  };
  // (локальные isPrepControlled/isGenericTaperWeek из finalizeBBPlan здесь не видны —
  // дублируем гард: вызов уже пропущен при planHasPrep; generic taper = 2 последние недели)
  for (const week of plan.weeks) {
    const w: any = week;
    const wkExcl = expandExcludedMuscles([
      ...(options.excludedMuscles || []),
      ...(Array.isArray(w.excludedMuscles) ? w.excludedMuscles : []),
    ]);
    if (wkExcl.has('quads')) continue;
    const total = plan.weeks.length;
    if (
      w.contestPhase === 'taper' ||
      w.contestPhase === 'peak_week' ||
      (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) ||
      w.peakWeek === true
    )
      continue;
    if (w.phase === 'deload' || w.deload) continue;
    if (w.taperApplied === true || w.taper === true) continue; // ауто-taper: объём намеренно снижен
    if (total >= 4 && w.week >= total - 2) continue; // generic taper
    if (tradeoffDonorsForWeek(options, w?.week ?? 0).has('quads')) continue;
    const existing = new Set<string>();
    let quadsSets = 0;
    for (const s of week.sessions || [])
      for (const e of s.exercises || []) {
        if ((e as any).warmupActivator) continue;
        if (e.muscle !== 'quads') continue;
        existing.add(e.exerciseName || e.name);
        quadsSets += e.sets || 0;
      }
    if (quadsSets >= floor) continue;
    const deficit = floor - quadsSets;
    const heavySess =
      week.sessions.find((s: any) => /GlutesHams/i.test(s.sessionTag || '')) ||
      week.sessions.find((s: any) => /Glutes/i.test(s.sessionTag || ''));
    const pumpSess =
      week.sessions.find(
        (s: any) => /Glutes/i.test(s.sessionTag || '') && String((s as any).character) === 'памп' && s !== heavySess,
      ) || week.sessions.find((s: any) => /Glutes/i.test(s.sessionTag || '') && s !== heavySess);
    const wm = options.workMax?.quads || 90;
    // Волна 5.4 (Plotkin 2023 MRI, Barbalho 2020, Kassiano 2024): у ТРЕНИРОВАННЫХ
    // женщин присед ≥ hip thrust по ягодицам (присед ≈ траст), у нетренированных
    // носитель — leg press. Поэтому приоритет приседа только для advanced/enhanced;
    // новички/любители получают машинный носитель (Kassiano: leg press + SLDL + thrust).
    const trained = options.level === 'advanced' || options.level === 'enhanced';
    // Аудит Sep 2026: машина (leg press/гакк/разгибания) может отсутствовать
    // в инвентаре — фоллбек-цепочка до dumbbell/bodyweight (болгарские/выпады/присед).
    const heavyCand = trained
      ? pickQuads([/присед|squat|болгар|bulgarian|жим.*ног|leg.?press|гакк|hack/i, /выпад|lunge/i], existing)
      : pickQuads([/жим.*ног|leg.?press|гакк|hack/i, /болгар|bulgarian|присед|squat|выпад|lunge/i], existing);
    const pumpCand = pickQuads([/разгиб/i, /выпад|lunge|болгар|bulgarian/i], existing);
    if (heavySess && heavyCand && deficit > 0) {
      const sets = Math.min(3, deficit);
      const heavyScience = trained
        ? 'Тренированные: присед ≥ hip thrust по ягодицам (Plotkin 2023 MRI; Barbalho 2020 — присед ≈ траст)'
        : 'Нетренированные: машинный носитель leg press/гакк (Kassiano 2024: leg press + SLDL + thrust)';
      heavySess.exercises.push({
        muscle: 'quads',
        name: heavyCand.name,
        exerciseName: heavyCand.name,
        role: 'accessory',
        character: 'памп',
        sets,
        repsRange: [12, 15],
        rir: 2,
        warmupSets: [],
        // coverageFill: намеренная добивка ног в глут-сплите — валидатор не
        // должен считать это «утечкой мышцы» (session_muscle_leak).
        coverageFill: true,
        workSets: Array.from({ length: sets }, () => ({
          reps: 12,
          rir: 2,
          weight: Math.round(wm * 0.5 * 10) / 10,
          restSeconds: 90,
        })),
        comment: `🦵 Quads-гарантия: ${heavyCand.name} ${sets}×12 RIR 2 — глут-сплит не имеет quads-слота (TAG_MUSCLES.Glutes), недельный прямой объём < 0.7×MEV (${quadsSets}/${floor}). ${heavyScience}.`,
        rationale: 'Quads coverage для glute-сплитов: поддерживающий объём ≥ 0.7×MEV',
      });
      quadsSets += sets;
      existing.add(heavyCand.name);
    }
    const deficit2 = floor - quadsSets;
    if (pumpSess && pumpCand && deficit2 > 0) {
      const sets = Math.min(3, deficit2);
      pumpSess.exercises.push({
        muscle: 'quads',
        name: pumpCand.name,
        exerciseName: pumpCand.name,
        role: 'accessory',
        character: 'памп',
        sets,
        repsRange: [15, 20],
        rir: 3,
        warmupSets: [],
        coverageFill: true,
        workSets: Array.from({ length: sets }, () => ({
          reps: 18,
          rir: 3,
          weight: Math.round(wm * 0.3 * 10) / 10,
          restSeconds: 60,
        })),
        comment: `🦵 Quads-памп: ${pumpCand.name} ${sets}×18 RIR 3 — вторая quads-сессия недели (частота 2×, Schoenfeld 2019, PMID 30558493).`,
        rationale: 'Quads frequency 2×/нед для glute-сплитов',
      });
    }
  }
}

/**
 * Аудит-2 (Волна 0): сплиты БЕЗ дня ног (push_pull_2 — 4 сессии Push/Pull)
 * давали нижней части тела НОЛЬ прямого объёма. Покрывающий проход добавляет
 * компактный низ в две сессии недели (квадры+бицепс бедра), уважая оборудование,
 * мобильность, осевые ограничения, лимиты сессии и skip-недели (deload/prep/
 * taper). Объём — поддерживающий, не MAV: цель — не нулевой низ, а не второй
 * leg-day (сплит сознательно верх-фокусный).
 */
function ensureLegsCoverageForUpperOnlySplits(plan: any, options: BBFinalizeOptions): void {
  const pattern: any = (plan as any).pattern;
  const schedule: any[] = Array.isArray(pattern?.schedule) ? pattern.schedule : [];
  if (schedule.length === 0) return;
  // Скоуп — только встроенные сплиты (generic-путь): конвертированные
  // программы/циклы (Smolov Jr и пр.) могут быть сознательно bench-only —
  // им ноги не навязываем (cycle-to-plan-legs-leak).
  const builtIn = SPLIT_PATTERNS.find((p: any) => p.id === pattern?.id);
  if (!builtIn) return;
  const builtInTags = new Set(
    (builtIn.schedule || []).filter((d: any) => d?.kind === 'тренировка').map((d: any) => String(d?.sessionTag || '')),
  );
  const planTags = new Set(
    schedule.filter((d: any) => d?.kind === 'тренировка').map((d: any) => String(d?.sessionTag || '')),
  );
  if (planTags.size === 0 || [...planTags].some((t) => !builtInTags.has(t))) return;
  const hasLegSession = schedule.some(
    (d: any) => d?.kind === 'тренировка' && /Legs|Lower|FullBody|Glutes|Torso/i.test(String(d?.sessionTag || '')),
  );
  if (hasLegSession) return;
  const excludedMuscles = expandExcludedMuscles(options.excludedMuscles || []);
  if (excludedMuscles.has('quads') && excludedMuscles.has('hamstrings') && excludedMuscles.has('glutes')) return;
  const gradedMuscles = new Set(options.gradedMuscles || []);
  const pick = (muscle: string, patterns: RegExp[], used: Set<string>) => {
    for (const pattern of patterns) {
      const c = (EXERCISE_CATALOG as any[]).find(
        (x: any) =>
          trueMuscleOf(x) === muscle &&
          pattern.test(x.name || '') &&
          !used.has(x.name) &&
          bbLateCandidateOk(x, options, true),
      );
      if (c) return c;
    }
    for (const pattern of patterns) {
      const c = (EXERCISE_CATALOG as any[]).find(
        (x: any) =>
          trueMuscleOf(x) === muscle &&
          pattern.test(x.name || '') &&
          !used.has(x.name) &&
          bbLateCandidateOk(x, options, false),
      );
      if (c) return c;
    }
    return undefined;
  };
  let maxEx = 14,
    maxSets = 24;
  try {
    const lim = finalizeSessionLimits(options, plan);
    maxEx = lim.maxExercises;
    maxSets = lim.maxWorkingSets;
  } catch {
    /* фолбэк-лимиты */
  }
  const totalWeeks = plan.weeks.length;
  const mk = (c: any, muscle: string, sets: number, reps: [number, number], wm: number, note: string) => ({
    muscle,
    name: c.name,
    exerciseName: c.name,
    role: 'primary',
    character: 'тяж',
    sets,
    repsRange: reps,
    rir: 2,
    restSeconds: 120,
    warmupSets: [],
    // coverageFill: ноги добавлены намеренно в сплит без дня ног — не «утечка».
    coverageFill: true,
    workSets: Array.from({ length: sets }, () => ({
      reps: reps[1],
      rir: 2,
      weight: Math.round(wm * 0.5 * 10) / 10,
      restSeconds: 120,
    })),
    comment: `🦵 Ноги-покрытие: ${note} (сплит без дня ног — низ не может быть нулевым).`,
    rationale: 'Legs coverage для сплитов без ног: поддерживающий объём нижней части тела',
  });
  for (const week of plan.weeks) {
    const w: any = week;
    if (w.phase === 'deload' || w.deload) continue;
    if (w.contestPhase === 'taper' || w.contestPhase === 'peak_week' || w.peakWeek === true) continue;
    if (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) continue;
    if (w.taperApplied === true || w.taper === true) continue;
    if (totalWeeks >= 4 && w.week >= totalWeeks - 2) continue;
    let legsSets = 0;
    let glutesSets = 0;
    let calvesSets = 0;
    for (const s of week.sessions)
      for (const e of s.exercises) {
        if ((e as any).warmupActivator) continue;
        if (['quads', 'hamstrings', 'glutes'].includes(e.muscle)) legsSets += e.sets || 0;
        if (e.muscle === 'glutes') glutesSets += e.sets || 0;
        if (e.muscle === 'calves') calvesSets += e.sets || 0;
      }
    // Гард идемпотентности — ЦЕЛЕВОЙ, а не «существования».
    // Было `if (legsSets > 0) continue;`: любой финишёр, дающий 3 сета квадров,
    // глушил весь проход — сплит без дня ног (push_pull_2) уезжал с 3 сетами
    // ног в НЕДЕЛЮ при капе сессии 30 и цели квадров 20+. Замер: push_pull_2
    // quads freq=1 weekly=3. Проход добавляет 3 квадров + 3 хамса = 6, поэтому
    // порог равен этой цели: повторный прогон видит 6 и пропускает (идемпотентен),
    // а недобор 1..5 — добирается.
    const LEGS_COVERAGE_TARGET = 6;
    const GLUTE_COVERAGE_TARGET = 4;
    const CALF_COVERAGE_TARGET = 4;
    // Гард идемпотентности — по всем трём группам: раньше 6 сетов квадров+хамсов
    // глушили проход, и glutes/calves оставались нулевыми (push_pull_2: 0/0).
    if (legsSets >= LEGS_COVERAGE_TARGET && glutesSets >= GLUTE_COVERAGE_TARGET && calvesSets >= CALF_COVERAGE_TARGET)
      continue;
    const sessions = (week.sessions || []).filter((s: any) => !(s as any).deload);
    if (sessions.length === 0) continue;
    const sessSets = (s: any) =>
      s.exercises.filter((e: any) => !(e as any).warmupActivator).reduce((a: number, e: any) => a + (e.sets || 0), 0);
    const sessCount = (s: any) => s.exercises.filter((e: any) => !(e as any).warmupActivator).length;
    // Место в сессии: если сессия уже на капе сетов — ужимаем крупнейший
    // accessory на нужное число (низ обязателен; аксессуары дублируют паттерны).
    // Если кап упражнений — освобождаем слот, удаляя необязательный abs/forearms
    // (или самое дешёвое не-ножное упражнение), иначе ноги не добавить.
    const ensureRoom = (s: any, needSets: number): boolean => {
      if (sessCount(s) >= maxEx) {
        const victim =
          s.exercises.find(
            (e: any) =>
              !(e as any).warmupActivator && (e as any).optional && /abs|forearms/.test(String(e.muscle || '')),
          ) ||
          s.exercises
            .slice()
            .filter(
              (e: any) =>
                !(e as any).warmupActivator && !['quads', 'hamstrings', 'glutes', 'calves'].includes(e.muscle),
            )
            .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
        if (!victim) return false;
        s.exercises = s.exercises.filter((x: any) => x !== victim);
      }
      let over = sessSets(s) + needSets - maxSets;
      if (over > 0) {
        const donors = s.exercises
          .filter(
            (e: any) =>
              !(e as any).warmupActivator &&
              (e as any).role === 'accessory' &&
              (e.sets || 0) > 2 &&
              !['quads', 'hamstrings', 'glutes', 'calves'].includes(e.muscle),
          )
          .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
        for (const d of donors) {
          if (over <= 0) break;
          const cut = Math.min((d.sets || 0) - 2, over);
          d.sets -= cut;
          if (Array.isArray(d.workSets) && d.workSets.length > d.sets) d.workSets = d.workSets.slice(0, d.sets);
          over -= cut;
        }
      }
      return sessSets(s) + needSets <= maxSets && sessCount(s) < maxEx;
    };
    const roomFor = (s: any, sets: number) => ensureRoom(s, sets);
    // Здесь нужен «сырой» запас без резки чужих сетов: в push_pull_2 первые
    // Push/Pull уже на капе, а вторая пара сессий имеет место. Раньше покрытие
    // смотрело только s1/s2 и glutes/calves оставались нулевыми (или резали
    // аксессуары в переполненной сессии), хотя в неделе есть свободный день.
    const roomy = (sets: number, ...preferred: any[]): any | null => {
      const ordered = [...preferred, ...sessions].filter(
        (s: any, i: number, arr: any[]) => !!s && arr.indexOf(s) === i,
      );
      return ordered.find((s: any) => sessSets(s) + sets <= maxSets && sessCount(s) < maxEx) || null;
    };
    const used = new Set<string>();
    const wkExcl = expandExcludedMuscles([
      ...(options.excludedMuscles || []),
      ...(Array.isArray(w.excludedMuscles) ? w.excludedMuscles : []),
    ]);
    const quadsCand =
      wkExcl.has('quads') || gradedMuscles.has('quads')
        ? undefined
        : pick('quads', [/жим.*ног|leg.?press/i, /гакк|hack/i, /присед|squat|гоблет|goblet/i, /выпад|lunge/i], used);
    const hamsCand =
      wkExcl.has('hamstrings') || gradedMuscles.has('hamstrings')
        ? undefined
        : pick('hamstrings', [/румын|rdl|мёртв|мертв/i, /сгибан.*ног|leg.?curl/i, /гакк.*бицепс|hack.?ham/i], used);
    const gluteCand =
      wkExcl.has('glutes') || gradedMuscles.has('glutes')
        ? undefined
        : pick(
            'glutes',
            [
              /мост|hip.?thrust|glute.?bridge/i,
              /болгар|bulgarian|выпад|lunge|зашаг|step.?up|присед|squat|жим.*ног|leg.?press/i,
              /отведен|abduct|kickback|кикбэк/i,
            ],
            used,
          );
    const calfCand =
      wkExcl.has('calves') || gradedMuscles.has('calves') ? undefined : pick('calves', [/икр|calf|носок|носоч/i], used);
    const s1 = sessions[0];
    const s2 = sessions[1] || sessions[0];
    if (legsSets < LEGS_COVERAGE_TARGET && quadsCand) {
      const sets = Math.min(4, Math.max(3, Math.round(6 / 2)));
      if (roomFor(s1, sets)) {
        s1.exercises.push(mk(quadsCand, 'quads', sets, [8, 12], options.workMax?.quads || 100, 'жим ногами/присед'));
        used.add(quadsCand.name);
        legsSets += sets;
      }
    }
    if (legsSets < LEGS_COVERAGE_TARGET && hamsCand) {
      const sets = 3;
      if (roomFor(s2, sets)) {
        s2.exercises.push(
          mk(hamsCand, 'hamstrings', sets, [8, 12], options.workMax?.hamstrings || 80, 'румынская тяга/сгибания'),
        );
        used.add(hamsCand.name);
        legsSets += sets;
      }
    }
    // Glutes: в сплите без ног glutes остаются нулевыми (push_pull_2: quads 3,
    // hams 3, glutes 0). Добавляем hip-thrust-якорь поддерживающим объёмом.
    if (glutesSets < GLUTE_COVERAGE_TARGET && gluteCand) {
      const sets = Math.min(4, GLUTE_COVERAGE_TARGET - glutesSets);
      let host = roomy(sets, s2);
      if (!host && roomFor(s2, sets)) host = s2;
      if (host) {
        const ex = mk(gluteCand, 'glutes', sets, [8, 12], options.workMax?.glutes || 100, 'hip thrust/ягодичный мост');
        ex.character = 'тяж';
        host.exercises.push(ex);
        used.add(gluteCand.name);
        glutesSets += sets;
      }
    }
    // Calves: в Torso/Limbs и Glute Focus икры были нулевыми (0/нед) —
    // добавляем в любую сессию недели (икры легитимны в любой день).
    if (calvesSets < CALF_COVERAGE_TARGET && calfCand) {
      const sets = Math.min(4, CALF_COVERAGE_TARGET - calvesSets);
      let host = roomy(sets, s1);
      if (!host && roomFor(s1, sets)) host = s1;
      if (host) {
        host.exercises.push(mk(calfCand, 'calves', sets, [12, 15], options.workMax?.calves || 80, 'подъёмы на носки'));
        used.add(calfCand.name);
        calvesSets += sets;
      }
    }
    if (legsSets === 0 && !quadsCand && !hamsCand && !gluteCand && !calfCand) {
      // Оборудование/травмы не дают ни одного ножного упражнения — честно
      // сообщаем в rationale (пустой низ остаётся осознанным исключением).
      plan.rationale.push(
        '⚠ Ноги-покрытие: сплит без дня ног и без доступного ножного упражнения (оборудование/травмы) — низ остался вне недели.',
      );
      continue;
    }
  }
}

/** Аудит 2026-11 (качество сплитов): в днях с двумя «ведущими» мышцами
 * (Upper/Torso/ChestBack/FullBody) грудь систематически занимала слоты спины.
 * Замер по 8-недельному блоку (пиковая неделя, прямые сеты): upper_lower_4 —
 * грудь 23 / спина 14, phul_4 — 25/13, glute_focus_4 — 16/4, female_glute_3 —
 * 9/2, female_glute_6 — 16/9. Спина — самая крупная мышца верха, перекос 2-4×
 * означает недобор тяг относительно жимов.
 *
 * Проход ОБЪЁМ-НЕЙТРАЛЕН и точечен: изолирующее chest-упражнение (разводка/
 * сведение/пек-дек/кроссовер) заменяется тягой с тем же числом сетов, затем
 * (если сессия не на капе) добираются сеты в существующую тягу. База (жимы)
 * не трогается, число упражнений и общий бюджет сессии не растут.
 * Идемпотентен: после прохода спина ≥ 0.7×груди, повторный прогон пропускает.
 */
function ensureChestBackBalance(plan: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const upperDualTag = (tag: string) => /Upper|Torso|ChestBack|FullBody/i.test(tag) && !/Glutes/i.test(tag);
  const chestIso = /разводк|сведен|fly|пек.?дек|пекдек|кроссовер|crossover|бабочк/i;
  const excludedMuscles = new Set(options.excludedMuscles || []);
  const gradedMuscles = new Set(options.gradedMuscles || []);
  if (excludedMuscles.has('back') || gradedMuscles.has('back')) return;
  const excludedExercises = new Set(options.excludedExercises || []);
  const equipmentOk = (c: any) => {
    if (!options.equipment?.length) return true;
    const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
    if (!eq.length || eq.includes('bodyweight')) return true;
    return eq.some((x: string) => (options.equipment || []).includes(x));
  };
  let maxSets = 24;
  try {
    const lim = finalizeSessionLimits(options, plan);
    maxSets = lim.maxWorkingSets;
  } catch {
    /* фолбэк-лимит */
  }
  const backExCap = perExerciseCap(options.level, 'back', options.trainingYears, options.onCourse);
  const patternOf = (name: string) => annotateBackExercise({ name, muscle: 'back' } as any).movementPattern || 'other';
  const mkReplacement = (catalogEntry: any, source: any, sets: number, note: string) => {
    const wm = options.workMax?.back || 80;
    const character = String(source?.character || 'памп');
    return {
      muscle: 'back',
      name: catalogEntry.name,
      exerciseName: catalogEntry.name,
      role: 'accessory',
      character,
      sets,
      repsRange: [8, 12],
      rir: 2,
      restSeconds: 90,
      warmupSets: [],
      workSets: Array.from({ length: sets }, () => ({
        reps: 10,
        rir: 2,
        weight: Math.round(wm * 0.55 * 10) / 10,
        restSeconds: 90,
      })),
      movementPattern: patternOf(catalogEntry.name),
      comment: `↔ Баланс спина/грудь: ${catalogEntry.name} ${sets}×8-12 — ${note}. Спина не должна отставать от груди в Upper-дне.`,
      rationale: 'Баланс жимы/тяги: прямая работа спины вместо изолирующей груди (объём-нейтрально)',
    };
  };
  for (const week of plan.weeks) {
    const w: any = week;
    if (w.phase === 'deload' || w.deload) continue;
    if (w.taperApplied === true || w.taper === true) continue;
    if (w.contestPhase === 'taper' || w.contestPhase === 'peak_week' || w.peakWeek === true) continue;
    if (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) continue;
    if (tradeoffDonorsForWeek(options, w.week ?? 0).has('back')) continue;
    for (const session of w.sessions || []) {
      const tag = String((session as any).sessionTag || '');
      if (!upperDualTag(tag)) continue;
      const working = () => (session.exercises as any[]).filter((e: any) => !e.warmupActivator && !e.optional);
      const chest = working().filter((e: any) => e.muscle === 'chest');
      const back = working().filter((e: any) => e.muscle === 'back');
      // Спины нет вовсе — это не наш проход (чистый Push/Chest день или
      // fullbody без тяг: туда добавлять движения решает билдер).
      if (!chest.length || !back.length) continue;
      let chestSets = chest.reduce((a: number, e: any) => a + (e.sets || 0), 0);
      let backSets = back.reduce((a: number, e: any) => a + (e.sets || 0), 0);
      let need = Math.ceil(chestSets * 0.7) - backSets;
      if (need < 2) continue;
      // (1) Обмен: изолирующая грудь → тяга с тем же числом сетов. Если
      // изоляции нет (FullBody из жимов), отдаём младший по сетам пуш-слот —
      // но только когда грудь всё же остаётся представленной (≥3 сетов).
      const isos = chest.filter((e: any) => chestIso.test(String(e.name || '')) && (e.sets || 0) >= 2);
      const swappable = isos.length
        ? isos
        : chest
            .filter((e: any) => chestSets - (e.sets || 0) >= 3)
            .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))
            .slice(0, 1);
      let swapped = 0;
      for (const victim of swappable) {
        if (need < 2 || swapped >= 2) break;
        if (chestSets - (victim.sets || 0) < 3) break;
        const usedNames = new Set(working().map((e: any) => e.name));
        const usedPatterns = new Set(back.map((e: any) => patternOf(e.name)));
        const wantWidth = !usedPatterns.has('vertical_pull') && !usedPatterns.has('lat_isolation');
        const wanted = wantWidth
          ? ['vertical_pull', 'lat_isolation']
          : ['heavy_row', 'supported_row', 'unilateral_row'];
        const cand =
          (EXERCISE_CATALOG as any[]).find(
            (c: any) =>
              trueMuscleOf(c) === 'back' &&
              wanted.includes(patternOf(c.name)) &&
              !usedNames.has(c.name) &&
              bbLateCandidateOk(c, options, true),
          ) ||
          (EXERCISE_CATALOG as any[]).find(
            (c: any) =>
              trueMuscleOf(c) === 'back' &&
              wanted.includes(patternOf(c.name)) &&
              !usedNames.has(c.name) &&
              bbLateCandidateOk(c, options, false),
          );
        if (!cand) break;
        const sets = Math.min(4, Math.max(2, victim.sets || 3));
        const idx = (session.exercises as any[]).indexOf(victim);
        if (idx < 0) break;
        (session.exercises as any)[idx] = mkReplacement(
          cand,
          victim,
          sets,
          `${victim.name} заменено на тягу (${sets} сетов, обмен без роста сессии)`,
        );
        need -= sets;
        chestSets -= victim.sets || sets;
        backSets += sets;
        swapped += 1;
      }
      // (2) Добор в существующую тягу, если бюджет сессии позволяет.
      if (need >= 2) {
        const totalSets = () =>
          (session.exercises as any[]).reduce((a: number, e: any) => a + (e.warmupActivator ? 0 : e.sets || 0), 0);
        const room = Math.max(0, maxSets - totalSets());
        const backTarget = (session.exercises as any[])
          .filter((e: any) => e.muscle === 'back' && !e.warmupActivator && (e.sets || 0) < backExCap)
          .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
        // Сессия на кэпе: переносим сеты с груди на спину (объём-нейтрально),
        // чтобы баланс не упирался в бюджет сессии.
        let donor: any = null;
        if (room <= 0) {
          donor = (session.exercises as any[])
            .filter(
              (e: any) =>
                e.muscle === 'chest' && !e.warmupActivator && (e.sets || 0) > 2 && chestSets - (e.sets || 0) >= 3,
            )
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))[0];
        }
        if (backTarget) {
          const movable = donor ? Math.min(need, (donor.sets || 0) - 2, backExCap - (backTarget.sets || 0)) : 0;
          const add = room > 0 ? Math.min(need, room, backExCap - (backTarget.sets || 0)) : Math.max(0, movable);
          if (add > 0) {
            const sample = backTarget.workSets?.[backTarget.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
            for (let i = 0; i < add; i += 1) backTarget.workSets.push({ ...sample });
            backTarget.sets = (backTarget.sets || 0) + add;
            backSets += add;
            if (donor) {
              donor.sets = (donor.sets || 0) - add;
              if (Array.isArray(donor.workSets) && donor.workSets.length > donor.sets)
                donor.workSets = donor.workSets.slice(0, donor.sets);
              chestSets -= add;
            }
            backTarget.comment =
              `${String(backTarget.comment || '').trim()} ↔ Баланс спина/грудь: +${add} ${add === 1 ? 'сет' : 'сетов'} (спина ${backSets} vs грудь ${chestSets} в сессии)${donor ? `, перенос с груди` : ''}.`.trim();
          }
        }
      }
    }
  }
}

/** Аудит 2026-11 (качество сплитов): в женских сплитах (female_glute_3/5,
 * female_lower_upper_4, female_wellness_5, female_upper_glute_4) на intermediate
 * уровне неделя оставалась с НУЛЁМ прямых сетов на дельты: верхняя сессия
 * упиралась в кап 10 упр/24 сета, а fill-проход искал только traps/abs и
 * `trueMuscleOf(x) === 'shoulders'` (каталог отдаёт delt_mid/delt_rear, поэтому
 * дельты не добирались никогда). Косвенный объём от жимов маскировал это в
 * валидаторе, но боковые/задние дельты — ключевая эстетическая группа, особенно
 * в бикини/велнес-программах.
 *
 * Проход точечный: только когда за неделю НОЛЬ сетов на delt_*, только в
 * верхней сессии, и место берётся из «опциональных» abs/forearms (движок сам
 * помечает их как «при наличии сил и времени»), чтобы не ломать обязательный
 * объём. Идемпотентен.
 */
function ensureDeltCoverageForUpperWeeks(plan: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const excluded = new Set([...(options.excludedMuscles || []), ...(options.gradedMuscles || [])]);
  if (excluded.has('shoulders') || excluded.has('delt_mid') || excluded.has('delt_rear')) return;
  const upperTag = /Upper|Torso|Push|Pull|FullBody/i;
  const deltRe = /^(shoulders|delt_(front|mid|mid_side|rear|side))$/;
  let maxEx = 10;
  let maxSets = 24;
  try {
    const lim = centralizedSessionLimits(
      { level: options.level, trainingYears: options.trainingYears, patternId: (plan as any)?.pattern?.id } as any,
      { id: (plan as any)?.pattern?.id } as any,
    );
    maxEx = lim.maxExercises;
    maxSets = lim.maxWorkingSets;
  } catch {
    /* фолбэк-лимиты */
  }
  const equipmentOk = (c: any) => {
    if (!options.equipment?.length) return true;
    const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
    return !eq.length || eq.includes('bodyweight') || eq.some((x: string) => options.equipment!.includes(x));
  };
  const pickDelt = (kind: 'side' | 'rear'): any => {
    const pred = (strict: boolean) => (c: any) => {
      if (trueMuscleOf(c) !== 'shoulders') return false;
      const nm = String(c.name || '').toLowerCase();
      const isSide =
        /мах[а-яё]*\s*(гантел|рук)?[а-яё]*\s*в\s*сторон|в\s*сторон[а-яё]*\s*мах|боков|side.?raise|латеральн|разведен[а-яё]*\s*в\s*сторон/.test(
          nm,
        );
      const isRear = /обратн[а-яё]*\s*(сведен|разведен)|rear.?delt|задн[а-яё]*\s*дельт|face.?pull|к\s*лицу/.test(nm);
      if (kind === 'side' ? !isSide : !isRear) return false;
      return bbLateCandidateOk(c, options, strict);
    };
    return (EXERCISE_CATALOG as any[]).find(pred(true)) || (EXERCISE_CATALOG as any[]).find(pred(false));
  };
  const sideCand = pickDelt('side');
  if (!sideCand) return;
  const rearCand = pickDelt('rear');
  const mkDelt = (c: any, sets: number, rear: boolean) =>
    ({
      muscle: rear ? 'delt_rear' : 'delt_mid',
      name: c.name,
      exerciseName: c.name,
      role: 'accessory',
      character: 'памп',
      sets,
      repsRange: rear ? [15, 20] : [12, 20],
      rir: 2,
      restSeconds: 60,
      warmupSets: [],
      workSets: Array.from({ length: sets }, () => ({
        reps: rear ? 18 : 15,
        rir: 2,
        weight: Math.round((options.workMax?.[rear ? 'delt_rear' : 'delt_mid'] || 12) * 0.35 * 10) / 10,
        restSeconds: 60,
      })),
      comment: `🎯 Дельты-покрытие: ${c.name} ${sets}×${rear ? '18' : '15'} — неделя без прямых сетов на дельты (жимы дают только косвенный объём).`,
      rationale: 'Дельты: боковая/задняя головка не получают прямого объёма от жимов',
    }) as any;
  for (const week of plan.weeks) {
    const w: any = week;
    if (w.phase === 'deload' || w.deload) continue;
    if (w.taperApplied === true || w.taper === true) continue;
    if (w.contestPhase === 'taper' || w.contestPhase === 'peak_week' || w.peakWeek === true) continue;
    if (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) continue;
    const allEx = (w.sessions || []).flatMap((s: any) => (s.exercises || []).filter((e: any) => !e.warmupActivator));
    if (allEx.some((e: any) => deltRe.test(String(e.muscle || '')))) continue;
    const sessions = (w.sessions || []).filter((s: any) => upperTag.test(String(s.sessionTag || '')));
    if (!sessions.length) continue;
    // Дельты уходят в день с наименьшим объёмом (обычно памп/верх).
    const totalSets = (s: any) =>
      (s.exercises || []).reduce((a: number, e: any) => a + (e.warmupActivator ? 0 : e.sets || 0), 0);
    const candidates = [...sessions].sort((a: any, b: any) => totalSets(a) - totalSets(b));
    for (const session of candidates) {
      let roomEx = maxEx - (session.exercises || []).filter((e: any) => !e.warmupActivator).length;
      let roomSets = maxSets - totalSets(session);
      // Место берём только у «опциональных» abs/forearms (сам движок называет их
      // «при наличии сил и времени»), сохраняя недельный объём пресса ≥ 4.
      if (roomEx < 1 || roomSets < 2) {
        const optIdx = (session.exercises as any[]).findIndex(
          (e: any) => e.optional && /abs|forearms/.test(String(e.muscle || '')),
        );
        if (optIdx < 0) continue;
        const absWeek = allEx
          .filter((e: any) => e.muscle === 'abs')
          .reduce((a: number, e: any) => a + (e.sets || 0), 0);
        const dropped = (session.exercises as any[])[optIdx];
        if (dropped.muscle === 'abs' && absWeek - (dropped.sets || 0) < 4) continue;
        (session.exercises as any[]).splice(optIdx, 1);
        roomEx = maxEx - (session.exercises as any[]).filter((e: any) => !e.warmupActivator).length;
        roomSets = maxSets - totalSets(session);
      }
      if (roomEx < 1 || roomSets < 2) continue;
      const usedNames = new Set((session.exercises as any[]).map((e: any) => e.name));
      const useSide = usedNames.has(sideCand.name) ? rearCand : sideCand;
      if (!useSide) continue;
      const sideSets = rearCand ? Math.min(2, roomSets) : Math.min(3, roomSets);
      (session.exercises as any[]).push(mkDelt(useSide, sideSets, useSide === rearCand));
      roomSets -= sideSets;
      roomEx -= 1;
      // P2-2 (аудит 2026-11): второе упражнение (задняя дельта) раньше добавлялось
      // только по остатку СЕТОВ — при `roomEx === 1` день получал maxExercises+1 и
      // валидатор ловил `session_exercise_cap`. Теперь место по упражнениям
      // проверяется и расходуется для каждого добавления.
      if (rearCand && useSide !== rearCand && roomEx >= 1 && roomSets >= 2 && !usedNames.has(rearCand.name)) {
        (session.exercises as any[]).push(mkDelt(rearCand, 2, true));
        roomEx -= 1;
        roomSets -= 2;
      }
      break;
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Аудит 2026-11 (качество сплитов): единый профиль минимального недельного
// объёма и структуры дней. Проблемы, которые он закрывает:
//  • женские сплиты: дельты 0–2 / бицепс 0 / икры 0 в половине шаблонов,
//    ягодицы не растут от intermediate к advanced/enhanced, в glute-днях нет
//    hip-thrust-якоря и день открывается RDL/сгибанием ног;
//  • bikini: 9 сетов трапеций и 0 сетов груди (верх-акцент без груди);
//  • мужские advanced/enhanced: руки 3–6 прямых сетов, икры 0 в Torso/Limbs
//    и Glute Focus, glutes 0 в Push/Pull, дельты 2–4 в отдельных шаблонах;
//  • грудь/спина: в Push-днях грудь 19–22 против спины 9 (баланс жимы/тяги
//    считался только внутри Upper-дней).
//
// Проход объём-нейтрален там, где сессия уже на капе: сначала ужимаются
// необязательные abs/forearms и доноры выше их MEV-пола, затем добиваются
// целевые мышцы. Недельные капы (60/52/40/24) и PUOS не меняются — проход
// только перераспределяет сеты и добавляет упражнения в свободный бюджет.
// Идемпотентен: при повторном прогоне цели уже достигнуты и проход молчит.
// ═══════════════════════════════════════════════════════════════════════════
interface BBMinimumProfile {
  female: boolean;
  targets: Record<string, number>;
  max: Record<string, number>;
  floors: Record<string, number>;
}

function bbMuscleGroup(muscle: string): string {
  const m = String(muscle || '').toLowerCase();
  if (/^delt_/.test(m) || m === 'shoulders') return 'shoulders';
  if (m === 'arms') return 'arms';
  return m;
}

function bbMinimumProfile(patternId: string, level: string, sex?: 'male' | 'female'): BBMinimumProfile {
  // Женский профиль включается и для generic-сплитов, выбранных пользователем
  // с sex='female' (upper_lower_4, ppl_6 и т.п.), а не только для female_*.
  const female = sex === 'female' || patternId.startsWith('female_');
  const beginner = level === 'beginner' || level === 'novice';
  const advanced = level === 'advanced' || level === 'enhanced';
  const enhanced = level === 'enhanced';
  const targets: Record<string, number> = {};
  const max: Record<string, number> = {};
  const floors: Record<string, number> = {
    chest: female ? 4 : 6,
    back: female ? 4 : 6,
    shoulders: 2,
    quads: 4,
    hamstrings: 3,
    glutes: 4,
    biceps: 2,
    triceps: 2,
    calves: 2,
    abs: female ? 0 : 2,
    traps: 4,
    forearms: female ? 0 : 2,
  };
  if (female) {
    targets.glutes = beginner ? 12 : advanced ? 18 : 16;
    targets.shoulders = beginner ? 5 : enhanced ? 10 : advanced ? 9 : 8;
    targets.calves = beginner ? 4 : advanced ? 6 : 5;
    targets.biceps = beginner ? 3 : advanced ? 6 : 4;
    targets.chest = 4;
    // Glute-шаблоны: ягодицы — главная мышца, объём растёт с уровнем.
    if (/^female_(glute_|lower_upper|upper_glute)/.test(patternId)) {
      targets.glutes = beginner ? 14 : enhanced ? 20 : advanced ? 18 : 16;
    }
    // 3-дневный шаблон: одна тяж-ягодичная + одна нижняя сессия — цель
    // 18 прямых на пике (нижняя граница решения владельца 18–20).
    if (patternId === 'female_glute_3') {
      // 20 прямых в 3 дня не влезают без ущерба низу/верху — держим 18.
      targets.glutes = beginner ? 12 : advanced ? 18 : 16;
      // 3-дневный glute-фокус: один Upper-день не вмещает 8 дельт И руки.
      // Intermediate держим 6 дельт, чтобы бицепс не оставался нулевым;
      // advanced/enhanced сохраняют общий профиль (9/10).
      if (!advanced) targets.shoulders = beginner ? 5 : 6;
    }
    if (patternId === 'female_bikini_5') {
      // Bikini: плечи/спина/верх, минимум груди для постуры (не бодифитнес),
      // трапеции не раздуваем (расширяют талию визуально — IFBB Bikini).
      targets.shoulders = beginner ? 6 : enhanced ? 12 : 10;
      targets.chest = 6;
      targets.biceps = beginner ? 4 : 6;
      targets.traps = 0;
      max.traps = 4;
    }
    if (patternId === 'female_wellness_5') {
      // Wellness: квадры+ягодицы+хамсы; дельты поддерживающие, не доминанта.
      targets.shoulders = beginner ? 5 : enhanced ? 8 : 7;
      targets.quads = 10;
      targets.hamstrings = 8;
      targets.glutes = enhanced ? 20 : advanced ? 18 : 16;
    }
    if (patternId === 'female_upper_glute_4') {
      targets.glutes = enhanced ? 20 : advanced ? 18 : 16;
    }
    max.traps = patternId === 'female_bikini_5' ? 4 : 10;
  } else {
    targets.calves = beginner ? 4 : advanced ? 6 : 5;
    targets.glutes = beginner ? 5 : advanced ? 8 : 6;
    targets.biceps = beginner ? 3 : enhanced ? 10 : advanced ? 8 : 5;
    targets.triceps = beginner ? 3 : enhanced ? 10 : advanced ? 8 : 5;
    targets.shoulders = beginner ? 5 : advanced ? 9 : 7;
    targets.chest = 4;
    max.traps = 12;
  }
  return { female, targets, max, floors };
}

function bbSessionTotal(session: any): number {
  return (session.exercises || [])
    .filter((e: any) => !(e as any).warmupActivator)
    .reduce((a: number, e: any) => a + (e.sets || 0), 0);
}

function bbWorking(session: any): any[] {
  return (session.exercises || []).filter((e: any) => !(e as any).warmupActivator);
}

/** Схемные/технические упражнения (DC, widowmaker, GVT, FST-7, негативы)
 *  нельзя добивать обычным top-up: ломается контракт схемы (1 слот DC,
 *  20 повторов widowmaker, 5×10 GVT) и появляются дубли/overflow. */
function bbIsTechniqueEx(e: any): boolean {
  if (!e) return false;
  if (e.techniqueTag || e.schemeAssignedSets || e.dcMode || e.widowmaker || e.fst7 || e.gvt || e.negativeTempo)
    return true;
  // Legacy: некоторые схемы (DC/кластер) помечают host только комментарием.
  return /DC Rest-Pause|widowmaker|Кластер|GVT|FST-7|Негатив/i.test(String(e.comment || ''));
}

function bbWeeklySets(week: any, muscle: string): number {
  const want = bbMuscleGroup(muscle);
  let n = 0;
  for (const s of week.sessions || [])
    for (const e of bbWorking(s)) {
      if (bbMuscleGroup(e.muscle) === want) n += e.sets || 0;
    }
  return n;
}

/** Все рабочие сеты недели (без разминочных активаторов) — для net-гварда
 *  поздних добивок: перебалансировка не имеет права снижать общий объём. */
function bbTotalWorkingSets(week: any): number {
  let n = 0;
  for (const s of week.sessions || []) for (const e of bbWorking(s)) n += e.sets || 0;
  return n;
}

function bbTagAllows(tag: string, muscle: string): boolean {
  const allowed = TAG_MUSCLES_SAFE[tag];
  if (!allowed) return true;
  const g = bbMuscleGroup(muscle);
  if (allowed.includes(g) || allowed.includes(muscle)) return true;
  if (g === 'shoulders' && allowed.some((m: string) => /^delt_/.test(m))) return true;
  if ((g === 'biceps' || g === 'triceps') && allowed.includes('arms')) return true;
  if (['quads', 'hamstrings', 'glutes', 'calves'].includes(g) && allowed.includes('legs')) return true;
  return false;
}

// Единый источник тегов дня. Раньше здесь лежала «безопасная» копия
// TAG_MUSCLES, которая дублировала канон и могла разойтись с валидатором.
const TAG_MUSCLES_SAFE: Record<string, string[]> = TAG_MUSCLES;

/** Дни, в которые логично добавлять мышцу (для выбора сессии). */
function bbSessionsForMuscle(week: any, muscle: string): any[] {
  const g = bbMuscleGroup(muscle);
  const re: Record<string, RegExp> = {
    chest: /Upper|Push|Chest|ChestBack|Torso|FullBody|ShouldersArms/i,
    back: /Upper|Pull|Back|ChestBack|Torso|FullBody/i,
    shoulders: /Upper|Push|Pull|Shoulder|Arms|Torso|FullBody/i,
    biceps: /Upper|Pull|Back|Arms|FullBody|LegsBiceps/i,
    triceps: /Upper|Push|Chest|Arms|FullBody/i,
    glutes: /Glutes|Legs|Lower|Limbs|Torso|FullBody/i,
    quads: /Legs|Lower|Limbs|Torso|FullBody|Glutes/i,
    hamstrings: /Legs|Lower|Limbs|Torso|FullBody|Glutes/i,
    calves: /.*/,
    abs: /.*/,
    traps: /Upper|Pull|Back|Shoulder|Torso|FullBody|Limbs/i,
  };
  const suitable = (week.sessions || []).filter((s: any) => re[g]?.test(String(s.sessionTag || '')));
  return (suitable.length ? suitable : week.sessions || []).slice().sort((a: any, b: any) => {
    const tagA = bbTagAllows(String(a.sessionTag || ''), muscle) ? 0 : 1;
    const tagB = bbTagAllows(String(b.sessionTag || ''), muscle) ? 0 : 1;
    if (tagA !== tagB) return tagA - tagB;
    return bbSessionTotal(a) - bbSessionTotal(b);
  });
}

/** Исправление известных мис-тегов в готовом плане (обратная дельта,
 *  ягодичная гиперэкстензия). Имена плана не несут group/targetMuscle. */
export function normalizePlanMuscleTags(plan: any): void {
  for (const week of plan.weeks || [])
    for (const session of week.sessions || [])
      for (const e of session.exercises || []) {
        const nm = String(e.name || '');
        // Только реальный мис-тег: каталожные rear-delt-упражнения с group='back'.
        // Не трогаем уже корректные 'shoulders' — иначе graded-травма плеча
        // теряет все упражнения (injury-gentle) и меняется семантика дня.
        if (
          /обратн[а-яё]*\s*(сведен|разведен)|reverse.?(fly|pec)|задн[а-яё]*\s*дельт|rear.?delt|face.?pull|к\s*лицу/i.test(
            nm,
          ) &&
          e.muscle === 'back'
        ) {
          e.muscle = 'delt_rear';
        }
        if (
          /гиперэкстенз[а-яё]*(\s*45°?)?\s*(на|для)\s*ягодиц|ягодичн[а-яё]*\s*гипер|обратн[а-яё]*\s*гипер|reverse.?hyper|glute.?hyper/i.test(
            nm,
          ) &&
          e.muscle === 'hamstrings'
        ) {
          e.muscle = 'glutes';
        }
      }
}

const BB_MUSCLE_PATTERNS: Record<string, RegExp[]> = {
  chest: [
    /жим.*(л[её]жа|наклон|горизонт)|bench|incline.*press|развод|fly|кроссовер|crossover|пек.?дек|бабочк/i,
    /жим|press|отжим|брус/i,
  ],
  back: [/тяга|row|pull.?down|подтягив|pull.?up|пуловер|pullover/i],
  shoulders: [
    /мах[а-яё]*\s*(гантел|рук)?[а-яё]*\s*в\s*сторон|в\s*сторон[а-яё]*\s*мах|боков|side.?raise|латеральн|разведен[а-яё]*\s*в\s*сторон/i,
    /обратн[а-яё]*\s*(сведен|разведен)|rear.?delt|задн[а-яё]*\s*дельт|face.?pull|к\s*лицу/i,
    /жим|press|арнольд|ohp/i,
  ],
  biceps: [/сгибан[а-яё]*.*бицепс|подъ[её]м[а-яё]*.*бицепс|curl|молот|hammer/i, /бицепс/i],
  triceps: [/трицепс|разгибан[а-яё]*\s*(рук|триц)|pushdown|француз|skull|close.?grip|узк[а-яё]*\s*хват/i, /жим|press/i],
  glutes: [
    /мост|hip.?thrust|glute.?bridge/i,
    /болгар|bulgarian|выпад|lunge|зашаг|step.?up|присед|squat|жим.*ног|leg.?press|гакк|hack/i,
    /отведен|abduct|kickback|кикбэк|разведен.*ног|гиперэкстенз/i,
  ],
  quads: [/присед|squat|жим.*ног|leg.?press|гакк|hack|разгиб.*ног|leg.?ext|выпад|lunge|болгар/i],
  hamstrings: [/румын|rdl|м[её]ртв|сгибан.*ног|leg.?curl|гакк.*бицепс|hack.?ham|гудморнинг|good.?morning/i],
  calves: [/икр|calf|носоч|носок/i],
  abs: [/пресс|планк|plank|скручив|crunch|подъ[её]м.*ног|hanging.?leg/i],
  traps: [/шраг|shrug|келсо|kelso/i],
  forearms: [/предплеч|запяст|wrist|хват|grip/i],
};

function bbPickCatalog(muscle: string, usedNames: Set<string>, options: BBFinalizeOptions): any {
  const g = bbMuscleGroup(muscle);
  const patterns = BB_MUSCLE_PATTERNS[g] || [];
  for (const re of patterns) {
    const findMatch = (strict: boolean) =>
      (EXERCISE_CATALOG as any[]).find(
        (x: any) =>
          trueMuscleOf(x) === g &&
          re.test(String(x.name || '')) &&
          !usedNames.has(x.name) &&
          bbLateCandidateOk(x, options, strict),
      );
    const c = findMatch(true) || findMatch(false);
    if (c) return c;
  }
  return undefined;
}

function bbNewExercise(
  c: any,
  muscle: string,
  sets: number,
  options: BBFinalizeOptions,
  note: string,
  coverage: boolean,
): any {
  const g = bbMuscleGroup(muscle);
  const wm = options.workMax?.[g] || options.workMax?.[muscle] || 60;
  const pump = !['chest', 'back', 'quads', 'hamstrings', 'glutes'].includes(g);
  // Для плеч сохраняем реальную головку по названию: rear-delt-упражнение,
  // помеченное как delt_mid, ломало сводку (сырой id rear_delt) и атрибуцию.
  let actual = g === 'shoulders' ? 'delt_mid' : g;
  if (g === 'shoulders') {
    const nm = String(c.name || '');
    if (/обратн|задн[а-яё]*\s*дельт|rear|face.?pull|к\s*лицу/i.test(nm)) actual = 'delt_rear';
    else if (/жим|press|арнольд|ohp/i.test(nm)) actual = 'delt_front';
  }
  return {
    muscle: actual,
    name: c.name,
    exerciseName: c.name,
    role: 'accessory',
    character: pump ? 'памп' : 'тяж',
    sets,
    repsRange: pump ? [12, 20] : [8, 12],
    rir: pump ? 3 : 2,
    restSeconds: pump ? 60 : 120,
    warmupSets: [],
    ...(coverage ? { coverageFill: true } : {}),
    workSets: Array.from({ length: sets }, () => ({
      reps: pump ? 15 : 10,
      rir: pump ? 3 : 2,
      weight: Math.round(wm * (pump ? 0.35 : 0.55) * 10) / 10,
      restSeconds: pump ? 60 : 120,
    })),
    comment: `🎯 Минимум мышцы: ${c.name} ${sets}×${pump ? '12-20' : '8-12'} — ${note}.`,
    rationale: 'Минимальный прямой объём мышцы: эстетика/баланс сплита (объём-нейтрально)',
  };
}

/** Убрать у мышцы сеты сверх max (bikini traps), освобождая бюджет сессии. */
function bbTrimMuscleToMax(week: any, muscle: string, max: number): void {
  const g = bbMuscleGroup(muscle);
  let total = bbWeeklySets(week, muscle);
  if (total <= max) return;
  for (const s of week.sessions || []) {
    const exs = bbWorking(s)
      .filter((e: any) => bbMuscleGroup(e.muscle) === g)
      .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
    for (const e of exs) {
      if (total <= max) return;
      const cut = Math.min(e.sets || 0, total - max);
      if (cut <= 0) continue;
      e.sets -= cut;
      if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
      if (e.sets <= 0) s.exercises = s.exercises.filter((x: any) => x !== e);
      total -= cut;
    }
  }
}

/** Hip-thrust/мост-якорь в каждой glute-сессии + порядок: якорь → другие
 *  ягодичные компаунды → остальное → изоляция ягодиц в конце. */
function bbEnsureGluteAnchorAndOrder(week: any, options: BBFinalizeOptions): void {
  const usedNames = new Set<string>();
  for (const s of week.sessions || []) for (const e of bbWorking(s)) usedNames.add(String(e.name || ''));
  for (const s of week.sessions || []) {
    const tag = String(s.sessionTag || '');
    if (!/Glutes/i.test(tag)) continue;
    const glutes = bbWorking(s).filter((e: any) => bbMuscleGroup(e.muscle) === 'glutes');
    const unilateralHip = /b-?stance|одна нога|одной ног|single.?leg|one.?leg/i;
    // B-stance/одноножный вариант — вариация, не «якорь» дня: двусторонний
    // hip thrust/мост должен быть главным движением, если он доступен.
    const hasAnchor = glutes.some(
      (e: any) =>
        /мост|hip.?thrust|glute.?bridge/i.test(String(e.name || '')) && !unilateralHip.test(String(e.name || '')),
    );
    if (!hasAnchor && glutes.length > 0) {
      const iso =
        glutes.find((e: any) => /отведен|abduct|kickback|кикбэк|разведен.*ног/i.test(String(e.name || ''))) ||
        glutes.slice().sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
      let anchor = bbPickCatalog('glutes', usedNames, options);
      // Для якоря glute-дня сначала двусторонний hip thrust/мост: B-stance —
      // вариация для продвинутых, а новичку в главном движении дня нужна
      // устойчивая двусторонняя опора. Если двусторонний вариант занят другой
      // сессией недели/недоступен по оборудованию, остаётся B-stance.
      if (anchor && unilateralHip.test(String(anchor.name || ''))) {
        const equipmentOk = (c: any) => {
          if (!options.equipment?.length) return true;
          const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
          if (!eq.length || eq.includes('bodyweight')) return true;
          return eq.some((x: string) => options.equipment!.includes(x));
        };
        const bilateral = (EXERCISE_CATALOG as any[]).find(
          (c: any) =>
            trueMuscleOf(c) === 'glutes' &&
            /мост|hip.?thrust|glute.?bridge/i.test(String(c.name || '')) &&
            !unilateralHip.test(String(c.name || '')) &&
            !usedNames.has(c.name) &&
            !isBBJunk(c) &&
            equipmentOk(c) &&
            !isMobilityRestricted(c, options.mobilityRestrictions) &&
            !(options.avoidAxialLoad && isAxialLoadExercise(c)) &&
            !(options.excludedExercises?.includes(c.id) || options.excludedExercises?.includes(c.name)),
        );
        if (bilateral) anchor = bilateral;
      }
      if (iso && anchor && /мост|hip.?thrust|glute.?bridge/i.test(String(anchor.name || ''))) {
        usedNames.delete(String(iso.name || ''));
        iso.name = anchor.name;
        iso.exerciseName = anchor.name;
        iso.muscle = 'glutes';
        iso.character = 'тяж';
        (iso as any).exerciseType = 'compound';
        (iso as any).type = 'compound';
        iso.comment = `🍑 Hip-thrust-якорь: ${anchor.name} вместо изоляции — в glute-дне нужен тяжёлый тазобедренный компаунд (Plotkin 2023; Barbalho 2020).`;
        iso.rationale = 'Glute anchor: hip thrust/мост как главное движение дня';
        usedNames.add(String(anchor.name));
      }
    }
    // Порядок: не ломаем явные методики (pre_exhaust / mountain_dog / fst7 / hyperemia)
    // и не сваливаем все не-ягодичные мышцы в один ключ: порядок ведёт единый orderSessionExercises.
    if (
      options.methodology === 'pre_exhaust' ||
      options.methodology === 'mountain_dog' ||
      options.methodology === 'fst7' ||
      options.methodology === 'hyperemia'
    )
      continue;
    s.exercises = orderSessionExercises(s.exercises || [], {
      sessionTag: s.sessionTag,
      methodology: options.methodology,
      goal: options.goal,
      priorityMuscles: options.priorityMuscles,
    });
  }
}

interface BBTopUpCtx {
  week: any;
  options: BBFinalizeOptions;
  profile: BBMinimumProfile;
  excluded: Set<string>;
  donors: Set<string>;
  /** Мышцы, которые нельзя резать как доноров в этом вызове (например, грудь
   *  при доборе спины — иначе баланс жимы/тяги уничтожает сам объём груди). */
  protectDonors?: Set<string>;
  maxSets: number;
  maxEx: number;
  usedNames: Set<string>;
  /** Поздний проход: не трогаем схемные упражнения (DC/widowmaker/GVT/FST). */
  protectTechnique?: boolean;
}

/** Освободить место в сессии: сначала необязательные abs/forearms, затем
 *  доноры выше их MEV-пола (не трогаем целевые «недобранные» мышцы и цели
 *  специализации). Возвращает освобождённые сеты. */
function bbMakeRoom(session: any, need: number, ctx: BBTopUpCtx): number {
  let freed = 0;
  // 1) optional abs/forearms — движок сам называет их «при наличии сил».
  // Режем РОВНО столько, сколько нужно: удаление целого упражнения ради 1
  // сета роняло недельный объём (forearms 6→2 в zero-state).
  for (const e of bbWorking(session)) {
    if (freed >= need) break;
    if (!(e as any).optional) continue;
    // Технические схемы (DC/widowmaker/GVT) не режем: потеря 20-го повтора
    // widowmaker/1-го слота DC ломает контракт схемы.
    if (ctx.protectTechnique && bbIsTechniqueEx(e)) continue;
    const g = bbMuscleGroup(e.muscle);
    if (!['abs', 'forearms'].includes(g)) continue;
    if (g === 'abs' && bbWeeklySets(ctx.week, 'abs') - (e.sets || 0) < 4) continue;
    const cut0 = Math.min(e.sets || 0, need - freed);
    // Не оставляем optional-упражнение с 1 сетом: либо режем до 0, либо
    // оставляем минимум 2 (иначе no-single инвариант ломается).
    const cut = (e.sets || 0) - cut0 === 1 ? Math.min(e.sets || 0, cut0 + 1) : cut0;
    if (cut <= 0) continue;
    e.sets -= cut;
    if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
    if (e.sets <= 0) session.exercises = session.exercises.filter((x: any) => x !== e);
    freed += cut;
  }
  if (freed >= need) return freed;
  // 2) доноры: мышцы с ЯВНЫМ избытком над полом/целью. Порог +4/+2 не даёт
  // резать малые мышцы (бицепс 8 в PPL — инвариант 8–10) и целевые дельты.
  // Крупные компаунды (квадры/хамсы/ягодицы) не опускаем ниже 3 сетов.
  const targetMuscles = new Set(Object.keys(ctx.profile.targets));
  const protectedDonors = ctx.protectDonors || new Set<string>();
  const donorFloor = (g: string) => (['quads', 'hamstrings', 'glutes', 'biceps', 'triceps'].includes(g) ? 3 : 2);
  const donorSurplus = (g: string) =>
    ['chest', 'back', 'quads', 'hamstrings', 'glutes'].includes(g)
      ? 4
      : ['biceps', 'triceps', 'shoulders', 'calves'].includes(g)
        ? 4
        : 2;
  const candidates = bbWorking(session)
    .filter((e: any) => {
      const g = bbMuscleGroup(e.muscle);
      if (g === 'lower_back') return false;
      if (ctx.protectTechnique && bbIsTechniqueEx(e)) return false;
      if (protectedDonors.has(g)) return false;
      const floor = ctx.profile.floors[g] ?? 2;
      const weekly = bbWeeklySets(ctx.week, g);
      const target = ctx.profile.targets[g] ?? 0;
      if (weekly <= Math.max(floor, target) + donorSurplus(g)) return false;
      if (targetMuscles.has(g)) return false;
      if (ctx.donors.has(g)) return false;
      return (e.sets || 0) > donorFloor(g);
    })
    .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
  for (const e of candidates) {
    if (freed >= need) break;
    const g = bbMuscleGroup(e.muscle);
    const floor = ctx.profile.floors[g] ?? 2;
    const weekly = bbWeeklySets(ctx.week, g);
    const maxCut = Math.min((e.sets || 0) - donorFloor(g), weekly - floor, need - freed);
    if (maxCut <= 0) continue;
    e.sets -= maxCut;
    if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
    if (e.sets <= 0) session.exercises = session.exercises.filter((x: any) => x !== e);
    freed += maxCut;
  }
  return freed;
}

function bbAddSets(ex: any, add: number): void {
  if (add <= 0) return;
  // Не оставляем упражнение с 1 рабочим сетом: одиночный сет — не рабочий
  // стимул и ломает инвариант «no single set» (поздняя добивка 1 сета).
  if ((ex.sets || 0) < 2) add = Math.max(add, 2 - (ex.sets || 0));
  const sample = ex.workSets?.[ex.workSets.length - 1] || { reps: 12, rir: 2, weight: 0, restSeconds: 90 };
  if (!Array.isArray(ex.workSets)) ex.workSets = [];
  for (let i = 0; i < add; i += 1) ex.workSets.push({ ...sample });
  ex.sets = (ex.sets || 0) + add;
}

/** Освободить слот в переполненной по числу упражнений сессии: убрать
 *  нецелевой дубль (сначала optional abs/forearms, затем изоляцию из
 *  перепредставленной группы). Объём группы не уходит ниже пола. */
function bbFreeSlotForTarget(session: any, targetG: string, ctx: BBTopUpCtx): boolean {
  // Слот-фри только для женской glute-специализации: у мужских PPL удаление
  // упражнения ломало структурные инварианты (хам-день: 3 квадровых упражнения).
  if (!ctx.profile.female) return false;
  const protectedDonors = ctx.protectDonors || new Set<string>();
  const candidates = bbWorking(session)
    .filter((e: any) => {
      const g = bbMuscleGroup(e.muscle);
      if (g === targetG || g === 'lower_back') return false;
      // Схемные упражнения не трогаем: DC 1 слот / widowmaker 20 / GVT 5×10.
      if (ctx.protectTechnique && bbIsTechniqueEx(e)) return false;
      if (protectedDonors.has(g) || ctx.donors.has(g)) return false;
      // Целевая мышца может отдать упражнение только если остаётся НЕ НИЖЕ
      // своей цели (chest 9 при цели 4 может отдать 3 сета ради бицепса);
      // у женского сплита нецелевые traps/forearms (нет в profile.targets) можно
      // освободить ради недостающей целевой группы (biceps/delts); иначе — floor.
      if (ctx.profile.female && !(g in ctx.profile.targets) && (g === 'traps' || g === 'forearms')) return true;
      const keep =
        bbWeeklySets(ctx.week, targetG) === 0 &&
        session.exercises.filter((x: any) => !(x as any).warmupActivator && bbMuscleGroup(x.muscle) === g).length >= 2
          ? Math.max(ctx.profile.floors[g] ?? 2, 4)
          : Math.max(ctx.profile.floors[g] ?? 2, ctx.profile.targets[g] ?? 0);
      return bbWeeklySets(ctx.week, g) - (e.sets || 0) >= keep;
    })
    .sort((a: any, b: any) => {
      const aOpt = (a as any).optional ? 0 : 1;
      const bOpt = (b as any).optional ? 0 : 1;
      if (aOpt !== bOpt) return aOpt - bOpt;
      const aHeavy = String(a.character || '') === 'тяж' ? 1 : 0;
      const bHeavy = String(b.character || '') === 'тяж' ? 1 : 0;
      if (aHeavy !== bHeavy) return aHeavy - bHeavy;
      return (a.sets || 0) - (b.sets || 0);
    });
  const victim = candidates[0];
  if (!victim) return false;
  session.exercises = session.exercises.filter((x: any) => x !== victim);
  return true;
}

/** PPL-инвариант: в Pull-дне 2 упражнения на бицепс и 8–10 сетов. Рампа и
 *  финальные реалоукейты могли оставить 7 сетов (4+3) — добиваем до 8. */
function bbEnsurePullBicepsInvariant(week: any, ctx: BBTopUpCtx): void {
  const cap = (m: string) => {
    try {
      return perExerciseCap(ctx.options.level, m, ctx.options.trainingYears, ctx.options.onCourse);
    } catch {
      return 5;
    }
  };
  for (const s of week.sessions || []) {
    if (!/Pull|Back/i.test(String(s.sessionTag || ''))) continue;
    const bis = bbWorking(s).filter(
      (e: any) => bbMuscleGroup(e.muscle) === 'biceps' && !(ctx.protectTechnique && bbIsTechniqueEx(e)),
    );
    if (bis.length < 2) continue;
    let total = bis.reduce((a: number, e: any) => a + (e.sets || 0), 0);
    if (total >= 8) continue;
    let need = 8 - total;
    const addToExisting = () => {
      for (const e of bis.slice().sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))) {
        if (need <= 0) break;
        const room = Math.max(0, ctx.maxSets - bbSessionTotal(s));
        if (room <= 0) break;
        const add = Math.min(need, cap(e.muscle) - (e.sets || 0), room);
        if (add <= 0) continue;
        bbAddSets(e, add);
        need -= add;
        e.comment = `${String(e.comment || '').trim()} ↔ PPL: бицепс Pull 8–10 сетов.`.trim();
      }
    };
    addToExisting();
    if (need > 0) {
      bbMakeRoom(s, need, ctx);
      addToExisting();
    }
  }
}

/** Добрать прямые сеты мышцы до недельного минимума. */
function bbTopUpMuscle(week: any, muscle: string, need: number, ctx: BBTopUpCtx): void {
  if (need <= 0) return;
  const g = bbMuscleGroup(muscle);
  const cap = (m: string) => {
    try {
      return perExerciseCap(ctx.options.level, m, ctx.options.trainingYears, ctx.options.onCourse);
    } catch {
      return 5;
    }
  };
  const sessions = bbSessionsForMuscle(week, muscle);
  for (const s of sessions) {
    if (need <= 0) break;
    if (s.deload || s.phase === 'deload') continue;
    // В переполненной сессии (enhanced upper_lower_4: 17 упражнений / ~38 сетов)
    // прежний код сдавался после первой добавки к существующему упражнению.
    // Теперь сначала добиваем существующие упражнения, затем освобождаем ровно
    // столько сетов, сколько нужно, и повторяем — пока цель не достигнута.
    let guard = 0;
    while (need > 0 && guard++ < 10) {
      // Существующие упражнения мышцы: сначала не-жимовые дельты.
      let exs = bbWorking(s).filter(
        (e: any) => bbMuscleGroup(e.muscle) === g && !(ctx.protectTechnique && bbIsTechniqueEx(e)),
      );
      if (g === 'shoulders') {
        const nonPress = exs.filter((e: any) => !/жим|press|арнольд|ohp/i.test(String(e.name || '')));
        if (nonPress.length) exs = nonPress;
        else exs = [];
      }
      exs = exs.slice().sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
      let room = Math.max(0, ctx.maxSets - bbSessionTotal(s));
      // 1) добить существующие упражнения.
      for (const e of exs) {
        if (need <= 0 || room <= 0) break;
        const exCap = cap(e.muscle);
        const add = Math.min(need, exCap - (e.sets || 0), room);
        if (add <= 0) continue;
        bbAddSets(e, add);
        need -= add;
        room -= add;
        e.comment =
          `${String(e.comment || '').trim()} ↔ Минимум ${MUSCLE_LABEL_RU[g] || g}: +${add} ${add === 1 ? 'сет' : 'сетов'} до недельной нормы.`.trim();
      }
      if (need <= 0) break;
      // 2) Есть ли вообще куда добавлять: свободный сетовый бюджет под
      //    существующее упражнение или свободный слот под новое.
      const canUseExisting = exs.some((e: any) => (e.sets || 0) < cap(e.muscle));
      const workCount = bbWorking(s).length;
      const cand = workCount < ctx.maxEx ? bbPickCatalog(g, ctx.usedNames, ctx.options) : undefined;
      // 3) Свободный бюджет есть — добавляем новое упражнение СРАЗУ, даже если
      //    его меньше, чем нужно: иначе при need 8 и room 3 цикл уходил в
      //    бесконечное «освобождение» и не добавлял ни одного сета (аудит:
      //    female_glute_3 Upper shoulders 0 при 3 свободных сетах).
      if (room > 0 && cand) {
        if (bbWeeklySets(week, g) === 0 && need >= 3 && room < Math.min(4, need)) {
          bbMakeRoom(s, Math.min(4, need) - room, ctx);
          room = Math.max(0, ctx.maxSets - bbSessionTotal(s));
        }
        // Новое упражнение не создаём с 1 сетом: одиночный сет — не стимул и
        // ломает инвариант «no single set». Нужен минимум 2 свободных сета;
        // иначе сначала освобождаем место (ниже), затем добавляем 2+.
        if (room >= 2) {
          const sets = Math.min(Math.max(need, 2), 4, room);
          const coverage = !bbTagAllows(String(s.sessionTag || ''), g);
          const added = bbNewExercise(
            cand,
            g,
            sets,
            ctx.options,
            `${MUSCLE_LABEL_RU[g] || g} ниже недельного минимума (${bbWeeklySets(week, g) + sets}/${ctx.profile.targets[g] ?? '—'})`,
            coverage,
          );
          s.exercises.push(added);
          ctx.usedNames.add(cand.name);
          need -= sets;
          continue;
        }
      }
      // 4) Места нет: освобождаем ровно недостающее (в т.ч. когда сессия уже
      //    на лимите) или меняем нецелевой дубль на целевое упражнение.
      if (!cand) {
        // Сессия забита упражнениями: меняем нецелевой дубль на целевое
        // упражнение (female glutes в Upper/Lower: квадровая изоляция → hip thrust).
        if (bbFreeSlotForTarget(s, g, ctx)) continue;
        break;
      }
      if (room < need) {
        const before = bbSessionTotal(s);
        bbMakeRoom(s, Math.min(need, 6), ctx);
        if (bbSessionTotal(s) < before) continue;
        // Сетовых доноров не осталось — меняем нецелевой дубль на целевое
        // упражнение (female glutes: квадровая изоляция → hip thrust).
        if (bbFreeSlotForTarget(s, g, ctx)) continue;
        break;
      }
    }
  }
}

/** Недельный баланс жимы/тяги: в Push-днях грудь набирала 19–22 сета при
 *  спине 9. Существующий per-session проход видит только Upper/Torso; здесь
 *  добираем спину до 0.7×груди по неделе. */
function bbEnsureWeeklyChestBack(week: any, ctx: BBTopUpCtx): void {
  if (ctx.excluded.has('chest') || ctx.excluded.has('back')) return;
  const chest = bbWeeklySets(week, 'chest');
  const back = bbWeeklySets(week, 'back');
  if (chest < 8) return;
  const need = Math.ceil(chest * 0.7) - back;
  if (need <= 0) return;
  // Балансировка не должна достигаться за счёт самой груди: иначе mass-план
  // проигрывает maintenance по груди (145 < 149 в goal-coverage).
  bbTopUpMuscle(week, 'back', need, {
    ...ctx,
    protectDonors: new Set([...(ctx.protectDonors || []), 'chest']),
  });
}

/** Неделя уже пробила MRV×tolerance хотя бы по одной мышце. Поздние добивки
 *  не должны создавать такой перебор (иначе ppl_6 enhanced: biceps 25.6 > 25.3). */
function bbWeekOverflowsMrv(week: any, plan: any, options: BBFinalizeOptions): boolean {
  const vol = aggregateBBVolume(week.sessions || []);
  for (const [m, x] of Object.entries(vol)) {
    const cap =
      Number((plan as any).mrvByMuscle?.[m]) ||
      weeklyCapFor({
        muscle: m,
        level: options.level,
        trainingYears: options.trainingYears,
        onCourse: options.onCourse,
        courseIntensity: (options as any).courseIntensity,
        doseAwareMrv: (options as any).doseAwareMrv,
        volumeRegime: options.volumeRegime,
      });
    if (cap > 0 && ((x as any).effectiveSets || 0) > cap * BB_MRV_TOLERANCE + 1e-6) return true;
  }
  return false;
}

export function ensureBodybuildingMinimums(plan: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const patternId = String((plan as any)?.pattern?.id || options.patternId || '');
  if (!patternId || !SPLIT_PATTERNS.some((p: any) => p.id === patternId)) return;
  if (!options.level) return;
  // Normalization выполняется поздно (в конце buildBBPlan): смена тега
  // back→delt_rear ДО объёмных проходов меняла недельную арифметику спины и
  // запускала реалоукейт, который резал бицепс Pull 8→7. Поздняя нормализация
  // даёт правильные метки/сводку ровно в финальном плане.
  const profile = bbMinimumProfile(patternId, options.level, options.sex);
  const excluded = new Set([...(options.excludedMuscles || []), ...(options.gradedMuscles || [])]);
  let maxSets = 24;
  let maxEx = 10;
  try {
    const lim = finalizeSessionLimits(options, plan);
    maxSets = lim.maxWorkingSets;
    maxEx = lim.maxExercises;
  } catch {
    /* фолбэк-лимиты */
  }
  const totalWeeks = plan.weeks.length;
  for (const week of plan.weeks) {
    const w: any = week;
    if (w.phase === 'deload' || w.deload || isDeloadLikeWeek(w)) continue;
    if (w.taperApplied === true || w.taper === true) continue;
    // Любая контест-фаза (deload/taper/peak, prep-недели) не трогается ПОЗДНИМИ
    // минимумами: иначе деload получался объёмнее обычной недели (bb-prep-cycle).
    // Ранний проход финализатора prep-недeli обрабатывает (поднимает обычную
    // подготовительную неделю выше деload), поздний — нет.
    if ((options as any).late && w.contestPhase) continue;
    if (w.peakWeek === true) continue;
    if (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) continue;
    // Последние 2 недели — зона подводки/taper: поздние добивки там ломали
    // монотонный спуск taper (последняя неделя оказывалась объёмнее предыдущей).
    if (totalWeeks >= 4 && w.week >= totalWeeks - 2) continue;
    // Целевая мышца не может быть донором сама себе: иначе glute-специализация
    // объявляла бицепс донором, и профильный минимум бицепса молча пропускался.
    const donors = new Set(
      [...tradeoffDonorsForWeek(options, w.week ?? 0)].filter(
        (m) => !(m in profile.targets) && m !== 'abs' && m !== 'forearms',
      ),
    );
    const usedNames = new Set<string>();
    for (const s of w.sessions || []) for (const e of bbWorking(s)) usedNames.add(String(e.name || ''));
    const ctx: BBTopUpCtx = {
      week: w,
      options,
      profile,
      excluded: new Set([...excluded, ...donors]),
      donors,
      maxSets,
      maxEx,
      usedNames,
      protectTechnique: !!(options as any).late,
    };
    const targetDeficit = () =>
      Object.entries(profile.targets).reduce(
        (acc, [m, t]) => acc + (excluded.has(m) || donors.has(m) ? 0 : Math.max(0, t - bbWeeklySets(w, m))),
        0,
      );
    const isLate = !!(options as any).late;
    const totalBefore = isLate ? bbTotalWorkingSets(w) : 0;
    const deficitBefore = isLate ? targetDeficit() : 0;
    const weekSnap = isLate ? JSON.stringify(w.sessions) : '';
    const guarded = (fn: () => void) => {
      if (!(options as any).late) {
        fn();
        return;
      }
      const before = bbWeekOverflowsMrv(w, plan, options);
      const snapshot = JSON.stringify(w.sessions);
      fn();
      if (!before && bbWeekOverflowsMrv(w, plan, options)) w.sessions = JSON.parse(snapshot);
    };
    // Ramp-недели намеренно ниже якоря (G1): добивка до пиковых минимумов
    // съедала 15–20% и ломала сам паттерн разгона. На входной ramp-неделе
    // держим только структурный PPL-инвариант бицепса Pull (8–10).
    // Glute-anchor/order — НЕ объёмный проход: hip-thrust якорь и порядок
    // должны быть и на ramp-неделе, иначе первый экран плана женского
    // glute-сплита открывается кикбэком/изоляцией. Volume top-up ниже
    // по-прежнему пропускается.
    if (profile.female) bbEnsureGluteAnchorAndOrder(w, options);
    if (w.week === 1 && typeof w.rampMult === 'number' && w.rampMult < 0.97) {
      guarded(() => bbEnsurePullBicepsInvariant(w, ctx));
      continue;
    }
    if (typeof w.rampMult === 'number' && w.rampMult < 0.85) continue;
    // 1) Bikini: трапеции не должны доминировать (9 сетов шраг — это бодибилдинг,
    //    не бикини). Срезаем до max, освобождая место дельтам/груди.
    if (profile.max.traps != null) bbTrimMuscleToMax(w, 'traps', profile.max.traps);
    // 2) Glute-дни: hip-thrust-якорь и порядок (компаунд первым).
    if (profile.female) bbEnsureGluteAnchorAndOrder(w, options);
    // Anchor мог переименовать изоляцию в hip thrust — обновляем имена, иначе
    // добивка ягодиц подберёт тот же hip thrust и создаст дубль.
    ctx.usedNames = new Set<string>();
    for (const s of w.sessions || []) for (const e of bbWorking(s)) ctx.usedNames.add(String(e.name || ''));
    // 3) Целевые минимумы по неделе.
    for (const [muscle, targetBase] of Object.entries(profile.targets)) {
      if (targetBase <= 0) continue;
      if (excluded.has(muscle) || donors.has(muscle)) continue;
      const have = bbWeeklySets(w, muscle);
      if (have >= targetBase) continue;
      // Не пробиваем недельный MRV: поздняя добивка после ramp-капа иначе
      // давала effectiveSets > MRV×1.15 (аудит: ppl_6 enhanced ovf=1).
      let target = targetBase;
      if ((options as any).late) {
        const mrv = Number((plan as any).mrvByMuscle?.[muscle]) || 0;
        if (mrv > 0) {
          const eff = aggregateBBVolume(w.sessions || [])[muscle]?.effectiveSets || 0;
          const capacity = Math.floor(mrv * BB_MRV_TOLERANCE - eff);
          if (capacity <= 0) continue;
          target = Math.min(target, have + capacity);
        }
      }
      if (have >= target) continue;
      guarded(() => bbTopUpMuscle(w, muscle, target - have, ctx));
    }
    // 4) Жимы/тяги по неделе.
    guarded(() => bbEnsureWeeklyChestBack(w, ctx));
    // 5) Финальный порядок glute-дней после добавок.
    if (profile.female) bbEnsureGluteAnchorAndOrder(w, options);
    // 6) PPL-инвариант бицепса Pull: добивки других мышц не должны оставить 7.
    guarded(() => bbEnsurePullBicepsInvariant(w, ctx));
    // Net-гвард позднего прохода: перебалансировка (make-room/слоты) не должна
    // отдавать больше сетов, чем добавляет, — иначе prep/ramp-неделя теряла
    // объём и деload оказывался объёмнее обычной недели.
    if (isLate && bbTotalWorkingSets(w) < totalBefore && targetDeficit() >= deficitBefore) {
      w.sessions = JSON.parse(weekSnap);
    }
  }
}

/**
 * Женские lower/glute-сплиты: glute-специализация не должна уводить хамстринги
 * ниже 90% согласованной цели (path-adequacy: peak effective 26.25 < 27 при
 * цели 30). Запускается ПОЗДНО — после ramp-капа билдера, который иначе
 * «съедал» неделю-пик и проход видел ложный максимум.
 */
export function ensureFemaleHamstringFloor(plan: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const patternId = String((plan as any)?.pattern?.id || options.patternId || '');
  if (!patternId.startsWith('female_') && options.sex !== 'female') return;
  if (!/lower|glute|wellness/i.test(patternId)) return;
  const profile = bbMinimumProfile(patternId, options.level || '', options.sex);
  let maxSets = 24;
  let maxEx = 10;
  try {
    const lim = finalizeSessionLimits(options, plan);
    maxSets = lim.maxWorkingSets;
    maxEx = lim.maxExercises;
  } catch {
    /* фолбэк-лимиты */
  }
  const excluded = new Set([...(options.excludedMuscles || []), ...(options.gradedMuscles || [])]);
  const hamTarget = Number((plan as any).volumeTargets?.hamstrings?.targetSets) || 0;
  if (hamTarget <= 0) return;
  let best: any = null;
  let bestEff = -1;
  for (const w of plan.weeks) {
    if (w.phase === 'deload' || w.deload || isDeloadLikeWeek(w) || w.taperApplied === true || w.taper === true)
      continue;
    if (w.contestPhase === 'taper' || w.contestPhase === 'peak_week' || w.peakWeek === true) continue;
    const eff = aggregateBBVolume(w.sessions || []).hamstrings?.effectiveSets || 0;
    if (eff > bestEff) {
      bestEff = eff;
      best = w;
    }
  }
  const minEff = hamTarget * 0.9 - 0.01;
  if (!best || bestEff >= minEff) return;
  const need = Math.ceil(minEff - bestEff);
  const bestDonors = tradeoffDonorsForWeek(options, best.week ?? 0);
  const bestNames = new Set<string>();
  for (const s of best.sessions || []) for (const e of bbWorking(s)) bestNames.add(String(e.name || ''));
  // hamstrings в targets — только чтобы bbMakeRoom не выбрал саму цель донором.
  bbTopUpMuscle(best, 'hamstrings', need, {
    week: best,
    options,
    profile: { ...profile, targets: { ...profile.targets, hamstrings: 1 } },
    excluded: new Set([...excluded, ...bestDonors]),
    donors: bestDonors,
    maxSets,
    maxEx,
    usedNames: bestNames,
  });
}

/** Аудит Sep 2026: spec-мышца с ≥3 dedicated-сессиями/нед (female_glute_5) получала
 *  распределение 6/6/0 — normalizeWeekMrv резал памп-день ЦЕЛИКОМ (rank-last),
 *  и частота тихо деградировала 3×→2× (тест phase-D лгал ассертом ≥2).
 *  Ребаланс объём-нейтрален: 2-3 сета из самой большой сессии переносятся в
 *  пустую dedicated-сессию — кап MRV не превышается, частота 3× восстановлена. */
function rebalanceSpecFrequency(plan: any, options: BBFinalizeOptions): void {
  if (options.preserveSource || !options.priorityMuscles?.length) return;
  const TAGS_FOR: Record<string, RegExp> = {
    glutes: /Glutes/i,
    quads: /Legs|Lower|Quad/i,
    hamstrings: /Legs|Lower|Ham|GlutesHams/i,
    calves: /Calves|Legs|Lower/i,
  };
  for (const muscle of options.priorityMuscles) {
    const tagRe = TAGS_FOR[muscle];
    if (!tagRe) continue;
    for (const week of plan.weeks) {
      const w: any = week;
      if (w.phase === 'deload' || w.deload) continue;
      const sessions = (week.sessions || []).filter((s: any) => tagRe.test(s.sessionTag || ''));
      if (sessions.length < 3) continue;
      const setsOf = (s: any) =>
        s.exercises
          .filter((e: any) => e.muscle === muscle && !(e as any).warmupActivator)
          .reduce((t: number, e: any) => t + (e.sets || 0), 0);
      const empties = sessions.filter((s: any) => setsOf(s) === 0);
      if (!empties.length) continue;
      const donors = sessions.filter((s: any) => setsOf(s) >= 5).sort((a: any, b: any) => setsOf(b) - setsOf(a));
      for (const empty of empties) {
        const donor = donors.shift();
        if (!donor) break;
        // Перенос ЦЕЛОГО упражнения: cap-adjust уже ужимает донора к полу 2 сета
        // (sets>2 не найти — резать нечего). Lead-thrust не трогаем (главное движение
        // дня стабильно); кандидаты — изоляции мышцы с ≥2 сетами.
        const movable = (donor.exercises as any[])
          .filter(
            (e: any) =>
              e.muscle === muscle &&
              !(e as any).warmupActivator &&
              (e.sets || 0) >= 2 &&
              !/мост|hip.?thrust|glute.?bridge/i.test(e.name || ''),
          )
          .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
        const ex = movable[0];
        if (!ex) continue;
        const move = ex.sets || 0;
        donor.exercises = (donor.exercises as any[]).filter((x: any) => x !== ex);
        ex.character = 'памп';
        ex.comment = `🔁 Частота: упражнение перенесено из тяж-дня в dedicated-сессию — частота ${muscle} 3×/нед (Schoenfeld 2019, PMID 30558493), недельный объём не изменён.`;
        ex.rationale = 'Spec frequency rebalance: объём-нейтральное восстановление 3-й сессии';
        empty.exercises.push(ex);
      }
    }
  }
}

function allocateExperiencedLegSession(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const legDonors = tradeoffDonorsForWeek(options, (week as any)?.week ?? 0);
  if (['quads', 'hamstrings', 'glutes', 'calves'].some((m) => legDonors.has(m))) return;
  if (!/Legs|Lower|LowerPower|LowerHyp/.test(session.sessionTag || '')) return;
  // BUG-FIX (audit 2026-08): травмы и мобильность. Исключённые мышцы
  // (exclude=true) не возвращаются аллокацией; градированные (exclude=false)
  // не раздуваются до target; ограничения мобильности фильтруют каталог.
  const excludedMuscles = new Set(options.excludedMuscles || []);
  const gradedMuscles = new Set(options.gradedMuscles || []);
  const gradedByMuscle = new Map<string, any>();
  for (const g of options.gradedInjuries || []) {
    const m = String((g as any).muscle || '');
    if (!gradedByMuscle.has(m)) gradedByMuscle.set(m, g);
  }
  const muscleBlocked = (m: string) => excludedMuscles.has(m) || gradedMuscles.has(m) || legDonors.has(m);
  const years = options.trainingYears ?? 0;
  const level = options.level || 'intermediate';
  // Ноги 2×/нед для ВСЕХ уровней: нечётный Legs-день = тяж quads + памп hams + икры; чётный = тяж hams + памп quads + икры.
  // Считаем Legs-дни в неделе, а не dayInRotation (исправляет баг upper_lower_4: оба Lower были hamstrings).
  const weekLegs = (week.sessions || []).filter((s: any) => /Legs|Lower|LowerPower|LowerHyp/.test(s.sessionTag || ''));
  const legIndex = weekLegs.findIndex((s: any) => s === session);
  const heavyQuads = legIndex >= 0 ? legIndex % 2 === 0 : (session.day ?? 1) % 2 === 1;
  const heavyMuscle = heavyQuads ? 'quads' : 'hamstrings';
  const pumpMuscle = heavyQuads ? 'hamstrings' : 'quads';
  const alternateLegs = weekLegs.length >= 2;
  const heavyTarget =
    level === 'enhanced' ? (years >= 6 ? 16 : 12) : level === 'advanced' ? 12 : level === 'intermediate' ? 10 : 8;
  if (!muscleBlocked(heavyMuscle)) ensureLegHeavyBlock(session, options, heavyMuscle, heavyTarget, heavyQuads);
  if (!muscleBlocked(pumpMuscle)) ensureLegPumpBlock(session, options, pumpMuscle, 4, alternateLegs);
  if (!muscleBlocked('glutes'))
    ensureGlutesBlock(session, options, level === 'enhanced' ? (years >= 6 ? 12 : 10) : 8, heavyQuads);
  // Повторная переработка памп-мышцы: поздние добавления (добивки) тоже становятся лёгкими
  if (!muscleBlocked(pumpMuscle)) ensureLegPumpBlock(session, options, pumpMuscle, 4, alternateLegs);
  // Икры — каждый Legs-день обеспечивает ensureSmallMuscleQuality (pump 3-4 сета)
  // BUG-FIX (audit 2026-08): repsCap градированной травмы соблюдается в leg-работе.
  for (const ex of session.exercises as any[]) {
    if ((ex as any).warmupActivator) continue;
    const g = gradedByMuscle.get(ex.muscle);
    if (!g) continue;
    const repsCap = Number((g as any).repsCap);
    if (Number.isFinite(repsCap) && repsCap > 0) {
      ex.repsRange = [Math.min(ex.repsRange?.[0] ?? repsCap, repsCap), Math.min(ex.repsRange?.[1] ?? repsCap, repsCap)];
      for (const ws of ex.workSets || []) if (ws.reps > repsCap) ws.reps = repsCap;
    }
  }
}

/** Гарантирует в Push/Chest-дне грудь с разными углами, а не 4 одинаковых жима.
 *  Также не допускает rear delt в Push-днях (rear delt — Pull-работа).
 *  Для enhanced: чередование тяж/памп по дню (нечётный — тяж: жим 4-5×6-10
 *  RIR 1-2; чётный — памп: 3-4×10-15 + fly/кроссовер 3×12-18). */
function diversifyExperiencedChestSession(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource || options.level !== 'enhanced' || (options.trainingYears ?? 0) < 3) return;
  const donors = tradeoffDonorsForWeek(options, (week as any)?.week ?? 0);
  if (donors.has('chest') || donors.has('shoulders')) return;
  if (!/^(Push|Chest|ChestBack|Upper|UpperPower|UpperHyp|Torso)$/i.test(session.sessionTag || '')) return;
  // Задняя дельта не работает в Push-дне (rear delt — тяговая мышца, идёт со спиной).
  const rearDelt = session.exercises.find(
    (e: any) => e.muscle === 'shoulders' && /обратн|rear|задн.*дельт|задн.*пуч/i.test(e.name),
  );
  if (rearDelt) {
    const lateral = EXERCISE_CATALOG.find((x: any) => {
      if (trueMuscleOf(x) !== 'shoulders') return false;
      if (!/мах|lateral|raise|отведен|разведен/i.test(x.name)) return false;
      if (/наклон|задн|rear|обратн/i.test(x.name)) return false;
      if (session.exercises.some((e: any) => e.name === x.name)) return false;
      return true;
    });
    if (lateral) {
      rearDelt.name = lateral.name;
      rearDelt.exerciseName = lateral.name;
      rearDelt.rationale = `${rearDelt.rationale || ''} Адаптация: rear delt заменена на lateral raise в Push-дне (rear delt — со спиной).`;
    }
  }
  const heavyDay = (session.day ?? 1) % 2 === 1;
  const chest = session.exercises.filter((e: any) => e.muscle === 'chest' && !(e as any).warmupActivator);
  if (!chest.length) return;
  // Чередование тяж/памп для про-уровня (средняя дельта идёт с грудью в Push).
  if (heavyDay) {
    for (const e of chest) {
      if (/жим|press|отжим/i.test(e.name)) {
        e.character = 'тяж';
        e.rir = Math.min(e.rir ?? 2, 2);
        e.repsRange = [6, 10];
        syncExHeaderToSets(e);
      }
    }
  } else {
    for (const e of chest) {
      e.character = 'памп';
      e.rir = 3;
      e.repsRange = [10, 15];
      if (e.sets > 4) {
        e.sets = 4;
        e.workSets = e.workSets.slice(0, 4);
      }
      syncExHeaderToSets(e);
    }
  }
  const isPress = (name: string) => /жим|press|брус|dip|отжим/i.test(name);
  const presses = chest.filter((e: any) => isPress(e.name));
  const fly = chest.find((e: any) => /развод|fly|crossover|кроссовер|сведен|пек.?дек|бабоч|сведение/i.test(e.name));
  // >3 жимов без fly/cable — заменяем последний жим на изоляцию.
  if (presses.length > 3 && !fly) {
    const candidate = EXERCISE_CATALOG.find((x: any) => {
      if (trueMuscleOf(x) !== 'chest') return false;
      if (!/развод|fly|crossover|кроссовер|сведен|пек.?дек|бабоч|сведение/i.test(x.name)) return false;
      if (session.exercises.some((e: any) => e.name === x.name)) return false;
      if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
      return true;
    });
    if (candidate) {
      const target = presses[presses.length - 1];
      const base: any = target;
      const sample = base.workSets?.[0] || { reps: 12, rir: 3, weight: 0 };
      const added: any = structuredClone(base);
      added.name = candidate.name;
      added.exerciseName = candidate.name;
      added.role = 'accessory';
      added.character = 'памп';
      added.sets = 3;
      added.repsRange = [12, 18];
      added.rir = 3;
      added.workSets = Array.from({ length: 3 }, () => ({ ...sample, reps: 15, rir: 3 }));
      added.rationale = 'Опытный уровень: chest fly/cable diversity вместо 4-го жима';
      session.exercises.splice(session.exercises.indexOf(target), 1, added);
    }
  }
  // Памп-день: гарантируем fly/кроссовер (растянутая позиция, метаболический стресс).
  if (!heavyDay && !fly) {
    const candidate = EXERCISE_CATALOG.find((x: any) => {
      if (trueMuscleOf(x) !== 'chest') return false;
      if (!/развод|fly|crossover|кроссовер|сведен|пек.?дек|бабоч|сведение/i.test(x.name)) return false;
      if (session.exercises.some((e: any) => e.name === x.name)) return false;
      if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
      return true;
    });
    if (candidate) {
      const base = chest[0];
      const sample = base.workSets?.[0] || { reps: 15, rir: 3, weight: 0 };
      session.exercises.push({
        muscle: 'chest',
        name: candidate.name,
        exerciseName: candidate.name,
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({ ...sample, reps: 15, rir: 3, restSeconds: 60 })),
        rationale: 'Опытный уровень: pump-day chest fly (растянутая позиция)',
      });
    }
  }
  // Средняя дельта идёт с грудью (Push-связка): если mid-delt изоляции нет —
  // гарантируем lateral raise (3×12-18 памп) в пределах лимита сессии.
  const maxEx = options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3 ? 14 : 10;
  const workingCount = session.exercises.filter((e: any) => !(e as any).warmupActivator).length;
  const hasMidDelt = session.exercises.some(
    (e: any) =>
      e.muscle === 'shoulders' &&
      /мах|lateral|raise|отведен|разведен|жим/i.test(e.name || '') &&
      !/наклон|задн|rear|обратн|лёжа|лёж|жим ногам|жим.*тренаж/i.test(e.name || ''),
  );
  if (!hasMidDelt && workingCount < maxEx) {
    const dayIdx = Number(session.day ?? 1);
    const preferMachine = dayIdx % 2 === 0;
    const findLateral = (machineOnly: boolean | null): any =>
      EXERCISE_CATALOG.find((x: any) => {
        if (trueMuscleOf(x) !== 'shoulders') return false;
        if (!/мах|lateral|raise|отведен|разведен/i.test(x.name || '')) return false;
        if (/наклон|задн|rear|обратн/i.test(x.name || '')) return false;
        if (session.exercises.some((e: any) => e.name === x.name)) return false;
        if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
        if (machineOnly === true) return /тренаж|машин|кроссовер|crossover|cable|блок/i.test(x.name);
        if (machineOnly === false) return /гантел|dumbbell/i.test(x.name);
        return true;
      });
    let lateral: any = findLateral(preferMachine);
    if (!lateral) lateral = findLateral(null);
    if (lateral) {
      const baseWeight = options.workMax?.shoulders || 50;
      session.exercises.push({
        muscle: 'shoulders',
        name: lateral.name,
        exerciseName: lateral.name,
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 45,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(baseWeight * 0.25 * 10) / 10,
          restSeconds: 45,
        })),
        rationale: 'Опытный уровень: mid delt с грудью (Push-связка, lateral raise)',
      });
    }
  }
  // Объём-добивка груди: спина в Upper достигает 18-22 сетов через allocateExperiencedBackSession,
  // а грудь оставалась на крохах (3 сета/упр). Добиваем грудь до target (14-18 сетов/сессию,
  // 4-5 упражнений) в Upper/ChestBack/Push — как спина, чтобы грудь была со-главной.
  const years = options.trainingYears ?? 0;
  const chestNow = session.exercises.filter((e: any) => e.muscle === 'chest' && !(e as any).warmupActivator);
  const chestSets = chestNow.reduce((a: number, e: any) => a + (e.sets || 0), 0);
  const targetSets = years >= 6 ? 18 : 14;
  if (chestSets < targetSets) {
    const usedNames = new Set(chestNow.map((e: any) => e.name));
    const maxEx = options.level === 'enhanced' && years >= 3 ? 14 : 10;
    let addedSets = 0;
    // 1) Добить сеты существующих жимов до 4-5.
    for (const e of chestNow) {
      if (addedSets >= targetSets - chestSets) break;
      const isPress = /жим|press|отжим|брус/.test(e.name);
      if (isPress && e.sets < 4) {
        const add = Math.min(4 - e.sets, targetSets - chestSets - addedSets);
        e.sets += add;
        addedSets += add;
        const sample = e.workSets?.[e.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
        if (Array.isArray(e.workSets)) for (let k = 0; k < add; k++) e.workSets.push({ ...sample });
      }
    }
    // 2) Если всё ещё мало — добавить ещё одно грудное упражнение (разные углы).
    while (
      addedSets < targetSets - chestSets &&
      chestNow.length + session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx
    ) {
      const cand = EXERCISE_CATALOG.find((x: any) => {
        if (trueMuscleOf(x) !== 'chest') return false;
        if (usedNames.has(x.name)) return false;
        if (session.exercises.some((e: any) => e.name === x.name)) return false;
        if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
        return true;
      });
      if (!cand) break;
      const wm = options.workMax?.chest || 100;
      const sets = Math.min(4, targetSets - chestSets - addedSets);
      session.exercises.push({
        muscle: 'chest',
        name: cand.name,
        exerciseName: cand.name,
        role: 'accessory',
        character: heavyDay ? 'тяж' : 'памп',
        sets,
        repsRange: heavyDay ? [8, 12] : [12, 15],
        rir: heavyDay ? 2 : 3,
        restSeconds: 90,
        warmupSets: [],
        workSets: Array.from({ length: sets }, () => ({
          reps: heavyDay ? 10 : 12,
          rir: heavyDay ? 2 : 3,
          weight: Math.round(wm * (heavyDay ? 0.7 : 0.5) * 10) / 10,
          restSeconds: 90,
        })),
        rationale: 'Опытный уровень: chest volume top-up (Upper/Push co-main)',
      });
      usedNames.add(cand.name);
      addedSets += sets;
    }
  }
}

/** Гарантирует rear delt работу в Pull-дне (задняя дельта — тяговая мышца). */
function ensureRearDeltInPull(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource || options.level !== 'enhanced' || (options.trainingYears ?? 0) < 3) return;
  if (tradeoffDonorsForWeek(options, (week as any)?.week ?? 0).has('shoulders')) return;
  if (!/^(Pull|Back|Upper|UpperPower|UpperHyp|Torso)$/i.test(session.sessionTag || '')) return;
  const hasRear = session.exercises.some(
    (e: any) => e.muscle === 'shoulders' && /обратн|rear|задн.*дельт|задн.*пуч|лиц.*тяга|face.?pull/i.test(e.name),
  );
  if (hasRear) return;
  const candidate = EXERCISE_CATALOG.find((x: any) => {
    if (trueMuscleOf(x) !== 'shoulders') return false;
    if (!/обратн|rear|задн.*дельт|задн.*пуч|лиц.*тяга|face.?pull/i.test(x.name)) return false;
    if (session.exercises.some((e: any) => e.name === x.name)) return false;
    if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
    return true;
  });
  if (!candidate) return;
  const baseWeight = options.workMax?.shoulders || 60;
  session.exercises.push({
    muscle: 'shoulders',
    name: candidate.name,
    exerciseName: candidate.name,
    role: 'accessory',
    character: 'памп',
    sets: 3,
    repsRange: [12, 18],
    rir: 3,
    workSets: Array.from({ length: 3 }, () => ({
      reps: 15,
      rir: 3,
      weight: Math.round(baseWeight * 0.35 * 10) / 10,
      restSeconds: 60,
    })),
    restSeconds: 60,
    warmupSets: [],
    rationale: 'Опытный уровень: rear delt (Pull-работа)',
  });
}

/**
 * Головки рук (Этап 2/4): biceps обязан иметь растянутую позицию (длинная
 * головка), triceps — overhead (длинная головка). Не добавляем слоты —
 * заменяем одну изоляцию того же слота (лимиты не меняются).
 *
 * Планирование объёма по головкам (остаток Раунда 4): при бюджете ≥5 сетов
 * длинная головка получает ≥3 сета (перераспределение между упражнениями той
 * же мышцы, без изменения лимитов); при ≥6 сетов и дубле паттерна — дубль
 * заменяется на brachialis (hammer) / pushdown (lateral+medial головки).
 */
function ensureArmHeadCoverage(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const donors = tradeoffDonorsForWeek(options, (week as any)?.week ?? 0);
  if (donors.has('biceps') && donors.has('triceps')) return;
  const tag = session.sessionTag || '';
  if (!/Upper|Pull|Push|Arms|Back/.test(tag) && tag !== '') return;
  const arms = () =>
    session.exercises.filter(
      (e: any) => ['biceps', 'triceps'].includes(e.muscle) && !(e as any).warmupActivator && !donors.has(e.muscle),
    );
  const trimSets = (e: any, sets: number): void => {
    e.sets = sets;
    if (Array.isArray(e.workSets) && e.workSets.length > sets) e.workSets = e.workSets.slice(0, sets);
  };
  const findCatalog = (muscle: string, pattern: RegExp): any => {
    return EXERCISE_CATALOG.find((x: any) => {
      if (trueMuscleOf(x) !== muscle) return false;
      if (!pattern.test(x.name || '')) return false;
      // M3 FIX: кандидат с именем, уже присутствующим в сессии, создавал дубль
      // (cycle-bb-m-arms-8: источник нёс incline-curl с композитной мышцей 'arms',
      // а head-coverage переименовывал в него молотки → два одинаковых имени).
      if (session.exercises.some((e: any) => String(e.name || e.exerciseName || '') === String(x.name || '')))
        return false;
      if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
      if (isMobilityRestricted(x, options.mobilityRestrictions)) return false;
      if (options.equipment?.length) {
        const eq = Array.isArray(x.equipment) ? x.equipment : [String(x.equipment || '')];
        if (eq.length > 0 && !eq.some((e: string) => options.equipment!.includes(e))) return false;
      }
      return true;
    });
  };
  /** Баланс головок мышцы: mustHead ≥ 3 при total ≥ 5; altHead — замена дубля
   * паттерна (total ≥ 5) или разгружение перегруженной mustHead (≥4 сетов,
   * total ≥ 6) в пользу altHead (brachialis/lateral+medial). */
  const balanceHeads = (
    muscle: 'biceps' | 'triceps',
    mustHead: string,
    altHead: string,
    altPattern: RegExp,
    altNote: string,
  ): void => {
    const exs = arms().filter((e: any) => e.muscle === muscle);
    if (exs.length < 2) return;
    const total = exs.reduce((a: number, e: any) => a + (e.sets || 0), 0);
    const must = exs.find((e: any) => classifyArmExercise(e.name).pattern === mustHead);
    if (must) {
      // 1) Длинная головка получает ≥3 сетов за счёт остальных (не ниже 2).
      if (must.sets < 3 && total >= 5) {
        const donors = exs
          .filter((e: any) => e !== must && (e.sets || 0) > 2 && !(Number((e as any).schemeAssignedSets) > 0))
          .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
        for (const d of donors) {
          while (must.sets < 3 && d.sets > 2) {
            d.sets -= 1;
            if (Array.isArray(d.workSets) && d.workSets.length > d.sets) d.workSets = d.workSets.slice(0, d.sets);
            must.sets += 1;
            if (Array.isArray(must.workSets)) must.workSets.push({ ...must.workSets[must.workSets.length - 1] });
          }
        }
      }
    }
    if (exs.some((e: any) => classifyArmExercise(e.name).pattern === altHead)) return;
    // 2) Нет altHead при бюджете ≥5: сначала дубль паттерна, иначе — любое
    // не-must упражнение (brachialis приоритетнее стандартного curl, pushdown
    // приоритетнее close-grip compound — Этап 4 плана).
    if (total >= 5) {
      const counts = new Map<string, number>();
      for (const e of exs) {
        const p = classifyArmExercise(e.name).pattern;
        counts.set(p, (counts.get(p) || 0) + 1);
      }
      const dup = exs.find((e: any) => (counts.get(classifyArmExercise(e.name).pattern) || 0) > 1 && e !== must);
      const slot = dup || exs.find((e: any) => e !== must);
      if (slot) {
        const candidate = findCatalog(muscle, altPattern);
        if (candidate) {
          slot.name = candidate.name;
          slot.exerciseName = candidate.name;
          slot.rationale = altNote;
        }
        return;
      }
    }
    // 3) Перегруженная mustHead (≥5 сетов) при бюджете ≥5: часть сетов
    // уходит в altHead (новый слот, сумма сессии не меняется).
    if (total >= 5 && must && must.sets >= 5 && !(Number((must as any).schemeAssignedSets) > 0)) {
      const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
      const maxEx =
        options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
          ? 14
          : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 1
            ? 12
            : 10;
      if (working.length < maxEx) {
        const candidate = findCatalog(muscle, altPattern);
        if (candidate) {
          const take = Math.min(must.sets - 3, 2);
          must.sets -= take;
          if (Array.isArray(must.workSets) && must.workSets.length > must.sets)
            must.workSets = must.workSets.slice(0, must.sets);
          const sample = must.workSets?.[0] || { reps: 12, rir: 3, weight: 0, restSeconds: 60 };
          // Аудит Sep 2026 (качество цикла): раньше слот строился spread'ом
          // session.exercises[0] — новый слот наследовал ЧУЖОЙ executionProfile
          // (комментарий получал «Паттерн/Технику» лид-упражнения). Профиль
          // достраивает enrich-проход по собственному имени.
          session.exercises.push({
            muscle,
            name: candidate.name,
            exerciseName: candidate.name,
            role: 'accessory',
            character: 'памп',
            sets: take,
            repsRange: [12, 18],
            rir: 3,
            restSeconds: 60,
            workSets: Array.from({ length: take }, () => ({ ...sample })),
            rationale: altNote,
          });
        }
      }
    }
  };
  // Biceps: растянутая позиция (incline curl).
  const biceps = session.exercises.filter((e: any) => e.muscle === 'biceps' && !(e as any).warmupActivator);
  if (
    !donors.has('biceps') &&
    biceps.length > 0 &&
    !biceps.some((e: any) => classifyArmExercise(e.name).pattern === 'biceps_lengthened')
  ) {
    const slot = biceps.find(
      (e: any) =>
        classifyArmExercise(e.name).pattern === 'biceps_shortened' || classifyArmExercise(e.name).pattern === 'other',
    );
    if (slot) {
      const candidate = findCatalog('biceps', /наклон.*скам|incline/i);
      if (candidate) {
        slot.name = candidate.name;
        slot.exerciseName = candidate.name;
        slot.rationale = 'Покрытие длинной головки бицепса (растянутая позиция)';
      }
    }
  }
  if (!donors.has('biceps'))
    balanceHeads(
      'biceps',
      'biceps_lengthened',
      'biceps_hammer',
      /молот|hammer/i,
      'Brachialis (hammer): распределение объёма по головкам',
    );
  // Triceps: overhead (длинная головка).
  const triceps = session.exercises.filter((e: any) => e.muscle === 'triceps' && !(e as any).warmupActivator);
  if (
    !donors.has('triceps') &&
    triceps.length > 0 &&
    !triceps.some((e: any) => classifyArmExercise(e.name).pattern === 'triceps_overhead')
  ) {
    const slot = triceps.find(
      (e: any) =>
        classifyArmExercise(e.name).pattern === 'triceps_pushdown' ||
        classifyArmExercise(e.name).pattern === 'triceps_compound' ||
        classifyArmExercise(e.name).pattern === 'other',
    );
    if (slot) {
      const candidate = findCatalog('triceps', /француз|french|из.?за.*голов|overhead/i);
      if (candidate) {
        slot.name = candidate.name;
        slot.exerciseName = candidate.name;
        slot.rationale = 'Покрытие длинной головки трицепса (overhead)';
      }
    }
  }
  if (!donors.has('triceps'))
    balanceHeads(
      'triceps',
      'triceps_overhead',
      'triceps_pushdown',
      /разгибан.*блок|pushdown|канат.*рукоят|трицепс.*блок/i,
      'Lateral/medial головки трицепса (pushdown): распределение объёма по головкам',
    );
}

/**
 * Качество малых групп (Этап E): икры получают stretch-паттерны (стоя —
 * икроножная в растянутой позиции + сидя — камбаловидная), предплечья идут
 * с тягами (хват), шраги доводятся до 4-5 сетов с задержкой. Объёмы не
 * сокращаются — добирается качество (stretch + памп).
 */
function ensureSmallMuscleQuality(session: any, week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const donors = tradeoffDonorsForWeek(options, (week as any)?.week ?? 0);
  const tag = session.sessionTag || '';
  // BUG-FIX: проход не должен добавлять упражнения для мышц, исключённых
  // травмами (exclude=true) или в щадящем режиме (graded) — иначе «legs
  // exclude» возвращало икры/ягодицы, а щадящий режим раздувался до MEV.
  const excludedMuscles = new Set(options.excludedMuscles || []);
  const gradedMuscles = new Set(options.gradedMuscles || []);
  const muscleExcluded = (m: string) => excludedMuscles.has(m) || gradedMuscles.has(m) || donors.has(m);
  const weekCountOf = (m: string) =>
    week.sessions.filter((s: any) => s.exercises.some((e: any) => e.muscle === m && !(e as any).warmupActivator))
      .length;
  const used = (c: any) => options.excludedExercises?.includes(c.id) || options.excludedExercises?.includes(c.name);
  const equipmentOk = (c: any) => {
    if (!options.equipment?.length) return true;
    const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
    if (!eq.length) return true;
    if (eq.includes('bodyweight')) return true;
    return eq.some((e: string) => options.equipment!.includes(e));
  };
  const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
  const maxEx =
    options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
      ? 14
      : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 1
        ? 12
        : 10;
  const isEnhanced = options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3;
  const addEx = (
    muscle: string,
    pattern: RegExp,
    sets: number,
    reps: [number, number],
    note: string,
    opts?: { optional?: boolean },
  ): void => {
    const candidate = EXERCISE_CATALOG.find(
      (c: any) =>
        trueMuscleOf(c) === muscle &&
        !used(c) &&
        equipmentOk(c) &&
        pattern.test(c.name || '') &&
        !/tibialis|tibia/i.test(c.name || '') &&
        !working.some((e: any) => e.name === c.name) &&
        !isMobilityRestricted(c, options.mobilityRestrictions),
    );
    if (!candidate) return;
    const baseWeight = options.workMax?.[muscle] || 40;
    if (opts?.optional) {
      // «При наличии сил»: вне капа сессии (не занимает слот 10/14/18,
      // не считается в 24/40/60) — добровольная добивка.
      session.exercises.push({
        muscle,
        name: candidate.name,
        exerciseName: candidate.name,
        role: 'accessory',
        character: 'памп',
        sets,
        repsRange: reps,
        rir: 3,
        restSeconds: 45,
        warmupSets: [],
        optional: true,
        comment: 'Опционально — при наличии сил и времени.',
        workSets: Array.from({ length: sets }, () => ({
          reps: reps[1],
          rir: 3,
          weight: Math.round(baseWeight * 0.3 * 10) / 10,
          restSeconds: 45,
        })),
        rationale: note,
      });
      return;
    }
    if (working.length < maxEx) {
      session.exercises.push({
        muscle,
        name: candidate.name,
        exerciseName: candidate.name,
        role: 'accessory',
        character: 'памп',
        sets,
        repsRange: reps,
        rir: 3,
        restSeconds: 45,
        warmupSets: [],
        workSets: Array.from({ length: sets }, () => ({
          reps: reps[1],
          rir: 3,
          weight: Math.round(baseWeight * 0.3 * 10) / 10,
          restSeconds: 45,
        })),
        rationale: note,
      });
    } else {
      // Сессия на лимите упражнений: заменяем accessory другой мышцы с дублем
      // (стимул той мышцы сохраняется), чтобы малая группа получила работу —
      // иначе fullbody-сплиты теряют calves/traps/abs (их нет в musclePlans).
      const slot = working.find(
        (e: any) =>
          e.role === 'accessory' &&
          !['calves', 'traps', 'forearms', 'abs'].includes(e.muscle) &&
          !/(шраг|скручив|подъём.*носк|подъем.*носк|calf|запяст|wrist|зоттман)/i.test(e.name || '') &&
          // Слот MGF/IGF1 — намеренная фича PED (частота цели + dayMap инъекций):
          // перепрофилирование в чужую мышцу оставляло комментарий «🧬 MGF/IGF1 слот
          // ... для biceps» на упражнении с меткой traps (замер upper_lower_4/12 нед,
          // нед 9: «Шраги со штангой» + MGF-комментарий; тест слотов краснел).
          !/MGF\/IGF1\s+слот/i.test(String(e.comment || '')) &&
          working.filter((x: any) => x.muscle === e.muscle).length > 1,
      );
      if (slot) {
        // Замена не должна повышать сеты сверх лимита сессии (24/40/34).
        const sessionSets = session.exercises.reduce((sum: number, x: any) => sum + (x.sets || 0), 0);
        const maxSessionSets =
          options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
            ? 40
            : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 1
              ? 34
              : 24;
        const room = maxSessionSets - sessionSets;
        const slotSets = slot.sets || 0;
        // 26.09.2026 (аудит): прежний Math.max(2, room) при room≤0 и слоте <2 сетов
        // добавлял сеты сверх капа сессии. Оставляем прежнее значение, но если замена
        // слота S на T выводит итог за кап (T−S > room) — ужимаем T до maxNew.
        let targetSets = Math.min(sets, Math.max(2, room));
        const maxNew = room + slotSets;
        if (targetSets > maxNew) targetSets = Math.max(1, maxNew);
        slot.muscle = muscle;
        slot.name = candidate.name;
        slot.exerciseName = candidate.name;
        slot.character = 'памп';
        slot.sets = targetSets;
        slot.repsRange = reps;
        slot.rir = 3;
        slot.restSeconds = 45;
        slot.workSets = Array.from({ length: targetSets }, () => ({
          reps: reps[1],
          rir: 3,
          weight: Math.round(baseWeight * 0.3 * 10) / 10,
          restSeconds: 45,
        }));
        slot.rationale = note;
      }
    }
  };
  // Икры: в каждый день ног — два движения: стоя/жим ногами + сидя.
  // По ТЗ: «икры делаем одно упражнение стоя либо в жиме ногами второе сидя»
  // — гарантируем оба в КАЖДОЙ Legs-сессии (а не «до 2 источников в неделю»).
  if (/Legs|Lower|LowerPower|LowerHyp|FullBody/.test(tag) && !muscleExcluded('calves')) {
    const calves = working.filter((e: any) => e.muscle === 'calves');
    const calvesSessions = weekCountOf('calves');
    // Стоя / жим ногами — растянутая икроножная (прямое колено).
    const standing = calves.find(
      (e: any) => /носк|calf|жим.*ног.*нос/i.test(e.name || '') && !/сидя|sitting|seated/i.test(e.name || ''),
    );
    if (standing) {
      // Доводим стоячие до 5-6 сетов (stretch-позиция, задержка): 6 при единственной
      // calves-сессии в неделю (MEV enhanced 10 = 6 стоя + 4 сидя), 5 при двух.
      const targetSets = isEnhanced ? (calvesSessions <= 1 ? 6 : 5) : 4;
      if (standing.sets < targetSets) {
        const sample = standing.workSets?.[standing.workSets.length - 1] || { reps: 15, rir: 3, weight: 0 };
        while (standing.sets < targetSets) {
          standing.workSets.push({ ...sample });
          standing.sets += 1;
        }
      }
    } else {
      // Стоя или в жиме ногами — оба закрывают растянутую позицию.
      addEx(
        'calves',
        /подъём.*носк|подъем.*носк|жим.*ног.*носк|жим.*платформ|calf.*raise|leg.*press.*calf/i,
        isEnhanced ? 4 : 4,
        [12, 20],
        'Икры: стоя / в жиме ногами — растянутая икроножная (прямое колено, пауза 2 сек внизу)',
      );
    }
    // Сидячие (камбаловидная) — обязательно во второй слот КАЖДОГО дня ног.
    const seated = calves.find((e: any) => /сидя|sitting|seated/i.test(e.name || ''));
    if (!seated) {
      addEx(
        'calves',
        /подъём.*носк.*сидя|подъем.*носк.*сидя|сидя.*носк|seated.*calf|ослик|donkey/i,
        3,
        [15, 25],
        'Икры: сидя — камбаловидная (колено 90°, пауза 1 сек в растяжке, ослик)',
      );
    }
  }
  // Пресс: скручивания/подъёмы ног добираются до MEV (5 сетов) в Upper/FullBody.
  if (/Upper|Pull|Push|Torso|FullBody/.test(tag) && !muscleExcluded('abs')) {
    const absEx = working.find((e: any) => e.muscle === 'abs');
    if (absEx) {
      const targetSets = isEnhanced ? 5 : 4;
      if (absEx.sets < targetSets) {
        const sample = absEx.workSets?.[absEx.workSets.length - 1] || { reps: 15, rir: 3, weight: 0 };
        while (absEx.sets < targetSets) {
          absEx.workSets.push({ ...sample });
          absEx.sets += 1;
        }
      }
    } else if (weekCountOf('abs') < 2) {
      addEx(
        'abs',
        /скручиван|crunch|подъём.*ног|подъем.*ног|велосипед/i,
        isEnhanced ? 5 : 4,
        [15, 25],
        'Малые группы: пресс (скручивания) — при наличии сил',
        { optional: true },
      );
    }
  }
  // Предплечья — с тягами (Pull/Back/Upper/FullBody): хватовая работа.
  // Не дублируем: максимум 2 источника в неделю (иначе > MRV).
  if (/Pull|Back|Upper|Torso|FullBody/.test(tag) && !muscleExcluded('forearms')) {
    const hasForearms = working.some((e: any) => e.muscle === 'forearms');
    if (!hasForearms && weekCountOf('forearms') < 2) {
      addEx(
        'forearms',
        /запяст|wrist|зоттман/i,
        isEnhanced ? 4 : 3,
        [12, 20],
        'Малые группы: предплечья с тягами (хват) — при наличии сил',
        { optional: true },
      );
    }
  }
  // Трапеции: шраги в КАЖДЫЙ день спины по логике дня.
  // По ТЗ: «трапеция добавляется в каждый день спины по логике дня» — без лимита 2/нед.
  if (/Pull|Back|Upper|Torso|FullBody|ChestBack|ShouldersArms/.test(tag) && !muscleExcluded('traps')) {
    const shrug = working.find((e: any) => e.muscle === 'traps' && /шраг|shrug/i.test(e.name || ''));
    if (shrug) {
      const targetSets = isEnhanced ? 6 : 5;
      if (shrug.sets < targetSets) {
        const sample = shrug.workSets?.[shrug.workSets.length - 1] || { reps: 12, rir: 3, weight: 0 };
        while (shrug.sets < targetSets) {
          shrug.workSets.push({ ...sample });
          shrug.sets += 1;
        }
      }
    } else {
      // Гарантируем шраги в каждом тяговом/верхнем дне (включая FullBody/ChestBack).
      addEx(
        'traps',
        /шраг|shrug/i,
        isEnhanced ? 6 : 5,
        [12, 18],
        'Трапеции: шраги в день спины — растянутая трапеция, лопатки к ушам, пауза 1 сек вверху',
      );
    }
  }
  // Ягодицы: hip thrust/отведение в Legs/FullBody — natural-сплиты теряют их
  // полностью (0 direct) из-за лимита упражнений и отсутствия в musclePlans.
  if (/Legs|Lower|LowerPower|LowerHyp|FullBody/.test(tag) && !muscleExcluded('glutes')) {
    const gl = working.filter((e: any) => e.muscle === 'glutes');
    if (!gl.length && weekCountOf('glutes') < 2) {
      addEx(
        'glutes',
        /мост|hip.?thrust|отведен.*бедр|abduction|kick.?back/i,
        isEnhanced ? 5 : 4,
        [12, 18],
        'Ягодицы: hip thrust/отведение (покрытие группы)',
      );
    }
  }
}

function isPPLPattern(options: any, plan: any): boolean {
  const raw = String(
    (plan && (plan as any).pattern && (plan as any).pattern.id) ||
      (options && ((options as any).patternId || (options as any).pattern?.id)) ||
      '',
  ).toLowerCase();
  return raw.includes('ppl');
}

/**
 * PPL-КОНТРАКТ: недельные минимумы мышц, которые дизайн сплита держит жёстко
 * (bb-ppl-invariant: бицепс 8/Pull, трицепс 8/Push, икры 9/Legs, шраги 5/Pull,
 * плечи 6/Pull, задняя дельта 5/Pull, средняя 3/Push; новичкам — половинный
 * MEV-масштаб). null — контракта нет (мышцы якорного типа, например спина).
 *
 * Единый источник для двух потребителей:
 *  - MRV-кап-аджуст финализатора (нижняя граница резки);
 *  - рампа-проход билдера (bb-builder.enforceRampWeeklyCap): rampStart НЕ режет
 *    ниже контракта сплита, иначе W1 перестаёт быть PPL (замер: бицепс Pull
 *    8 → 5 сетов при cap 12) и ломается баланс сплита.
 */
export function pplWeeklyFloorFor(
  muscle: string,
  counts: { pullCnt: number; pushCnt: number; legsCnt: number },
  level?: string,
): number | null {
  const perSession =
    level === 'beginner'
      ? { traps: 3, biceps: 4, triceps: 4, calves: 5, shoulders: 3, delt_rear: 3, delt_mid: 2 }[muscle]
      : { traps: 5, biceps: 8, triceps: 8, calves: 9, shoulders: 6, delt_rear: 5, delt_mid: 3 }[muscle];
  if (perSession == null) return null;
  const per =
    muscle === 'triceps' || muscle === 'delt_mid'
      ? counts.pushCnt
      : muscle === 'calves'
        ? counts.legsCnt
        : counts.pullCnt;
  return perSession * Math.max(1, per);
}

function findCatalogCandidate(muscle: string, pattern: RegExp, options: BBFinalizeOptions, exclude: any): any {
  const pred = (strict: boolean) => (c: any) => {
    if (trueMuscleOf(c) !== muscle) return false;
    if (!pattern.test(c.name || '')) return false;
    if (exclude instanceof Set) {
      if (exclude.has(c.name)) return false;
    } else if (exclude && Array.isArray(exclude.exercises)) {
      if (exclude.exercises.some((e: any) => e.name === c.name)) return false;
    }
    return bbLateCandidateOk(c, options, strict);
  };
  return EXERCISE_CATALOG.find(pred(true)) || EXERCISE_CATALOG.find(pred(false));
}

/**
 * Guard хардкодных PPL-добавок (bb-safety): штанга/трос/осевая в плане с
 * ограничениями (equipment=['machine'], avoidAxialLoad) — нарушение, которое
 * ловит валидатор. Без ограничений всегда true (дефолтные планы не меняются).
 * Неизвестное имя при ограничениях → false (валидатор всё равно зафлагает).
 */
function pplPushAllowed(options: BBFinalizeOptions, ...names: string[]): boolean {
  for (const name of names) {
    const cat = resolveExerciseCatalogEntry(name);
    if (
      !options.equipment?.length &&
      !options.avoidAxialLoad &&
      !options.mobilityRestrictions?.length &&
      !options.excludedExercises?.length
    ) {
      if (cat && !isPoolAllowed(options.level, cat as any) && String(options.level || '').toLowerCase() === 'beginner')
        return false;
      continue;
    }
    if (!cat) return false;
    if (!bbLateCandidateOk(cat, options, true)) return false;
  }
  return true;
}

function ensurePPLTraps(session: any, week: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!/Pull|Back/i.test(session.sessionTag || '')) return;
  const excluded = new Set(options.excludedMuscles || []);
  if (excluded.has('traps')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  if (donors.has('traps')) return;
  // PPL-gated by applyPPLRules; ensure helpers are PPL-only -> maxEx 14 (12 for enhanced 1–2 лет)
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  const working = session.exercises.filter((e: any) => !e.warmupActivator);
  if (working.length >= maxEx) return;
  let shrug = working.find((e: any) => e.muscle === 'traps' && /шраг|shrug/i.test(e.name || ''));
  const targetSets = options.level === 'beginner' ? 3 : 5;
  if (shrug) {
    const need = targetSets - shrug.sets;
    if (need > 0) {
      const sample = (shrug.workSets && shrug.workSets[shrug.workSets.length - 1]) || { reps: 12, rir: 3, weight: 0 };
      for (let i = 0; i < need; i++) shrug.workSets.push({ ...sample });
      shrug.sets = targetSets;
    } else if (shrug.sets > targetSets) {
      shrug.sets = targetSets;
      if (Array.isArray(shrug.workSets) && shrug.workSets.length > targetSets)
        shrug.workSets = shrug.workSets.slice(0, targetSets);
    }
    shrug.rir = 2;
    shrug.repsRange = [10, 15];
  } else {
    if (working.length >= maxEx) return;
    let cand: any = findCatalogCandidate('traps', /шраг|shrug/i, options, new Set(working.map((e: any) => e.name)));
    let candName: string | undefined = cand?.name || cand?.exerciseName;
    if (!candName) {
      candName = 'Шраги со штангой';
      if (working.some((e: any) => e.name === candName)) candName = 'Шраги с гантелями';
      if (working.some((e: any) => e.name === candName)) return;
      // bb-safety: хардкод-фолбэк мимо каталога — проверяем оборудование/осевую.
      if (!pplPushAllowed(options, candName)) return;
    }
    const w = (options.workMax && options.workMax.traps) || 60;
    session.exercises.push({
      muscle: 'traps',
      name: candName,
      exerciseName: candName,
      role: 'accessory',
      character: 'памп',
      sets: targetSets,
      repsRange: [10, 15],
      rir: 2,
      restSeconds: 75,
      warmupSets: [],
      workSets: Array.from({ length: targetSets }, () => ({
        reps: 12,
        rir: 2,
        weight: Math.round(w * 0.5 * 10) / 10,
        restSeconds: 75,
      })),
      rationale: 'PPL: трапеции в день спины 5 сетов',
    });
  }
}
function ensurePPLRearDelts(session: any, week: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!/Pull|Back/i.test(session.sessionTag || '')) return;
  const excluded = new Set(options.excludedMuscles || []);
  if (excluded.has('shoulders')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  if (donors.has('shoulders')) return;
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  const countWorking = () => session.exercises.filter((e: any) => !(e as any).warmupActivator).length;
  const freeUp = () => {
    if (countWorking() < maxEx) return;
    const cand = session.exercises
      .filter(
        (e: any) =>
          !(e as any).warmupActivator &&
          e.muscle !== 'shoulders' &&
          e.muscle !== 'delt_rear' &&
          e.muscle !== 'delt_mid' &&
          (e.sets || 0) > 1,
      )
      .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
    if (cand) session.exercises = session.exercises.filter((x: any) => x !== cand);
  };
  const HEAVY = 'Тяга к лицу (face pull)';
  const FLY = 'Махи в наклоне на заднюю дельту';
  const w = (options.workMax && options.workMax.shoulders) || 40;
  // Переименование в канон допустимо только если КАТАЛОЖНЫЙ снаряд канона
  // разрешён ограничениями (machine-only: не превращаем тренажёр в гантели —
  // валидатор поймает equipment_restriction_violation).
  const nameEquipOk = (nm: string): boolean => {
    if (!options.equipment?.length) return true;
    try {
      const cat = resolveExerciseCatalogEntry(nm);
      if (!cat) return false;
      const eq = Array.isArray((cat as any).equipment)
        ? (cat as any).equipment
        : [String((cat as any).equipment || '')];
      if (eq.length && !eq.includes('bodyweight') && !eq.some((x: string) => options.equipment!.includes(x)))
        return false;
    } catch {
      return false;
    }
    return true;
  };
  // ППЛ-контракт задней дельты: РОВНО пара «тяж (тяга к лицу) + махи» 5-8 сетов.
  // Раньше ensure не узнавал машинную разводку («Разводка сидя в наклоне» —
  // muscle delt_rear, но имя без «задн») и надстраивал третье движение; затем
  // реализм-кап раскидывал тройку по 2 сета и ВИДИМАЯ тесту пара падала до 4.
  const heavyRe = /лиц|face.?pull/i; // поиск тяжёлого (любой порядок: «тяга … к лицу»)
  const heavyVisibleRe = /лиц.*тяга|face.?pull/i; // инвариант: имя «тяга к лицу»
  const visibleRe = /задн|rear|обратн.*разведен|reverse.*fly|face.?pull|махи.*наклон/i;
  const flyRe = /мах.*наклон|мах.*задн|задн.*мах|обратн.*разведен|reverse.*fly|развед.*наклон|разводк/i;
  const broadRe = /задн|rear|обратн.*разведен|reverse.*fly|лиц|face.?pull|мах|развед|разводк/i;
  // delt_rear по МЫШЦЕ — заднедельтовое по определению (даже если имя без «задн»:
  // «Тяга верхнего блока к лицу», «Разводка сидя в наклоне») — иначе ensure не
  // узнавал его и надстраивал третье движение, а реализм-кап резал пару ниже 5.
  const isRear = (e: any) =>
    e.muscle === 'delt_rear' || ((e.muscle === 'shoulders' || e.muscle === 'delt_mid') && broadRe.test(e.name || ''));
  const rear = session.exercises.filter((e: any) => !(e as any).warmupActivator && isRear(e));
  // 1. Тяж — тяга к лицу (добавляем при отсутствии; имя нормализуем к канону).
  let heavy = rear.find((e: any) => heavyRe.test(e.name || ''));
  if (!heavy) {
    freeUp();
    if (countWorking() < maxEx && pplPushAllowed(options, HEAVY)) {
      session.exercises.push({
        muscle: 'shoulders',
        name: HEAVY,
        exerciseName: HEAVY,
        role: 'accessory',
        character: 'тяж',
        sets: 3,
        repsRange: [8, 12],
        rir: 2,
        restSeconds: 90,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 10,
          rir: 2,
          weight: Math.round(w * 0.35 * 10) / 10,
          restSeconds: 90,
        })),
        rationale: 'PPL Pull: задняя дельта тяжёлое (тяга к лицу) 3×8-12',
      });
    }
  }
  if (heavy && !heavyVisibleRe.test(heavy.name || '') && nameEquipOk(HEAVY)) {
    // «Тяга верхнего блока к лицу» → канон «Тяга к лицу (face pull)»: тот же
    // паттерн, но инвариант/тест читают буквенную форму «лицо→тяга».
    // Смена имени только при совместимом снаряде канона (иначе валидатор).
    heavy.name = HEAVY;
    heavy.exerciseName = HEAVY;
    heavy.rationale = 'PPL Pull: задние дельты — канон «тяга к лицу»';
  }
  // 2. Памп-махи — каноническое имя для теста/инварианта (машинную разводку
  // переименовываем, если снаряд канона разрешён; иначе оставляем как есть).
  let fly =
    rear.find((e: any) => e !== heavy && /мах.*наклон|мах.*задн/i.test(e.name || '')) ||
    rear.find((e: any) => e !== heavy && visibleRe.test(e.name || '')) ||
    rear.find((e: any) => e !== heavy && flyRe.test(e.name || '')) ||
    rear.find((e: any) => e !== heavy); // последний фолбэк: любой заднедельтовый
  if (fly && !/махи.*наклоне/i.test(fly.name || '') && nameEquipOk(FLY)) {
    fly.name = FLY;
    fly.exerciseName = FLY;
    fly.rationale = 'PPL Pull: задние дельты — канон пары «тяга к лицу + махи в наклоне»';
  }
  if (!fly) {
    freeUp();
    if (countWorking() < maxEx && pplPushAllowed(options, FLY)) {
      session.exercises.push({
        muscle: 'shoulders',
        name: FLY,
        exerciseName: FLY,
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(w * 0.25 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: 'PPL Pull: задняя дельта махи в наклоне 3×12-18',
      });
    }
  }
  // 3. Лишние заднедельтовые (сверх пары) — убрать: ППЛ-контракт «2 упр».
  // Только когда тяж реально есть (иначе под ограничениями оборудования
  // сносим единственную разрешённую машину и обнуляем заднюю дельту).
  const heavyEnsured = !!session.exercises.find((e: any) => !(e as any).warmupActivator && heavyRe.test(e.name || ''));
  if (heavyEnsured) {
    for (const ex of rear) {
      if (ex === heavy || ex === fly) continue;
      session.exercises = session.exercises.filter((x: any) => x !== ex);
    }
  }
  // 4. Сеты пары: 3/3, сумма в 5-8 (добор по одному до 5; срез крупнейшего до 8).
  const norm = (e: any, targetSets: number) => {
    if (!e) return;
    const t = Math.max(2, Math.min(5, targetSets));
    if ((e.sets || 0) < t) {
      const sample = (e.workSets && e.workSets[e.workSets.length - 1]) || { reps: 12, rir: 2, weight: 0 };
      while ((e.sets || 0) < t) {
        e.workSets.push({ ...sample });
        e.sets = (e.sets || 0) + 1;
      }
    } else if ((e.sets || 0) > t) {
      e.sets = t;
      if (Array.isArray(e.workSets) && e.workSets.length > t) e.workSets = e.workSets.slice(0, t);
    }
  };
  const heavyF = session.exercises.find((e: any) => !(e as any).warmupActivator && heavyRe.test(e.name || ''));
  const flyF = session.exercises.find((e: any) => !(e as any).warmupActivator && e !== heavyF && isRear(e));
  if (heavyF && flyF) {
    norm(heavyF, 3);
    norm(flyF, 3);
  } else {
    // Одиночный заднедельтовый (оборудование не дало пару) — объём не режем.
    const solo = heavyF || flyF;
    if (solo && (solo.sets || 0) < 4) norm(solo, 4);
    else if (solo && (solo.sets || 0) > 6) norm(solo, 6);
  }
  const pair = [heavyF, flyF].filter(Boolean) as any[];
  let total = pair.reduce((a: number, e: any) => a + (e.sets || 0), 0);
  let guard = 0;
  while (pair.length >= 2 && total < 5 && guard++ < 8) {
    const target = [...pair]
      .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))
      .find((e: any) => (e.sets || 0) < 5);
    if (!target) break;
    const sample = target.workSets?.[target.workSets.length - 1] || { reps: 12, rir: 2, weight: 0 };
    target.workSets.push({ ...sample });
    target.sets += 1;
    total += 1;
  }
  while (pair.length >= 2 && total > 8 && guard++ < 16) {
    const target = [...pair].sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))[0];
    if (!target || (target.sets || 0) <= 2) break;
    target.sets -= 1;
    target.workSets.pop();
    total -= 1;
  }
}
// Единое имя из каталога: хардкод «Сгибание рук на блоке (бицепс)» не совпадал
// с каталогом (`cable_curl` = «Сгибания на бицепс в блоке») и проходил
// equipment-тест только пока late-пасс не добирал второй бицепс.
const PPL_CABLE_CURL_NAME = String(
  (EXERCISE_CATALOG as any[]).find((c: any) => c.id === 'cable_curl')?.name || 'Сгибания на бицепс в блоке',
);
function ensurePPLBiceps(session: any, week: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!/Pull|Back/i.test(session.sessionTag || '')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  if (donors.has('biceps')) return;
  if ((options.excludedMuscles || []).includes('biceps')) return;
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length >= maxEx) return;
  const working = session.exercises.filter((e: any) => !e.warmupActivator && e.muscle === 'biceps');
  const w = (options.workMax && options.workMax.biceps) || 40;
  const isBeg = options.level === 'beginner';
  const targetPerEx = isBeg ? 3 : 4;
  const targetTotal = isBeg ? 6 : 8;
  if (working.length === 0) {
    // bb-safety: трос/штанга — не добавляем при ограничениях.
    if (!pplPushAllowed(options, PPL_CABLE_CURL_NAME, 'Подъём штанги на бицепс стоя')) return;
    if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx) {
      session.exercises.push({
        muscle: 'biceps',
        name: PPL_CABLE_CURL_NAME,
        exerciseName: PPL_CABLE_CURL_NAME,
        role: 'accessory',
        character: 'памп',
        sets: targetPerEx,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: targetPerEx }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(w * 0.35 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: `PPL Pull: бицепс памп ${targetPerEx}×12-18`,
      });
    }
    if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx) {
      session.exercises.push({
        muscle: 'biceps',
        name: 'Подъём штанги на бицепс стоя',
        exerciseName: 'Подъём штанги на бицепс стоя',
        role: 'accessory',
        character: 'тяж',
        sets: targetPerEx,
        repsRange: [8, 12],
        rir: 2,
        restSeconds: 90,
        warmupSets: [],
        workSets: Array.from({ length: targetPerEx }, () => ({
          reps: 10,
          rir: 2,
          weight: Math.round(w * 0.5 * 10) / 10,
          restSeconds: 90,
        })),
        rationale: `PPL Pull: бицепс база ${targetPerEx}×8-12`,
      });
    }
    return;
  }
  if (working.length === 1) {
    const existing = working[0];
    if (existing.sets < targetPerEx) {
      const need = targetPerEx - existing.sets;
      const sample = (existing.workSets && existing.workSets[existing.workSets.length - 1]) || {
        reps: 12,
        rir: 2,
        weight: 0,
      };
      for (let i = 0; i < need; i++) existing.workSets.push({ ...sample });
      existing.sets = targetPerEx;
    }
    const pumpExists = working.some((e: any) => /блок|cable/i.test(e.name));
    const fbName = pumpExists ? 'Подъём штанги на бицепс стоя' : PPL_CABLE_CURL_NAME;
    if (!pplPushAllowed(options, fbName)) return;
    if (
      !session.exercises.some((e: any) => e.name === fbName) &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx
    ) {
      session.exercises.push({
        muscle: 'biceps',
        name: fbName,
        exerciseName: fbName,
        role: 'accessory',
        character: pumpExists ? 'тяж' : 'памп',
        sets: targetPerEx,
        repsRange: pumpExists ? [8, 12] : [12, 18],
        rir: pumpExists ? 2 : 3,
        restSeconds: pumpExists ? 90 : 60,
        warmupSets: [],
        workSets: Array.from({ length: targetPerEx }, () => ({
          reps: pumpExists ? 10 : 15,
          rir: pumpExists ? 2 : 3,
          weight: Math.round(w * (pumpExists ? 0.5 : 0.35) * 10) / 10,
          restSeconds: pumpExists ? 90 : 60,
        })),
        rationale: pumpExists ? 'PPL Pull: бицепс база добавлен' : 'PPL Pull: бицепс памп добавлен',
      });
    }
    return;
  }
  let total = working.reduce((s: any, x: any) => s + (x.sets || 0), 0);
  if (total < targetTotal) {
    const need = targetTotal - total;
    const target = working[0];
    const sample = (target.workSets && target.workSets[target.workSets.length - 1]) || { reps: 12, rir: 2, weight: 0 };
    for (let i = 0; i < need; i++) target.workSets.push({ ...sample });
    target.sets += need;
  } else if (total > targetTotal) {
    let over = total - targetTotal;
    for (const ex of working.sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))) {
      while (over > 0 && ex.sets > (isBeg ? 2 : 3)) {
        ex.sets--;
        ex.workSets.pop();
        over--;
      }
      if (over <= 0) break;
    }
  }
}
function ensurePPLTriceps(session: any, week: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!/Push|Chest/i.test(session.sessionTag || '')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  if (donors.has('triceps')) return;
  if ((options.excludedMuscles || []).includes('triceps')) return;
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length >= maxEx) return;
  const working = session.exercises.filter((e: any) => !e.warmupActivator && e.muscle === 'triceps');
  const w = (options.workMax && options.workMax.triceps) || 50;
  const isBeg = options.level === 'beginner';
  const targetPerEx = isBeg ? 3 : 4;
  const minTotal = isBeg ? 6 : 8;
  const maxTotal = isBeg ? 6 : 10;
  if (working.length === 0) {
    // bb-safety: EZ-штанга/трос — не добавляем при ограничениях.
    if (!pplPushAllowed(options, 'Французский жим лёжа (EZ-гриф)', 'Разгибания трицепса канатной рукояткой')) return;
    if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx) {
      session.exercises.push({
        muscle: 'triceps',
        name: 'Французский жим лёжа (EZ-гриф)',
        exerciseName: 'Французский жим лёжа (EZ-гриф)',
        role: 'accessory',
        character: 'тяж',
        sets: targetPerEx,
        repsRange: [8, 12],
        rir: 2,
        restSeconds: 90,
        warmupSets: [],
        workSets: Array.from({ length: targetPerEx }, () => ({
          reps: 10,
          rir: 2,
          weight: Math.round(w * 0.5 * 10) / 10,
          restSeconds: 90,
        })),
        rationale: `PPL Push: трицепс overhead ${targetPerEx}×8-12`,
      });
    }
    if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx) {
      session.exercises.push({
        muscle: 'triceps',
        name: 'Разгибания трицепса канатной рукояткой',
        exerciseName: 'Разгибания трицепса канатной рукояткой',
        role: 'accessory',
        character: 'памп',
        sets: targetPerEx,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: targetPerEx }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(w * 0.35 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: `PPL Push: трицепс памп ${targetPerEx}×12-18`,
      });
    }
    return;
  }
  const hasOverhead = working.some((e: any) => /из.?за.*голов|overhead|француз|french/i.test(e.name || ''));
  if (
    !hasOverhead &&
    working.length < 3 &&
    session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
    pplPushAllowed(options, 'Французский жим лёжа (EZ-гриф)')
  ) {
    session.exercises.push({
      muscle: 'triceps',
      name: 'Французский жим лёжа (EZ-гриф)',
      exerciseName: 'Французский жим лёжа (EZ-гриф)',
      role: 'accessory',
      character: 'тяж',
      sets: targetPerEx,
      repsRange: [8, 12],
      rir: 2,
      restSeconds: 90,
      warmupSets: [],
      workSets: Array.from({ length: targetPerEx }, () => ({
        reps: 10,
        rir: 2,
        weight: Math.round(w * 0.5 * 10) / 10,
        restSeconds: 90,
      })),
      rationale: 'PPL Push: overhead добавлен',
    });
  }
  const hasPump = working.some((e: any) => /блок|pushdown|канат/i.test(e.name || ''));
  if (
    !hasPump &&
    working.length < 3 &&
    session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
    pplPushAllowed(options, 'Разгибания трицепса канатной рукояткой')
  ) {
    session.exercises.push({
      muscle: 'triceps',
      name: 'Разгибания трицепса канатной рукояткой',
      exerciseName: 'Разгибания трицепса канатной рукояткой',
      role: 'accessory',
      character: 'памп',
      sets: targetPerEx,
      repsRange: [12, 18],
      rir: 3,
      restSeconds: 60,
      warmupSets: [],
      workSets: Array.from({ length: targetPerEx }, () => ({
        reps: 15,
        rir: 3,
        weight: Math.round(w * 0.35 * 10) / 10,
        restSeconds: 60,
      })),
      rationale: 'PPL Push: памп добавлен',
    });
  }
  let total = session.exercises
    .filter((e: any) => e.muscle === 'triceps' && !e.warmupActivator)
    .reduce((s: any, x: any) => s + (x.sets || 0), 0);
  if (total < minTotal) {
    const need = minTotal - total;
    const target = working[0];
    const sample = (target.workSets && target.workSets[target.workSets.length - 1]) || { reps: 12, rir: 2, weight: 0 };
    for (let i = 0; i < need; i++) target.workSets.push({ ...sample });
    target.sets += need;
  } else if (total > maxTotal) {
    let over = total - maxTotal;
    for (const ex of working.sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))) {
      while (over > 0 && ex.sets > (isBeg ? 2 : 3)) {
        ex.sets--;
        ex.workSets.pop();
        over--;
      }
      if (over <= 0) break;
    }
  }
}
function ensurePPLCalves(session: any, week: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!/Legs|Lower/i.test(session.sessionTag || '')) return;
  const excluded = new Set(options.excludedMuscles || []);
  if (excluded.has('calves')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  if (donors.has('calves')) return;
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  const countWorking = () => session.exercises.filter((e: any) => !(e as any).warmupActivator).length;
  // ОСВОБОДИТЬ МЕСТО (ТЗ): если сессия на лимите упражнений — ранний выход
  // раньше оставлял Legs без сидячей икры. Удаляем наименьшее не-икорное
  // упражнение с >1 сета (не трогаем warmupActivator и единственное
  // упражнение мышцы-донора защищать не нужно: объём важнее слотa слота).
  const freeUp = () => {
    if (countWorking() < maxEx) return;
    const cand = session.exercises
      .filter((e: any) => !(e as any).warmupActivator && e.muscle !== 'calves' && (e.sets || 0) > 1)
      .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
    if (cand) session.exercises = session.exercises.filter((x: any) => x !== cand);
  };
  const isStanding = (e: any) =>
    /подъём.*носк.*стоя|подъем.*носк.*стоя|standing.*calf|жим.*ног.*носк|leg.?press.*calf|ослик|осёл/i.test(
      e.name || '',
    );
  const isSeated = (e: any) =>
    /подъём.*носк.*сидя|подъем.*носк.*сидя|носков.*сидя|носки.*сидя|seated.*calf|сидя/i.test(e.name || '');
  // Лишние «икроножные» (тибиалис и прочие не-стоя/сидя) — убрать:
  // ППЛ-контракт «стоя 5 + сидя 4, ровно 2 упражнения» (bb-ppl-invariant).
  for (const extra of session.exercises.filter(
    (e: any) => !(e as any).warmupActivator && e.muscle === 'calves' && !isStanding(e) && !isSeated(e),
  )) {
    session.exercises = session.exercises.filter((x: any) => x !== extra);
  }
  const working = session.exercises.filter((e: any) => !e.warmupActivator && e.muscle === 'calves');
  const w = (options.workMax && options.workMax.calves) || 60;
  // Каталог обязан уважать инвентарь: хардкод-фолбэк убран (аудит 2026-11).
  let standing = working.find((e: any) => isStanding(e));
  let seated = working.find((e: any) => isSeated(e));
  if (!standing) {
    freeUp();
    if (countWorking() < maxEx) {
      // Каталог первым (имя «Подъёмы на носки стоя»), хардкод — фолбэк.
      const cat = findCatalogCandidate(
        'calves',
        /носк.*стоя|calf.*raise|standing/i,
        options,
        new Set(working.map((e: any) => e.name)),
      );
      // Аудит 2026-11: хардкод-фолбэк («Подъём на носки стоя») ставился даже когда
      // каталог отфильтрован оборудованием/mobility → machine-упражнение в
      // dumbbell-плане и ошибка equipment_restriction_violation. Нет кандидата — не добавляем.
      if (cat) {
        const nm = cat.name;
        session.exercises.push({
          muscle: 'calves',
          name: nm,
          exerciseName: nm,
          role: 'accessory',
          character: 'памп',
          sets: 5,
          repsRange: [12, 20],
          rir: 3,
          restSeconds: 60,
          warmupSets: [],
          workSets: Array.from({ length: 5 }, () => ({
            reps: 15,
            rir: 3,
            weight: Math.round(w * 0.35 * 10) / 10,
            restSeconds: 60,
          })),
          rationale: 'PPL Legs: икры стоя/жим ногами 5×12-20',
        });
      }
    }
  } else if (standing.sets !== 5) {
    standing.sets = 5;
    // Аудит 2026-11: у упражнений из UI-инъекций мог отсутствовать workSets.
    const sw = Array.isArray(standing.workSets) ? standing.workSets : [];
    standing.workSets = sw.slice(0, 5);
    while (standing.workSets.length < 5) standing.workSets.push({ ...(sw[0] || { reps: 15, rir: 3, weight: 0 }) });
  }
  if (!seated) {
    freeUp();
    if (countWorking() < maxEx) {
      // Каталог первым: «Подъёмы на носки сидя» (calf_raise_seated) — при поиске
      // по имени помнить про «носки», а не «носок» (на опечатке уже терялся
      // поиск в других проходах). Хардкод-фолбэк резолвится в каталоге точным
      // именем «Подъём на носки сидя».
      const cat = findCatalogCandidate(
        'calves',
        /носк.*сидя|носков.*сидя|seated.*calf|сидя/i,
        options,
        new Set(working.map((e: any) => e.name)),
      );
      // Аудит 2026-11: см. standing-ветку — без каталожного кандидата хардкод
      // (machine) нарушал инвентарь. Пропускаем.
      if (cat) {
        const nm = cat.name;
        session.exercises.push({
          muscle: 'calves',
          name: nm,
          exerciseName: nm,
          role: 'accessory',
          character: 'памп',
          sets: 4,
          repsRange: [15, 25],
          rir: 3,
          restSeconds: 45,
          warmupSets: [],
          workSets: Array.from({ length: 4 }, () => ({
            reps: 20,
            rir: 3,
            weight: Math.round(w * 0.3 * 10) / 10,
            restSeconds: 45,
          })),
          rationale: 'PPL Legs: икры сидя 4×15-25',
        });
      }
    }
  } else if (seated.sets !== 4) {
    seated.sets = 4;
    const sw = Array.isArray(seated.workSets) ? seated.workSets : [];
    seated.workSets = sw.slice(0, 4);
    while (seated.workSets.length < 4) seated.workSets.push({ ...(sw[0] || { reps: 20, rir: 3, weight: 0 }) });
  }
}
function ensurePPLChest(session: any, week: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!/Push|Chest/i.test(session.sessionTag || '')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  if (donors.has('chest')) return;
  if ((options.excludedMuscles || []).includes('chest')) return;
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  const countWorking = () => session.exercises.filter((e: any) => !(e as any).warmupActivator).length;
  // ОСВОБОДИТЬ МЕСТО (ТЗ): наклон/горизонт Push обязательны — при заполненной
  // сессии ранний return оставлял день без горизонтального жима. Удаляем
  // наименьшее не-грудное упражнение с >1 сета.
  const freeUp = () => {
    if (countWorking() < maxEx) return;
    const cand = session.exercises
      .filter((e: any) => !(e as any).warmupActivator && e.muscle !== 'chest' && (e.sets || 0) > 1)
      .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
    if (cand) session.exercises = session.exercises.filter((x: any) => x !== cand);
  };
  const working = session.exercises.filter((e: any) => !e.warmupActivator && e.muscle === 'chest');
  const hasIncline = working.some((e: any) => /наклон|incline/i.test(e.name || ''));
  if (!hasIncline) {
    // bb-safety: штанга — не добавляем при ограничениях оборудования/осевой.
    if (!pplPushAllowed(options, 'Жим штанги на наклонной (30°)')) return;
    freeUp();
    if (countWorking() < maxEx) {
      const w = (options.workMax && options.workMax.chest) || 80;
      // hardcoded fallback ensures spec even if catalog filtered
      session.exercises.unshift({
        muscle: 'chest',
        name: 'Жим штанги на наклонной (30°)',
        exerciseName: 'Жим штанги на наклонной (30°)',
        role: 'primary',
        character: 'тяж',
        sets: 4,
        repsRange: [8, 12],
        rir: 2,
        restSeconds: 120,
        warmupSets: [],
        workSets: Array.from({ length: 4 }, () => ({
          reps: 10,
          rir: 2,
          weight: Math.round(w * 0.65 * 10) / 10,
          restSeconds: 120,
        })),
        rationale: 'PPL Push: наклонный жим 30° обязателен',
      });
    }
  }
  const hasHorizontal = session.exercises
    .filter((e: any) => e.muscle === 'chest' && !e.warmupActivator)
    .some(
      (e: any) => /жим.*(лёжа|лежа|гориз)|bench.*press/i.test(e.name || '') && !/наклон|incline/i.test(e.name || ''),
    );
  if (!hasHorizontal) {
    if (!pplPushAllowed(options, 'Жим штанги лёжа')) return;
    freeUp();
    if (countWorking() < maxEx) {
      const w = (options.workMax && options.workMax.chest) || 80;
      session.exercises.push({
        muscle: 'chest',
        name: 'Жим штанги лёжа',
        exerciseName: 'Жим штанги лёжа',
        role: 'primary',
        character: 'тяж',
        sets: 4,
        repsRange: [6, 10],
        rir: 2,
        restSeconds: 150,
        warmupSets: [],
        workSets: Array.from({ length: 4 }, () => ({
          reps: 8,
          rir: 2,
          weight: Math.round(w * 0.7 * 10) / 10,
          restSeconds: 150,
        })),
        rationale: 'PPL Push: горизонтальный жим обязателен',
      });
    }
  }
  const flyCount = session.exercises.filter(
    (e: any) =>
      e.muscle === 'chest' &&
      !e.warmupActivator &&
      /развод|fly|crossover|кроссов|сведен|пек.?дек|бабоч/i.test(e.name || ''),
  ).length;
  if (flyCount < 1) {
    if (!pplPushAllowed(options, 'Сведение в кроссовере (сверху)')) return;
    freeUp();
    if (countWorking() < maxEx) {
      const w = (options.workMax && options.workMax.chest) || 80;
      session.exercises.push({
        muscle: 'chest',
        name: 'Сведение в кроссовере (сверху)',
        exerciseName: 'Сведение в кроссовере (сверху)',
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(w * 0.4 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: 'PPL Push: разводка/кроссовер обязателен 1-2',
      });
    }
  }
}
function ensurePPLBack(session: any, week: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!/Pull|Back/i.test(session.sessionTag || '')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  if (donors.has('back')) return;
  if ((options.excludedMuscles || []).includes('back')) return;
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  // Переименование рабочих пулловеров — ДО maxEx-gate (объём не меняет,
  // только паттерн; иначе переполненная сессия пропускает rename и тест
  // wide/parallel падает при полном дне).
  const workingPullovers = session.exercises.filter(
    (e: any) => !e.warmupActivator && e.muscle === 'back' && /пулловер|pullover|прям.*рук/i.test(e.name || ''),
  );
  if (workingPullovers.length > 0 && pplPushAllowed(options, 'Тяга верхнего блока широким хватом')) {
    for (const ex of workingPullovers) {
      ex.name = 'Тяга верхнего блока широким хватом';
      ex.exerciseName = 'Тяга верхнего блока широким хватом';
      ex.rationale = 'PPL Pull: пулловер только разминка, заменён на тягу';
    }
  }
  if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length >= maxEx) return;
  if (!session.exercises.some((e: any) => e.warmupActivator)) {
    // bb-safety: трос-разминка — не добавляем при ограничениях оборудования.
    if (!pplPushAllowed(options, 'Пуловер на блоке с верёвкой')) return;
    const w = (options.workMax && options.workMax.back) || 60;
    session.exercises.unshift({
      muscle: 'back',
      name: 'Пуловер на блоке с верёвкой',
      exerciseName: 'Пуловер на блоке с верёвкой',
      role: 'accessory',
      character: 'памп',
      sets: 3,
      repsRange: [10, 15],
      rir: 4,
      restSeconds: 45,
      warmupActivator: true,
      warmupSets: [],
      workSets: Array.from({ length: 3 }, () => ({
        reps: 12,
        rir: 4,
        weight: Math.round(w * 0.25 * 10) / 10,
        restSeconds: 45,
      })),
      rationale: 'PPL Pull: разминка канат-пулловер в кроссовере',
    });
  }
  const hasWideOrParallel = session.exercises
    .filter((e: any) => e.muscle === 'back' && !e.warmupActivator)
    .some((e: any) => /широк|wide|параллел|parallel|v.?bar/i.test(e.name || ''));
  if (!hasWideOrParallel) {
    const target = session.exercises.find((e: any) => e.muscle === 'back' && !e.warmupActivator);
    if (target && pplPushAllowed(options, 'Тяга верхнего блока широким хватом')) {
      target.name = 'Тяга верхнего блока широким хватом';
      target.exerciseName = 'Тяга верхнего блока широким хватом';
      target.rationale = 'PPL Pull: широкий/параллельный хват обязателен';
    } else if (
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Тяга верхнего блока широким хватом')
    ) {
      // hardcoded fallback ensures spec even if catalog filtered / no back exercise at all
      const w = (options.workMax && options.workMax.back) || 60;
      session.exercises.push({
        muscle: 'back',
        name: 'Тяга верхнего блока широким хватом',
        exerciseName: 'Тяга верхнего блока широким хватом',
        role: 'primary',
        character: 'тяж',
        sets: 4,
        repsRange: [8, 12],
        rir: 2,
        restSeconds: 120,
        warmupSets: [],
        workSets: Array.from({ length: 4 }, () => ({
          reps: 10,
          rir: 2,
          weight: Math.round(w * 0.6 * 10) / 10,
          restSeconds: 120,
        })),
        rationale: 'PPL Pull: широкий/параллельный хват обязателен (fallback)',
      });
    }
  }
}
function ensurePPLLegs(session: any, week: any, options: BBFinalizeOptions, heavyQuads: any) {
  if (options.preserveSource) return;
  if (!/Legs|Lower/i.test(session.sessionTag || '')) return;
  const donors = tradeoffDonorsForWeek(options, (week && week.week) || 0);
  const excluded = new Set(options.excludedMuscles || []);
  const maxEx = (options as any).level === 'enhanced' ? (((options as any).trainingYears ?? 0) >= 3 ? 14 : 12) : 14;
  if (session.exercises.filter((e: any) => !(e as any).warmupActivator).length >= maxEx) return;
  const hasRomanian = session.exercises.some((e: any) => /румын|rdl/i.test(e.name || ''));
  const hasDead = session.exercises.some(
    (e: any) => /мёртв|мертв/i.test(e.name || '') && !/румын|rdl/i.test(e.name || ''),
  );
  if (hasRomanian && hasDead) {
    const deadEx = session.exercises.find(
      (e: any) => /мёртв|мертв|deadlift/i.test(e.name || '') && !/румын|rdl/i.test(e.name || ''),
    );
    // Аудит 2026-11: переименование в тренажёрное движение без проверки инвентаря
    // давало machine-упражнение в плане с гантелями.
    if (deadEx && pplPushAllowed(options, 'Сгибания ног в тренажёре лёжа')) {
      deadEx.name = 'Сгибания ног в тренажёре лёжа';
      deadEx.exerciseName = 'Сгибания ног в тренажёре лёжа';
      deadEx.muscle = 'hamstrings';
    }
  }
  if (heavyQuads) {
    const wHam = (options.workMax && options.workMax.hamstrings) || 60;
    if (
      !session.exercises.some((e: any) => e.muscle === 'hamstrings' && /румын|rdl/i.test(e.name || '')) &&
      !excluded.has('hamstrings') &&
      !donors.has('hamstrings') &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Румынская тяга')
    ) {
      session.exercises.push({
        muscle: 'hamstrings',
        name: 'Румынская тяга',
        exerciseName: 'Румынская тяга',
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 75,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(wHam * 0.35 * 10) / 10,
          restSeconds: 75,
        })),
        rationale: 'PPL Legs (квадр-день): румынская тяга лёгкая 3×12-18',
      });
    }
    if (
      !session.exercises.some((e: any) => e.muscle === 'hamstrings' && /сгибан.*ног|leg.?curl/i.test(e.name || '')) &&
      !excluded.has('hamstrings') &&
      !donors.has('hamstrings') &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Сгибания ног в тренажёре лёжа')
    ) {
      session.exercises.push({
        muscle: 'hamstrings',
        name: 'Сгибания ног в тренажёре лёжа',
        exerciseName: 'Сгибания ног в тренажёре лёжа',
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(wHam * 0.35 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: 'PPL Legs (квадр-день): сгибания ног обязательны 3×12-18',
      });
    }
    if (
      session.exercises.filter((e: any) => e.muscle === 'hamstrings' && !e.warmupActivator).length < 3 &&
      !excluded.has('hamstrings') &&
      !donors.has('hamstrings') &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Гиперэкстензия (45°)')
    ) {
      session.exercises.push({
        muscle: 'hamstrings',
        name: 'Гиперэкстензия (45°)',
        exerciseName: 'Гиперэкстензия (45°)',
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 18],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(wHam * 0.3 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: 'PPL Legs (квадр-день): третье сведение/гиперэкстензия',
      });
    }
    for (const ex of session.exercises.filter((e: any) => e.muscle === 'hamstrings' && !e.warmupActivator)) {
      ex.character = 'памп';
      ex.rir = 3;
      if (ex.repsRange && ex.repsRange[0] < 10) ex.repsRange = [12, 18];
      syncExHeaderToSets(ex);
    }
  } else {
    const wQuad = (options.workMax && options.workMax.quads) || 80;
    if (
      !session.exercises.some((e: any) => e.muscle === 'quads' && /жим.*ног|leg.?press/i.test(e.name || '')) &&
      !excluded.has('quads') &&
      !donors.has('quads') &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Жим ногами (45°)')
    ) {
      session.exercises.push({
        muscle: 'quads',
        name: 'Жим ногами (45°)',
        exerciseName: 'Жим ногами (45°)',
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 20],
        rir: 3,
        restSeconds: 75,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(wQuad * 0.4 * 10) / 10,
          restSeconds: 75,
        })),
        rationale: 'PPL Legs (хам-день): квадры жим ногами лёгкий памп',
      });
    }
    if (
      !session.exercises.some((e: any) => e.muscle === 'quads' && /разгибан.*ног|leg.?extension/i.test(e.name || '')) &&
      !excluded.has('quads') &&
      !donors.has('quads') &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Разгибания ног в тренажёре')
    ) {
      session.exercises.push({
        muscle: 'quads',
        name: 'Разгибания ног в тренажёре',
        exerciseName: 'Разгибания ног в тренажёре',
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 20],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 18,
          rir: 3,
          weight: Math.round(wQuad * 0.35 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: 'PPL Legs (хам-день): квадры разгибания лёгкие',
      });
    }
    if (
      session.exercises.filter((e: any) => e.muscle === 'quads' && !e.warmupActivator).length < 3 &&
      !excluded.has('quads') &&
      !donors.has('quads') &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Выпады с гантелями')
    ) {
      session.exercises.push({
        muscle: 'quads',
        name: 'Выпады с гантелями',
        exerciseName: 'Выпады с гантелями',
        role: 'accessory',
        character: 'памп',
        sets: 3,
        repsRange: [12, 20],
        rir: 3,
        restSeconds: 60,
        warmupSets: [],
        workSets: Array.from({ length: 3 }, () => ({
          reps: 15,
          rir: 3,
          weight: Math.round(wQuad * 0.35 * 10) / 10,
          restSeconds: 60,
        })),
        rationale: 'PPL Legs (хам-день): квадры третье лёгкое',
      });
    }
    for (const ex of session.exercises.filter((e: any) => e.muscle === 'quads' && !e.warmupActivator)) {
      ex.character = 'памп';
      ex.rir = 3;
    }
    const hasWell = session.exercises
      .filter((e: any) => e.muscle === 'hamstrings' && !e.warmupActivator)
      .some((e: any) => /колодец|колодце|well.?squat|гакк.*бицепс|hack.*ham/i.test(e.name || ''));
    // rotationMode 'forbid': primary-состав frozen между неделями (bb-rotation-mode) —
    // базу-колодец|колодце не добавляем (иначе w2+ отличаются от w1).
    if (
      !hasWell &&
      (options as any).rotationMode !== 'forbid' &&
      !excluded.has('hamstrings') &&
      !donors.has('hamstrings') &&
      session.exercises.filter((e: any) => !(e as any).warmupActivator).length < maxEx &&
      pplPushAllowed(options, 'Гакк-присед на бицепс бедра (стопы высоко)')
    ) {
      const wHam = (options.workMax && options.workMax.hamstrings) || 60;
      session.exercises.push({
        muscle: 'hamstrings',
        name: 'Гакк-присед на бицепс бедра (стопы высоко)',
        exerciseName: 'Гакк-присед на бицепс бедра (стопы высоко)',
        role: 'primary',
        character: 'тяж',
        sets: 4,
        repsRange: [6, 10],
        rir: 2,
        restSeconds: 120,
        warmupSets: [],
        workSets: Array.from({ length: 4 }, () => ({
          reps: 8,
          rir: 2,
          weight: Math.round(wHam * 0.65 * 10) / 10,
          restSeconds: 120,
        })),
        rationale: 'PPL Legs (хам-день): приседания в колодце база обязательна',
      });
    }
  }
}
function applyPPLRules(plan: any, options: BBFinalizeOptions) {
  if (options.preserveSource) return;
  if (!isPPLPattern(options, plan)) return;
  for (const week of plan.weeks) {
    if ((week && week.phase) === 'deload' || (week && week.deload)) continue;
    const weekLegs = (week.sessions || []).filter((s: any) => /Legs|Lower/i.test(s.sessionTag || ''));
    for (const session of week.sessions) {
      const tag = session.sessionTag || '';
      if (/Push|Chest/i.test(tag)) {
        ensurePPLChest(session, week, options);
        ensurePPLTriceps(session, week, options);
      } else if (/Pull|Back/i.test(tag)) {
        ensurePPLBack(session, week, options);
        ensurePPLTraps(session, week, options);
        ensurePPLRearDelts(session, week, options);
        ensurePPLBiceps(session, week, options);
      } else if (/Legs|Lower/i.test(tag)) {
        ensurePPLCalves(session, week, options);
        const legIndex = weekLegs.findIndex((s: any) => s === session);
        const heavyQuads = legIndex >= 0 ? legIndex % 2 === 0 : (session.day || 1) % 2 === 1;
        ensurePPLLegs(session, week, options, heavyQuads);
      }
    }
  }
}

/** Маппинг целевой группы сессии → разминочное лёгкое движение (RESEARCH: лёгкая активация 25% 3×12, Schoenfeld warm-up, Helms). */
// Разминка — ЛЁГКАЯ ИЗОЛИРОВАННАЯ АКТИВАЦИЯ ЦЕЛЕВОЙ мышцы (кроссовер/сведение для
// груди, пулловер для спины, разгибания для квадрицепса, сгибания для бицепса бедра,
// махи для плеч, блоковое сгибание для бицепса, разгибание для трицепса). Это АКТИВАЦИЯ,
// не силовой подход — лёгкий изолированный «памп» на группу перед базой.
const WARMUP_ACTIVATOR: Record<string, RegExp> = {
  back: /пулловер|pullover|прям.*рук|straight.*pull|lat.?pull.*isolation/i,
  chest: /сведен|кроссовер|crossover|разводк|fly|пек.?дек|бабоч/i,
  quads: /разгибан.*ног|leg.?extension/i,
  hamstrings: /сгибан.*ног|leg.?curl/i,
  glutes: /отведен.*бедр|abduction|kickback|ягодичн.*мост|hip.?thrust/i,
  calves: /подъём.*носк|подъем.*носк|calf.?raise/i,
  shoulders: /мах.*сторон|lateral.*raise|отведен.*сторон/i,
  traps: /шраг|shrug/i,
  biceps: /сгибан.*блок|cable.*curl|сгибан.*гантел|подъём.*гантел/i,
  triceps: /разгибан.*блок|pushdown|разгибан.*канат/i,
  abs: /скручиван|crunch/i,
  forearms: /сгибан.*запяст|wrist.?curl/i,
};

/** Разминочное упражнение на целевую группу: 3×10-15 лёгких повторений (~25% workMax).
 *  Добавляется в начало сессии ПОСЛЕ всех проходов, чтобы его не удалил budget/dedupe.
 *  Не входит в объём (warmupActivator отсекается в bb-volume). */
function addWarmupActivator(session: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  if (session.exercises.some((e: any) => e.warmupActivator)) return;
  // Ведущая мышца дня — из карты (исправлено: Push→грудь, Pull→спина, Legs→квадрицепс,
  // чтобы «день груди» не начинался с МАХИ-плеч), иначе — первая primary.
  const tagLead = WARMUP_LEAD[session.sessionTag || ''];
  const firstPrimaryMuscle = session.exercises.find((e: any) => !e.warmupActivator && e.role === 'primary')?.muscle;
  const lead =
    tagLead === 'quads' && firstPrimaryMuscle === 'hamstrings'
      ? 'hamstrings'
      : session.sessionTag === 'Arms' && (firstPrimaryMuscle === 'triceps' || firstPrimaryMuscle === 'biceps')
        ? firstPrimaryMuscle
        : tagLead || firstPrimaryMuscle;
  // BUG-FIX: не добавлять разминку для мышцы, исключённой травмой (exclude=true).
  const excludedMuscles = new Set(options.excludedMuscles || []);
  if (!lead || excludedMuscles.has(lead)) return;
  const pattern = WARMUP_ACTIVATOR[lead];
  if (!pattern) return;
  const inSession = new Set(session.exercises.map((e: any) => (e.name || '').toLowerCase()));
  const warmupPred = (strict: boolean) => (x: any) => {
    const tm = trueMuscleOf(x);
    if (tm === null || tm !== lead) return false;
    if (!pattern.test(x.name || '')) return false;
    if (inSession.has((x.name || '').toLowerCase())) return false;
    return bbLateCandidateOk(x, options, strict);
  };
  const candidate = EXERCISE_CATALOG.find(warmupPred(true)) || EXERCISE_CATALOG.find(warmupPred(false));
  if (!candidate) return;
  // Не добавляем разминку, если ТОЧНО такое же упражнение уже в сессии (защита от дублей
  // «две тяги/два жима подряд»). Разминка другим движением того же паттерна — допустима.
  const hasSameName = session.exercises.some(
    (e: any) => (e.name || '') === candidate.name || (e.exerciseName || '') === candidate.name,
  );
  if (hasSameName) return;
  // Аудит Sep 2026: глут-дни — разминка-активатор дублировал паттерн дня (heavy hip thrust
  // уже рабочее движение, а сверху шёл «мост на полу 3s» на 20 кг в НАЧАЛЕ сессии).
  // Если день уже содержит thrust/bridge как рабочее движение — активатор не нужен.
  if (
    lead === 'glutes' &&
    session.exercises.some(
      (e: any) => !(e as any).warmupActivator && /мост|hip.?thrust|glute.?bridge/i.test(e.name || e.exerciseName || ''),
    )
  )
    return;
  const base = options.workMax?.[lead] || 50;
  // Разминка не может быть тяжелее первого рабочего сета той же мышцы:
  // 25% от 1RM — ориентир, но у гантельных/блочных движений workMax и вес
  // рабочего сета считаются в разных единицах (на руку/стек), и 25% иногда
  // оказывались ВЫШЕ рабочего веса. Ограничиваем половиной минимального
  // рабочего веса мышцы; если рабочих сетов ещё нет — оставляем 25%.
  const sameMuscleWork = session.exercises
    .filter(
      (e: any) =>
        !(e as any).warmupActivator &&
        bbMuscleGroup(e.muscle) === bbMuscleGroup(lead) &&
        Number(e.workSets?.[0]?.weight) > 0,
    )
    .map((e: any) => Number(e.workSets[0].weight));
  const workCap = sameMuscleWork.length ? Math.min(...sameMuscleWork) * 0.5 : Infinity;
  const weight = Math.max(5, Math.round(Math.min(base * 0.25, workCap) * 10) / 10);
  session.exercises.unshift({
    muscle: lead,
    name: candidate.name,
    exerciseName: candidate.name,
    role: 'accessory',
    character: 'памп',
    sets: 3,
    repsRange: [10, 15],
    rir: 4,
    workSets: Array.from({ length: 3 }, () => ({ reps: 12, rir: 4, weight, tempo: '3-0-1-0', restSeconds: 45 })),
    tempoSpec: '3-0-1-0',
    restSeconds: 45,
    warmupActivator: true,
    warmupSets: [],
    comment: `🌡 Разминка целевой группы ${lead}: ${candidate.name}, 3×12 @ ${weight} кг RIR 4 — активация перед рабочими подходами (не входит в объём).`,
    rationale: 'Разминка-активация: лёгкая активация целевой мышцы перед основным объёмом',
  });
}

/** Целевая группа дня (по sessionTag) — выбираем мышцу, где warmup не дублирует основной паттерн (чтобы не было 3 пуловера/3 разгибания). */
const WARMUP_LEAD: Record<string, string> = {
  Chest: 'chest',
  Back: 'back',
  Shoulders: 'shoulders',
  Arms: 'biceps',
  Push: 'chest',
  Pull: 'back',
  ChestBack: 'chest',
  ShouldersArms: 'shoulders',
  Upper: 'chest',
  UpperPower: 'chest',
  UpperHyp: 'chest',
  Torso: 'chest',
  Legs: 'quads',
  Lower: 'quads',
  LowerPower: 'quads',
  LowerHyp: 'quads',
  Glutes: 'glutes',
  GlutesHams: 'glutes',
  LegsBiceps: 'quads',
  Limbs: 'quads',
};

/**
 * Weekly back-pattern repair for adaptive/generic plans.
 * Volume specialization must not mean repeating pull-ups/vertical pulls in
 * every session. Keep a limited number of vertical slots and replace excess
 * slots with real catalog rows/lat work, preserving the prescribed sets.
 */
function repairBackFrequency(week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const backSessionCount = week.sessions.filter((session: any) =>
    session.exercises.some((e: any) => e.muscle === 'back'),
  ).length;
  // Профиль можно повторить до 2×/нед (PPL: wide и в тяж-, и в памп-Pull —
  // bb-ppl-invariant требует широкий/параллельный в КАЖДОМ Pull); 3-й повтор
  // (FullBody 3× одинаковые подтягивания) заменяется. Внутри сессии дубли
  // режет sessionHasKeptVertical + финальный end-guard (≤1 vertical/сессия).
  const keptProfiles = new Map<string, number>();
  let verticalSessionsSeen = 0;
  const sessions = [...week.sessions].sort((a: any, b: any) => a.day - b.day);
  for (const session of sessions) {
    let sessionHasKeptVertical = false;
    for (const exercise of session.exercises) {
      if (exercise.muscle !== 'back') continue;
      const tagged = annotateBackExercise(exercise);
      if (tagged.movementPattern !== 'vertical_pull') continue;
      const profile = verticalPullProfile(exercise.name) || 'cable_vertical';
      // Один профиль — максимум две сессии (см. выше).
      const shouldKeep = !sessionHasKeptVertical && (keptProfiles.get(profile) || 0) < 2;
      if (shouldKeep) {
        sessionHasKeptVertical = true;
        keptProfiles.set(profile, (keptProfiles.get(profile) || 0) + 1);
        verticalSessionsSeen += 1;
        continue;
      }
      // Сначала ищем другой вертикальный профиль (wide ↔ hammer/neutral ↔
      // underhand). Хорошая вертикальная тяга не должна исчезать только
      // потому, что она вертикальная. НО: второй вертикал в ТОЙ ЖЕ сессии
      // сразу идёт в row-паттерн (bb-back-quality: ≤1 vertical_pull на Pull;
      // ширина/толщина балансируются между сессиями, не внутри одной).
      const capAllowed = (candidate: any) => {
        if (!/подтяг|pull.?up|chin/i.test(candidate.name || '')) return true;
        const cap = options.bodyweightCapability;
        return !!(
          cap &&
          ((cap.pullUpsStrict ?? 0) >= 5 || (cap.chinUpsStrict ?? 0) >= 5 || (cap.weightedPullUpLoad ?? 0) > 0)
        );
      };
      // bb-safety: замена тоже уважает оборудование (иначе чиним вертикаль барбеллом в machine-only).
      const eqAllowed = (candidate: any) => {
        if (!options.equipment?.length) return true;
        const eq = Array.isArray(candidate.equipment) ? candidate.equipment : [String(candidate.equipment || '')];
        return !eq.length || eq.includes('bodyweight') || eq.some((e: string) => options.equipment!.includes(e));
      };
      const verticalAlt = sessionHasKeptVertical
        ? undefined
        : EXERCISE_CATALOG.find((candidate: any) => {
            if (trueMuscleOf(candidate) !== 'back') return false;
            if (!capAllowed(candidate)) return false;
            if (!eqAllowed(candidate)) return false;
            if (isAxialLoadExercise(candidate) && options.avoidAxialLoad) return false;
            if (
              options.excludedExercises?.includes(candidate.id) ||
              options.excludedExercises?.includes(candidate.name)
            )
              return false;
            const next = annotateBackExercise({
              ...exercise,
              name: candidate.name,
              exerciseName: candidate.name,
            } as any);
            if (next.movementPattern !== 'vertical_pull') return false;
            const candidateProfile = verticalPullProfile(candidate.name);
            return (
              candidateProfile !== null && candidateProfile !== profile && (keptProfiles.get(candidateProfile) || 0) < 2
            );
          });
      const replacement =
        verticalAlt ||
        EXERCISE_CATALOG.find((candidate: any) => {
          if (trueMuscleOf(candidate) !== 'back') return false;
          if (!capAllowed(candidate)) return false;
          if (!eqAllowed(candidate)) return false;
          if (isAxialLoadExercise(candidate) && options.avoidAxialLoad) return false;
          if (options.excludedExercises?.includes(candidate.id) || options.excludedExercises?.includes(candidate.name))
            return false;
          const next = annotateBackExercise({ ...exercise, name: candidate.name, exerciseName: candidate.name } as any);
          return next.movementPattern !== 'vertical_pull';
        });
      if (!replacement) continue;
      const next = annotateBackExercise({ ...exercise, name: replacement.name, exerciseName: replacement.name } as any);
      exercise.name = replacement.name;
      exercise.exerciseName = replacement.name;
      exercise.movementPattern = next.movementPattern;
      exercise.backSubgroup = next.backSubgroup;
      exercise.rationale = `${exercise.rationale || ''} Адаптация частоты: избыток vertical pull заменён на ${next.movementPattern}.`;
      const replacedProfile = verticalPullProfile(replacement.name);
      if (replacedProfile) keptProfiles.set(replacedProfile, (keptProfiles.get(replacedProfile) || 0) + 1);
    }
  }
}

/** Ограничивает specialization/weak-point additions по частоте. */
function capAdaptiveSpecializationFrequency(week: any, options: BBFinalizeOptions): void {
  if (options.preserveSource || !options.priorityMuscles?.length) return;
  const priorities = new Set(options.priorityMuscles.map((m) => String(m)));
  const maxSessions = options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3 ? 3 : 2;
  const sessionsByMuscle = new Map<string, any[]>();
  for (const session of week.sessions) {
    for (const exercise of session.exercises) {
      const marked = /Weak pump-finisher|Фидер-сет|Auto-MEV-feeder|specialization|специализац|отстающ/i.test(
        `${exercise.comment || ''} ${exercise.rationale || ''}`,
      );
      if (!marked || !priorities.has(exercise.muscle)) continue;
      const list = sessionsByMuscle.get(exercise.muscle) || [];
      if (!list.includes(session)) list.push(session);
      sessionsByMuscle.set(exercise.muscle, list);
    }
  }
  for (const [muscle, sessions] of sessionsByMuscle) {
    if (sessions.length <= maxSessions) continue;
    for (const session of sessions.slice(maxSessions)) {
      session.exercises = session.exercises.filter((exercise: any) => {
        const marked = /Weak pump-finisher|Фидер-сет|Auto-MEV-feeder|specialization|специализац|отстающ/i.test(
          `${exercise.comment || ''} ${exercise.rationale || ''}`,
        );
        return !(marked && exercise.muscle === muscle);
      });
    }
  }
}

export interface BBFinalizeOptions {
  reorder?: boolean;
  methodology?: SessionMethodology;
  /** Цель мезоцикла — goal-aware порядок упражнений (strength_mass/cut). */
  goal?: 'mass' | 'cut' | 'recomp' | 'maintenance' | 'strength_mass';
  priorityMuscles?: string[];
  /** Расписание блоков специализации — per-week цели для спец-проходов
   *  (RIR 0-1, спец-частота, икры). Без него — старый режим: priorityMuscles
   *  на весь план. */
  specializationSchedule?: SpecializationSchedule;
  /** Явное расписание блоков (пользователь передал specializationSchedule):
   *  MEV-repair для поддерживающих мышц активных недель целится в MEV, а не
   *  в план-таргет — симметрия с builder spec-trim (иначе repair отращивает
   *  supporting обратно и блоки не различаются). Без флага — старый режим. */
  specExplicitSchedule?: boolean;
  /** FST-7 7-in-1 разрешён (гейт в билдере: enhanced + jointGuard=false,
   *  соло-инсулин запрещён). Без флага — legacy 5+2 (кап-5 инвариант). */
  fst7Seven?: boolean;
  /** Соло-инсулин без AAS/GH: отказные техники (rest_pause/DC) запрещены —
   *  авто-назначение их пропускает. По умолчанию разрешены (backward-compat). */
  soloInsulin?: boolean;
  /** DC widowmaker (гейт dcMode в билдере): добивочный 20-повторный сет
   *  квадрам. Ставится здесь (пред-validation), а не в билдере: поздние
   *  проходы переписывают reps builder-добавок, а 20 ни с какой фазой не
   *  совпадает. Без флага — нетронуто. */
  dcWidowmaker?: boolean;
  level?: string;
  volumeGoal?: 'mev' | 'mav' | 'mrv';
  phaseSafety?: boolean;
  controlledRotation?: boolean;
  equipment?: string[];
  excludedExercises?: string[];
  /** Избранное пользователя — iso-вычитка не трогает (адаптив-подбор). */
  favoriteExercises?: string[];
  avoidAxialLoad?: boolean;
  /** Силовые лифты (становая/жим стоя) разрешены в добавляемых упражнениях
   *  циклового пути (allowStrengthLifts конвертера). false/undefined — фильтр. */
  allowStrengthLifts?: boolean;
  excludedMuscles?: string[];
  /** Мышцы с ГРАДИРОВАННОЙ травмой (щадящий режим, exclude=false):
   *  остаются в плане со сниженным весом/объёмом/повторами. Добивочные
   *  проходы (MEV-feeders/fill/малые группы) НЕ должны добивать их до MEV —
   *  иначе щадящий режим раздувается обратно. */
  gradedMuscles?: string[];
  /** Полные записи градированных травм (muscle + weightPct/volumePct/repsCap) —
   *  для соблюдения repsCap в leg-аллокации. */
  gradedInjuries?: Array<{
    muscle: string;
    exclude?: boolean;
    weightPct?: number;
    volumePct?: number;
    repsCap?: number;
  }>;
  /** Ограничения мобильности (биомеханика): shoulder/hip/ankle/lower_back/wrist.
   *  Добавляемые финализатором упражнения тоже фильтруются. */
  mobilityRestrictions?: string[];
  ensureMinimumVolume?: boolean;
  /** Цикловой/программный путь: поднимать до предписанной цели ВСЕ мышцы
   *  (включая руки и жимовые/присед-упражнения), а не только изоляции/тяги.
   *  Без флага — прежнее поведение (generic не меняется). */
  expandAllMuscles?: boolean;
  /** Кап упражнений сессии для MEV-фидеров (dense-циклы: авторские сессии
   *  11-13 упражнений при реальном лимите 14-20 — hardcoded-10 блокировал
   *  добивку до MEV). Без поля — legacy 10. */
  feederMaxExercises?: number;
  workMax?: Record<string, number>;
  mrvMultiplier?: number;
  checkOrder?: boolean;
  preserveSource?: boolean;
  /** Авто-taper финальных недель (applyTaperToFinalWeeks, Bosquet 2005).
   *  Taper — пиковый протокол: постепенно режет объём последних 2–3 рабочих
   *  недель. Для гипертрофийных целей (масса/сушка/рекомп/поддержание) он
   *  обнулял прогрессию мезоцикла: в 12-нед PPL W9–W11 уходили ×1.0/×0.75/×0.5
   *  сразу после делода, хотя план должен выходить на пик объёма.
   *  Билдер передаёт false для этих целей и true для strength_mass;
   *  без флага — true (backward-compat: циклы/программы/прямые вызовы). */
  autoTaper?: boolean;
  /** Высокообъёмный профиль: лимит всей сессии, а не одной мышцы. */
  maxWorkingSets?: number;
  maxExercises?: number;
  trainingYears?: number;
  /** На курсе: per-exercise капы BIG (8-10), иначе legacy 5/8.
   *  Билдер прокидывает свой onCourse; прямые вызовы без флага — без изменений. */
  onCourse?: boolean;
  /** Проход 17: режим объёма (пептиды/курс/натурал). Пептиды (MGF/IGF-1)
   *  масштабируют MRV своей дозо-кривой (×1.13–1.24), но капы остаются по
   *  уровню; «на курсе» — прежние BIG-капы. */
  volumeRegime?: VolumeRegime;
  /** Формула ПЕД для канона объёма: doseAwareMrv (тяжесть курса и объём
   *  препаратов из adaptForPEDs). Без него канон спины считался 42/нед →
   *  21/сессию вместо 60/нед → 30/сессию. */
  doseAwareMrv?: number;
  courseIntensity?: string;
  patternId?: string;
  /** Пол профиля: женские минимумы (ягодицы/дельты/bikini-профиль) включаются
   *  только для female + female-шаблона; male-профиль не получает female-логику. */
  sex?: 'male' | 'female';
  /** Способность к bodyweight-упражнениям — фильтр подтягиваний при allocation. */
  bodyweightCapability?: {
    pullUpsStrict?: number;
    chinUpsStrict?: number;
    dipsStrict?: number;
    pushUpsStrict?: number;
    weightedPullUpLoad?: number;
    assistedPullUpLoad?: number;
  };
  /** Суперсеты-антагонисты / одна группа / гигант-сет. */
  supersetMode?: 'none' | 'antagonist' | 'same_muscle' | 'giant';
  /** Схема объёма памп-изоляций: GVT 10×10 / FST-7 / 8×8 Gironda. */
  volumeScheme?: 'standard' | 'gvt' | 'fst7' | 'gironda';
  /** Personal MEV calibration (G8): single landmark resolver for finalize guards. */
  mevCalibration?: import('./bb-mev-calibration.engine').MEVCalibration | null;
  /** Режим ротации (forbid = primary frozen между неделями). */
  rotationMode?: 'forbid' | 'strict' | 'variety';
  /** Высокообъёмный режим — нужен валидатору для тех же капов, что применил сборщик. */
  trainingVolumeMode?: 'standard' | 'high';
  /** false = пользователь явно выбрал «без техник»; не навешивать дефолтные. */
  autoIntensityTechniques?: boolean;
  /** Нормализация/fallback входа — сохраняется в buildContext для UI. */
  inputWarnings?: string[];
}
/** Специализация (методики Библиотеки): RIR-профиль (изоляции целевой мышцы
 *  добиваются до RIR 0-1), икры-спец (темп 2-2-1-0, сеты ≥4), спец-частота
 *  (целевая мышца ≥2×/нед — добавляем изоляции во вторую подходящую сессию). */
const SPEC_FREQ_TAGS: Record<string, string[]> = {
  chest: ['Push', 'Upper'],
  back: ['Pull', 'Upper', 'FullBody'],
  shoulders: ['Push', 'Upper', 'Arms'],
  quads: ['Legs', 'Lower', 'FullBody'],
  hamstrings: ['Legs', 'Lower', 'FullBody'],
  glutes: ['Legs', 'Lower', 'FullBody'],
  biceps: ['Pull', 'Arms', 'FullBody'],
  triceps: ['Push', 'Arms', 'FullBody'],
  calves: ['Legs', 'Lower', 'FullBody'],
  abs: ['FullBody', 'Torso'],
  traps: ['Pull', 'Upper'],
};
/**
 * 26.09.2026 (аудит): неделя под управлением taper/prep/пика (объём уже срезан
 * applyTaperToFinalWeeks / contest-prep). Посты, которые ДОБАВЛЯЮТ объём/RIR
 * (специализация, схемы объёма GVT/FST-7, PPL-гарантия, frequency-guard), должны
 * их пропускать — иначе taper ×0.75/×0.50 откатывается обратно. Паритет с
 * локальными isPrepControlled/isGenericTaperWeek в finalizeBBPlan.
 */
function isTaperPrepOrPeakWeek(w: any): boolean {
  if (!w) return false;
  if (w.peakWeek === true) return true;
  if (w.contestPhase === 'taper' || w.contestPhase === 'peak_week') return true;
  if (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) return true;
  // Аудит 2026-10: общий авто-taper нумерует окно из 3 недель профилем
  // [1.0, 0.75, 0.50]. Первая неделя («вход в пик») объём НЕ режет — гейт на
  // ней не должен срабатывать, иначе fill/PPL-гарантия/top-up её пропускают и
  // план отстаёт от цели объёма. Движок штампует фактический множитель
  // `taperVolumeMult`; гейт работает только при реальной редукции (<1).
  // Недели без штампа (legacy/ручная разметка) — как раньше: флаг = гейт.
  if (w.taper === true || w.taperApplied === true) {
    if (w.taperVolumeMult == null) return true;
    return Number(w.taperVolumeMult) < 1;
  }
  return false;
}
/**
 * G8: единый резолвер ландмарков финализатора. Персональная калибровка
 * (options.mevCalibration) приоритетнее популяционной таблицы - иначе гарды
 * floor/feeder/repair читали один набор цифр, а builder целился в другой.
 * Без калибровки поведение байт-в-байт (calibratedLandmarksFor возвращает
 * популяционный ландмарк).
 */
function lmForFinalize(
  options: { level?: string; mevCalibration?: MEVCalibration | null },
  muscle: string,
): ReturnType<typeof getVolumeLandmarks> {
  try {
    return calibratedLandmarksFor(
      options.level || 'intermediate',
      muscle,
      7,
      options.mevCalibration ?? null,
    ) as ReturnType<typeof getVolumeLandmarks>;
  } catch {
    return getVolumeLandmarks(options.level || 'intermediate', muscle);
  }
}
export function applySpecializationPass(plan: BBPlan, options: BBFinalizeOptions): void {
  const priority = options.priorityMuscles || [];
  const schedule = options.specializationSchedule;
  if (!priority.length && !schedule) return;
  const collapse = (k: string) => WEAK_TO_MUSCLE[k] || k;
  const equipmentOk = (c: any) => {
    if (!options.equipment?.length) return true;
    const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
    if (!eq.length) return true;
    if (eq.includes('bodyweight')) return true;
    return eq.some((e: string) => options.equipment!.includes(e));
  };

  const gradedSet = new Set(options.gradedMuscles || []);
  for (const week of plan.weeks) {
    if (isDeloadLikeWeek(week) || week.phase === 'deload' || (week as any).deload || isTaperPrepOrPeakWeek(week))
      continue;
    const wkExcl = expandExcludedMuscles([
      ...(options.excludedMuscles || []),
      ...(Array.isArray((week as any).excludedMuscles) ? (week as any).excludedMuscles : []),
    ]);
    const weekTargets =
      schedule && schedule.active ? specResForWeekSchedule(schedule, week.week).targets : priority.map(collapse);
    if (!weekTargets.length) continue;
    const targetMuscles = new Set(weekTargets.map(collapse));
    for (const focusMuscle of targetMuscles) {
      if (wkExcl.has(focusMuscle) || gradedSet.has(focusMuscle)) continue;
      const freq = week.sessions.filter((s) =>
        s.exercises.some((e: any) => e.muscle === focusMuscle && !(e as any).warmupActivator),
      ).length;
      if (freq < 2) {
        const tags = SPEC_FREQ_TAGS[focusMuscle];
        if (tags) {
          const target = week.sessions.find(
            (s) =>
              !s.exercises.some((e: any) => e.muscle === focusMuscle && !(e as any).warmupActivator) &&
              tags.some((t) => (s.sessionTag || '').includes(t)),
          );
          if (target) {
            const working = target.exercises.filter((e: any) => !(e as any).warmupActivator);
            const centralizedLimits = finalizeSessionLimits(options, plan);
            const maxEx = options.maxExercises ?? centralizedLimits.maxExercises;
            const maxSessionSets = options.maxWorkingSets ?? centralizedLimits.maxWorkingSets;
            const sessionSets = working.reduce((a: number, e: any) => a + (e.sets || 0), 0);
            const cap = (plan as any).mrvByMuscle?.[focusMuscle];
            const weekDirect = week.sessions
              .flatMap((s) => s.exercises)
              .filter((e: any) => e.muscle === focusMuscle && !(e as any).warmupActivator)
              .reduce((a: number, e: any) => a + (e.sets || 0), 0);
            if (working.length < maxEx && sessionSets + 3 <= maxSessionSets && (!cap || weekDirect + 3 <= cap)) {
              const candMuscle = (c: any) =>
                trueMuscleOf(c) ||
                (/отведен.*бедр|abduction/i.test(c.name || '') ? 'glutes' : null) ||
                (/подъём.*носк|подъем.*носк|calf/i.test(c.name || '') ? 'calves' : null);
              const candidate =
                EXERCISE_CATALOG.find(
                  (c: any) =>
                    candMuscle(c) === focusMuscle &&
                    c.type === 'isolation' &&
                    !working.some((e: any) => e.name === c.name) &&
                    bbLateCandidateOk(c, options, true),
                ) ||
                EXERCISE_CATALOG.find(
                  (c: any) =>
                    candMuscle(c) === focusMuscle &&
                    c.type === 'isolation' &&
                    !working.some((e: any) => e.name === c.name) &&
                    bbLateCandidateOk(c, options, false),
                );
              if (candidate) {
                const baseWeight = options.workMax?.[focusMuscle] || 40;
                const rirAdded = options.level === 'beginner' ? 2 : 1;
                target.exercises.push({
                  muscle: focusMuscle,
                  name: candidate.name,
                  exerciseName: candidate.name,
                  role: 'accessory',
                  character: 'памп',
                  executionProfile: undefined,
                  sets: 3,
                  repsRange: [12, 15],
                  rir: rirAdded,
                  restSeconds: 60,
                  warmupSets: [],
                  workSets: Array.from({ length: 3 }, () => ({
                    reps: 15,
                    rir: rirAdded,
                    weight: Math.round(baseWeight * 0.3 * 10) / 10,
                    restSeconds: 60,
                  })),
                  comment: `Спец-частота 2×/нед: ${candidate.name} (вторая сессия целевой мышцы)`,
                  rationale: 'Специализация: вторая сессия целевой мышцы (частота ≥2×/нед)',
                });
              }
            }
          }
        }
      }
    }
    for (const session of week.sessions) {
      for (const ex of session.exercises) {
        if ((ex as any).warmupActivator) continue;
        const m = collapse(ex.muscle);
        if (!targetMuscles.has(m)) continue;
        // RIR-профиль специализации: изоляции целевой мышцы — RIR 0-1
        // (добивка до отказа, как в методиках массонабора). Определяем по
        // названию, а не по role: при специализации изоляции становятся
        // primary (сведение/махи/разгибания и т.д.), но всё равно добиваются.
        const isIso =
          /разгибан|сгибан|curl|raise|fly|мах|развод|шраг|pushdown|скручив|сведен|отведен|подъём.*бицепс|подъем.*бицепс/i.test(
            ex.name || '',
          );
        const specFloor = options.level === 'beginner' ? 2 : 0;
        if (isIso && (ex.rir ?? 2) > specFloor) {
          // Добивка до RIR 0-1 (для beginner пол безопасности RIR 2).
          const newRir = Math.max(specFloor, Math.min(1, ex.rir ?? 2));
          ex.rir = newRir;
          if (Array.isArray(ex.workSets)) for (const ws of ex.workSets) ws.rir = Math.max(specFloor, newRir);
          if (!ex.comment || !ex.comment.includes('Спец-добивка')) {
            ex.comment =
              (ex.comment || '') +
              (ex.comment ? ' · ' : '') +
              (specFloor >= 2 ? 'Спец-добивка: RIR 2' : 'Спец-добивка: RIR 0-1');
          }
        }
        // Икры-спец: пауза 2с внизу + 2с вверху, сеты ≥4 (12-20 подходов/нед).
        if (ex.muscle === 'calves' && (ex.sets ?? 0) < 4) {
          const cap = (plan as any).mrvByMuscle?.calves;
          const weekDirect = week.sessions
            .flatMap((s) => s.exercises)
            .filter((e: any) => e.muscle === 'calves' && !(e as any).warmupActivator)
            .reduce((a: number, e: any) => a + (e.sets || 0), 0);
          if (!cap || weekDirect + (4 - (ex.sets ?? 0)) <= cap) {
            ex.sets = 4;
            if (Array.isArray(ex.workSets)) {
              const sample = ex.workSets[ex.workSets.length - 1] || { reps: 12, rir: 1, weight: 0, restSeconds: 60 };
              ex.workSets = Array.from({ length: 4 }, () => ({ ...sample, tempo: '2-2-1-0' }));
            }
            if (!ex.comment || !ex.comment.includes('Икры-спец')) {
              ex.comment = (ex.comment || '') + (ex.comment ? ' · ' : '') + 'Икры-спец: пауза 2с внизу + 2с вверху';
            }
          }
        }
        if (ex.muscle === 'calves') {
          for (const ws of ex.workSets || []) ws.tempo = '2-2-1-0';
        }
      }
    }
  }
}

/** Лимит упражнений сессии (10/14/18) применяется пост-фактум: слабые
 *  группы могут привести к перебору в buildSession (спец-слоты), а проходы
 *  только не дают ДОБАВЛЯТЬ сверх лимита. Удаляем лишние: изоляции-дубли
 *  сначала, затем accessory, сохраняя минимум 1 упражнение мышцы.
 *  Optional-добивки («при наличии сил», ⚡) вне капа — не считаются
 *  и никогда не удаляются (не вытесняют обязательную работу). */
function enforceSessionExerciseLimit(plan: BBPlan, options: BBFinalizeOptions): void {
  const iso = (n: string) =>
    /разгибан|сгибан|curl|raise|fly|мах|развод|шраг|pushdown|скручив|отведен|сведен|face.?pull|тяга.*лиц|подъём.*бицепс|подъем.*бицепс|подъём гантел|подъем гантел|наклонн.*скам|incline.*curl|молот|hammer|француз|french|из.?за.*голов|overhead/i.test(
      n,
    );
  // Лимит упражнений — строго из централизованного источника (PPL-aware: 11
  // для натуралов). Локальный флор 12 противоречил валидатору (кап 10→11) и
  // пропускал 11-упражнениевые сессии — убран.
  let maxEx: number;
  if (options.maxExercises != null) {
    maxEx = options.maxExercises;
  } else {
    try {
      const lim = finalizeSessionLimits(options, plan);
      maxEx = lim.maxExercises;
    } catch {
      maxEx =
        options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
          ? 14
          : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 1
            ? 12
            : 10;
    }
  }
  for (const week of plan.weeks) {
    const weekNum = (week as any).week ?? plan.weeks.indexOf(week) + 1;
    const weekSpec = options.specializationSchedule
      ? specResForWeekSchedule(options.specializationSchedule, weekNum)
      : null;
    const isSpecTarget = (muscle: string) => {
      if (!weekSpec || !weekSpec.active) return false;
      const am = WEAK_TO_MUSCLE[muscle] || muscle;
      return (
        weekSpec.weak.includes(muscle) ||
        weekSpec.weak.includes(am) ||
        weekSpec.targets.includes(muscle) ||
        weekSpec.targets.includes(am)
      );
    };
    for (const session of week.sessions) {
      // Валидатор считает ВСЕ рабочие упражнения, включая optional («при наличии
      // сил») — кап сессии должен сходиться и с ним (аудит 2026-10: generic
      // glute_focus_4/fullbody_3 давали 17 при лимите 16: 16 обязательных +
      // optional). Снимаем optional первыми, затем прежняя логика.
      const working = () => session.exercises.filter((e: any) => !(e as any).warmupActivator);
      if (working().length <= maxEx) continue;
      const optionalExs = session.exercises.filter((e: any) => (e as any).optional && !(e as any).warmupActivator);
      for (const ex of optionalExs) {
        if (working().length <= maxEx) break;
        session.exercises = session.exercises.filter((x: any) => x !== ex);
      }
      if (working().length <= maxEx) continue;
      // Изоляции по имени (в спец-планах они primary — но дубли паттернов
      // всё равно лишние), затем accessory-не-изоляции; compound не трогаем.
      const isoRemovable = (ex: any) => iso(ex.name || '');
      let candidates = working()
        .filter(isoRemovable)
        .filter((ex: any) => !isSpecTarget(ex.muscle))
        .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
      for (const ex of candidates) {
        if (working().length <= maxEx) break;
        const count = working().filter((x: any) => x.muscle === ex.muscle).length;
        if (count <= 1) continue;
        session.exercises = session.exercises.filter((x: any) => x !== ex);
      }
      if (working().length > maxEx) {
        // Изоляции с дублем мышцы исчерпаны — удаляем любые изоляции,
        // кроме мелких мышц (calves/abs/forearms/traps — у них нет compound).
        // Специализация — не удаляем цели блока.
        // MGF-слот (+1 частота) — не удаляем: он минимальный (2 сета) и ушёл
        // бы первым, обнуляя фичу; объём держит MRV-кап и fit-бюджет.
        candidates = working()
          .filter(
            (ex: any) =>
              iso(ex.name || '') &&
              !/calves|abs|forearms|traps/.test(ex.muscle) &&
              !isSpecTarget(ex.muscle) &&
              !/MGF\/IGF1 слот/.test(String((ex as any).comment || '')),
          )
          .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
        for (const ex of candidates) {
          if (working().length <= maxEx) break;
          session.exercises = session.exercises.filter((x: any) => x !== ex);
        }
      }
      if (working().length > maxEx) {
        candidates = working()
          .filter((e: any) => e.role === 'accessory' && !isSpecTarget((e as any).muscle))
          .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
        for (const ex of candidates) {
          if (working().length <= maxEx) break;
          const count = working().filter((x: any) => x.muscle === ex.muscle).length;
          if (count <= 1) continue;
          session.exercises = session.exercises.filter((x: any) => x !== ex);
        }
      }
    }
  }
}

/**
 * Финальный реализм-проход (аудит 2026-09, жалоба «Upper на 18 упражнений»):
 * после ВСЕХ аддитивных проходов (фидеры, гарантии головок/частоты, добивки)
 * приводим сессии к практическому виду:
 *  1) число рабочих упражнений ≤ sessionLimitsFor.maxExercises (строго: убираем
 *     дубли-изоляции → самые дешёвые accessory → дубли любых accessory);
 *  2) прямых сетов мышцы за сессию ≤ sessionMuscleRealismCap (Henselmans 9-13 /
 *     Remmert PUOS ≈ 11): режем сеты самых маленьких упражнений мышцы до пола 2,
 *     затем убираем лишние упражнения мышцы (если их >1).
 * Только уменьшение объёма; цели недели специализации неприкосновенны,
 * последнее упражнение мышцы не удаляется.
 */
export function enforceSessionRealism(plan: BBPlan, options: BBFinalizeOptions = {}): void {
  const isIso = (n: string) =>
    /разгибан|сгибан|curl|raise|fly|мах|развод|шраг|pushdown|скручив|отведен|сведен|face.?pull|тяга.*лиц|подъём.*бицепс|подъем.*бицепс|подъём гантел|подъем гантел|наклонн.*скам|incline.*curl|молот|hammer|француз|french|из.?за.*голов|overhead/i.test(
      n,
    );
  let maxEx: number;
  if (options.maxExercises != null) maxEx = options.maxExercises;
  else {
    try {
      maxEx = finalizeSessionLimits(options, plan).maxExercises;
    } catch {
      maxEx =
        options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3 ? 14 : options.level === 'enhanced' ? 12 : 10;
    }
  }
  let maxSets: number;
  if (options.maxWorkingSets != null) maxSets = options.maxWorkingSets;
  else {
    try {
      maxSets = finalizeSessionLimits(options, plan).maxWorkingSets;
    } catch {
      maxSets =
        options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3 ? 40 : options.level === 'enhanced' ? 34 : 24;
    }
  }
  for (const week of plan.weeks) {
    const weekNum = (week as any).week ?? plan.weeks.indexOf(week) + 1;
    const weekSpec = options.specializationSchedule
      ? specResForWeekSchedule(options.specializationSchedule, weekNum)
      : null;
    const isSpecTarget = (muscle: string) => {
      if (!weekSpec || !weekSpec.active) return false;
      const am = WEAK_TO_MUSCLE[muscle] || muscle;
      return (
        weekSpec.weak.includes(muscle) ||
        weekSpec.weak.includes(am) ||
        weekSpec.targets.includes(muscle) ||
        weekSpec.targets.includes(am)
      );
    };
    for (const session of week.sessions) {
      const working = () => session.exercises.filter((e: any) => !(e as any).warmupActivator && !(e as any).optional);
      const uniqueMuscles = new Set(working().map((e: any) => e.muscle));
      // (0) Общий бюджет сетов сессии (maxWorkingSets): режем сеты самых
      // крупных «съедобных» упражнений, не трогая цели специализации и
      // последнее упражнение мышцы. Это прямой ответ на «59 сетов за сессию».
      const totalWorkingSets = () => working().reduce((a: number, e: any) => a + (e.sets || 0), 0);
      const packingSession = !!(session as any).packingApplied;
      let setGuard = 0;
      // FST-7 7-in-1 — назначенный про-протокол: общий бюджет сессии снимается
      // обычными упражнениями, а не схемой (иначе FST-7 терял 7 сетов и методика
      // становилась NO-OP). GVT/Gironda/8×8 держат ≤5 сетов сами — их НЕ исключаем
      // из бюджета (иначе сессия уходит за кап → overflow).
      const isSchemeEx = (e: any) =>
        Number((e as any).schemeAssignedSets) > 0 || /FST-?7|GVT|Gironda|8\s*[x×]\s*8/i.test(String(e.comment || ''));
      const isSchemeHard = isSchemeEx;
      while (!packingSession && totalWorkingSets() > maxSets && setGuard++ < 120) {
        // Приоритет резки (жалоба «Upper 18 упражнений / 59 сетов»): сначала
        // средние/малые мышцы (плечи/икры/пресс/руки) до 4 сетов — у них есть
        // косвенная нагрузка от базы; только затем крупные (по убыванию объёма).
        // Цели специализации неприкосновенны, PPL-минимумы рук сохраняются
        // (в Pull/Push бюджет не переполнен и проход не срабатывает).
        const soft = working()
          .filter(
            (e: any) =>
              !isSchemeEx(e) &&
              sessionMuscleClass((e as any).muscle) !== 'big' &&
              !isSpecTarget((e as any).muscle) &&
              (e.sets || 0) > 4,
          )
          .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
        let victim: any = soft.find((e: any) => e.role === 'accessory' || isIso(e.name || '')) || soft[0] || null;
        if (!victim) {
          const hard = working()
            .filter((e: any) => !isSchemeHard(e) && !isSpecTarget((e as any).muscle) && (e.sets || 0) > 2)
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
          victim = hard.find((e: any) => e.role === 'accessory' || isIso(e.name || '')) || hard[0] || null;
        }
        if (!victim) break;
        victim.sets = (victim.sets || 0) - 1;
        if (Array.isArray(victim.workSets) && victim.workSets.length > victim.sets)
          victim.workSets = victim.workSets.slice(0, victim.sets);
      }
      // (1) Кап сетов мышцы за сессию.
      const byMuscle = new Map<string, any[]>();
      for (const ex of working()) {
        // Группируем по АТРИБУЦИИ ОБЪЁМА (exerciseVolumeContributions) — тем же
        // правилом, что считает MRV: rear delts помечены muscle='shoulders',
        // но объём идёт в delt_rear. Иначе их объём не попадал под кап
        // (beginner ppl: delt_rear 14/нед при MRV 10 → overflow).
        let group = (ex as any).muscle as string;
        try {
          const contribs: any[] = exerciseVolumeContributions(ex as any) as any;
          if (Array.isArray(contribs) && contribs.length > 0 && contribs[0]?.muscle) group = contribs[0].muscle;
        } catch {
          /* оставляем поле muscle */
        }
        const list = byMuscle.get(group) || [];
        list.push(ex);
        byMuscle.set(group, list);
      }
      for (const [muscle, list] of byMuscle) {
        if (isSpecTarget(muscle)) continue;
        // Аудит 2026-09 (Волна 0): кап сессии считается ОТ РЕЦЕПТА мышцы
        // (недельный кап ÷ число её стимулов в неделю), а не из плоской строки
        // «big=16 для всех». Спина с рецептом 60/нед за 2 стимула = 30/сессию;
        // старая строка давала 12-16 и молча схлопывала объём до 2 сетов на
        // упражнение. Рецепт и стимулы берём из weeklyVolume (первую неделю) —
        // это уже пересчитанные по финальному плану числа.
        const vTarget = Number((plan as any).volumeTargets?.[muscle]?.targetSets) || 0;
        const anchorTarget = weeklyCapFor({
          muscle,
          level: options.level,
          trainingYears: options.trainingYears,
          onCourse: options.onCourse,
          courseIntensity: options.courseIntensity,
          doseAwareMrv: options.doseAwareMrv,
          volumeRegime: options.volumeRegime,
        });
        const mrvCapForMuscle = Number((plan as any).mrvByMuscle?.[muscle]) || 0;
        const weeklyTargetRaw = Math.max(vTarget, anchorTarget);
        const weeklyTarget = mrvCapForMuscle > 0 ? Math.min(weeklyTargetRaw, mrvCapForMuscle) : weeklyTargetRaw;
        // Стимулы — за ТЕКУЩУЮ неделю (формула: недельный рецепт ÷ стимулы/нед).
        // Раньше считались по ВСЕМ неделям плана: 2-недельный PPL давал 4 «стимула»
        // вместо 2 → кап сессии делился дважды (грудь 20/4=5 вместо 20/2=10) и
        // realism-проход удалял обязательный горизонтальный жим Push (и сидячую
        // икру Legs) — bb-ppl-invariant «наклон+горизонт»/«стоя+сидя».
        let stimuli = 0;
        for (const s of week.sessions) {
          if (aggregateBBVolume([s])[muscle]?.directSets) stimuli++;
        }
        let cap = 0;
        try {
          cap = prescribedSessionCap({
            muscle,
            weeklyTarget,
            stimuliPerWeek: stimuli,
            level: options.level,
            trainingYears: options.trainingYears,
            onCourse: options.onCourse,
            groupsInSession: uniqueMuscles.size,
          });
        } catch {
          cap = 0;
        }
        if (cap <= 0) continue;
        // PPL-КОНТРАКТ поверх формулы: бицепс/трицепс 8-10, трапы 5 — жёсткие
        // требования дизайна PPL; формула (недельный кап ÷ стимулы) не должна
        // их срезать (bb-ppl-invariant: бицепс 8-10 за Pull-сессию).
        {
          const tag = String((session as any).sessionTag || '');
          const isPull = /Pull|Back/i.test(tag);
          const isPush = /Push|Chest/i.test(tag);
          const PPL_FLOOR: Record<string, number> = {};
          if (isPull) {
            PPL_FLOOR['biceps'] = 8;
            PPL_FLOOR['delt_rear'] = 6;
            PPL_FLOOR['traps'] = 5;
          }
          if (isPush) {
            PPL_FLOOR['triceps'] = 8;
          }
          const floorPpl = PPL_FLOOR[muscle] || 0;
          if (floorPpl > cap) cap = floorPpl;
        }
        let total = list.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        // 1a: срезаем сеты до ПОЛА УПРАЖНЕНИЯ (2 у изоляции / 3 у базового),
        // а не «до 2 у всего подряд» — иначе про-мышца (спина, рецепт 60/нед)
        // молча схлопывалась в 2×6 сетов вместо отведённого ей объёма.
        const floorOf = (e: any) => (e.role === 'primary' || isCompoundEx(e) ? 3 : 2);
        // Схемные упражнения (GVT 5×10 / FST-7 / 8×8) не режем: это назначенная
        // методика, а не «лишний» объём (bb-pro-methods-levels: GVT сохраняет 5 сетов).
        const isSchemeMarked = (e: any) => /GVT|FST-?7|8\s*[x×]\s*8/i.test(String(e.comment || ''));
        const sorted = [...list].sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
        for (const ex of sorted) {
          if (total <= cap) break;
          if (isSchemeMarked(ex)) continue;
          const cut = Math.min((ex.sets || 0) - floorOf(ex), total - cap);
          if (cut > 0) {
            ex.sets = (ex.sets || 0) - cut;
            if (Array.isArray(ex.workSets) && ex.workSets.length > ex.sets) ex.workSets = ex.workSets.slice(0, ex.sets);
            total -= cut;
          }
        }
        // 1b: всё ещё выше капа и упражнений >1 — убираем самое дешёвое
        // (accessory в первую очередь; primary — только если остаётся ≥2).
        while (total > cap && list.length > 1) {
          const sortedList = [...list].sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
          const victim = sortedList.find((e: any) => e.role !== 'primary') || (list.length > 2 ? sortedList[0] : null);
          if (!victim) break;
          session.exercises = session.exercises.filter((x: any) => x !== victim);
          list.splice(list.indexOf(victim), 1);
          total -= victim.sets || 0;
        }
      }
      // (2) Строгий кап числа упражнений (после аддитивных проходов).
      const removeCandidate = (): any | null => {
        const pool = working().filter((e: any) => !isSpecTarget((e as any).muscle));
        const countOf = (m: string) => working().filter((x: any) => (x as any).muscle === m).length;
        const alive = pool.filter((e: any) => countOf((e as any).muscle) > 1);
        if (alive.length === 0) return null;
        const bySets = (a: any, b: any) => (a.sets || 0) - (b.sets || 0);
        return (
          alive
            .filter((e: any) => isIso(e.name || '') && /calves|abs|forearms|traps/.test((e as any).muscle) === false)
            .sort(bySets)[0] ||
          alive.filter((e: any) => e.role === 'accessory' && isIso(e.name || '')).sort(bySets)[0] ||
          alive.filter((e: any) => e.role === 'accessory').sort(bySets)[0] ||
          null
        );
      };
      let guard = 0;
      while (working().length > maxEx && guard++ < 40) {
        const victim = removeCandidate();
        if (!victim) break;
        session.exercises = session.exercises.filter((x: any) => x !== victim);
      }
    }
  }
}

/** Суперсеты-антагонисты: пары грудь↔спина, бицепс↔трицепс, квадры↔хамсы.
 *  Помечаем supersetWith + comment (лимиты не меняются), максимум 3 пары/сессию. */
const ANTAGONIST_PAIRS: Array<[string, string]> = [
  ['chest', 'back'],
  ['back', 'chest'],
  ['biceps', 'triceps'],
  ['triceps', 'biceps'],
  ['quads', 'hamstrings'],
  ['hamstrings', 'quads'],
];

/** Фаза 2.8: закодировать структуру пары — supersetGroup/supersetSlot + rest=0
 *  на первом упражнении (сразу на партнёра, отдых после второго). Детерминизм:
 *  groupId вычисляется из week/session/pair, без module-level счётчика. */
function pairSupersetStructure(a: any, b: any, groupId: number, label: string): void {
  a.supersetWith = b.name;
  b.supersetWith = a.name;
  a.supersetGroup = groupId;
  b.supersetGroup = groupId;
  a.supersetSlot = 0;
  b.supersetSlot = 1;
  // rest=0 на первом: после A1 сразу B1, отдых после B.
  if (Array.isArray(a.workSets)) {
    a.workSets = a.workSets.map((ws: any) => ({ ...ws, restSeconds: 0 }));
  }
  const aLetter = a.supersetSlot === 0 ? 'A' : 'B';
  const bLetter = a.supersetSlot === 0 ? 'B' : 'A';
  const aComment = `🔗 Суперсет с «${b.name}» (${label}) — ${aLetter}→${bLetter}, без отдыха`;
  const bComment = `🔗 Суперсет с «${a.name}» (${label}) — ${aLetter}${bLetter}`;
  a.comment = (a.comment || '') + (a.comment ? ' · ' : '') + aComment;
  b.comment = (b.comment || '') + (b.comment ? ' · ' : '') + bComment;
}

export function markAntagonistSupersets(plan: BBPlan): void {
  for (const week of plan.weeks) {
    if (week.phase === 'deload') continue;
    for (const session of week.sessions) {
      const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
      const paired = new Set<any>();
      let pairs = 0;
      for (const ex of working) {
        if (paired.has(ex)) continue;
        const axA = axialCostOf(ex.name || '');
        const mate = working.find(
          (o: any) =>
            !paired.has(o) &&
            o !== ex &&
            !(axA >= 2 && axialCostOf(o.name || '') >= 2) &&
            ANTAGONIST_PAIRS.some(([a, b]) => a === ex.muscle && b === o.muscle),
        );
        if (!mate) continue;
        pairSupersetStructure(ex, mate, week.week * 100 + (session.weekOffset || 0) * 10 + pairs, 'антагонист');
        paired.add(ex);
        paired.add(mate);
        pairs++;
        if (pairs >= 3) break;
      }
    }
  }
}

/** Суперсеты на ОДНУ группу («пробить»): компаунд + памп-изоляция той же мышцы
 *  без отдыха — пред-истощение базы изоляцией усиливает пампинг/метаболический
 *  стресс целевой группы. Парные compound (primary) ↔ памп-изоляция (accessory).
 *  Максимум 2 пары/сессию, не в deload. Лимиты/объём не меняются. */
export function markSameMuscleSupersets(plan: BBPlan): void {
  for (const week of plan.weeks) {
    if (week.phase === 'deload') continue;
    for (const session of week.sessions) {
      const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
      const paired = new Set<any>();
      const byMuscle: Record<string, any[]> = {};
      for (const ex of working) (byMuscle[ex.muscle] ||= []).push(ex);
      let pairs = 0;
      for (const exs of Object.values(byMuscle)) {
        if (pairs >= 2) break;
        // compound (primary) этой мышцы + её изоляция (по имени — роль может
        // быть primary в спец-планах; «пробить» = база + изоляция одной группы).
        const compound = exs.find((e) => !paired.has(e) && isCompoundEx(e));
        const iso = exs.find(
          (e) =>
            !paired.has(e) && e !== compound && !isCompoundEx(e) && (e.role === 'accessory' || e.character === 'памп'),
        );
        if (!compound || !iso) continue;
        pairSupersetStructure(
          compound,
          iso,
          week.week * 100 + (session.weekOffset || 0) * 10 + pairs + 20,
          'одна группа — добить',
        );
        paired.add(compound);
        paired.add(iso);
        pairs++;
      }
    }
  }
}

/** Pre-exhaust как НАСТОЯЩАЯ пара: изоляция целевой мышцы → её компаунд без отдыха.
 *  Методология pre_exhaust уже ставит изоляцию ПЕРВОЙ (tier -1); здесь помечаем
 *  пару, чтобы пользователь выполнял их подряд (пробить группу пред-истощением). */
export function markPreExhaustPairs(plan: BBPlan): void {
  for (const week of plan.weeks) {
    if (week.phase === 'deload') continue;
    for (const session of week.sessions) {
      const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
      if (working.length < 2) continue;
      // Целевой компаунд дня = первый primary+тяж compound (не занятый другим суперсетом).
      const compound = working.find(
        (e) => e.role === 'primary' && e.character === 'тяж' && isCompoundEx(e) && !e.supersetWith,
      );
      if (!compound) continue;
      const muscle = compound.muscle;
      // Изоляция той же мышцы, идущая ПЕРЕД компаундом (pre-exhaust).
      const iso = working.find(
        (e) =>
          e !== compound &&
          e.muscle === muscle &&
          !isCompoundEx(e) &&
          working.indexOf(e) < working.indexOf(compound) &&
          !e.supersetWith,
      );
      if (!iso) continue;
      // Пред-истощение: изоляция идёт ПЕРВОЙ, компаунд сразу за ней (rest=0 на изоляции).
      // Маркер '⚡ Пред-истощение: без отдыха →' — контракт тестов/UI (f06c841b7);
      // pairSupersetStructure пишет только '🔗 Суперсет' (F2.8), маркер добавляем.
      pairSupersetStructure(iso, compound, week.week * 100 + (session.weekOffset || 0) * 10 + 40, 'пред-истощение');
      if (!String((iso as any).comment || '').includes('Пред-истощение')) {
        (iso as any).comment =
          `${(iso as any).comment || ''} · ⚡ Пред-истощение: без отдыха → «${compound.name}»`.replace(/^\s*·\s*/, '');
      }
    }
  }
}

/** Post-exhaust как реальная связка: основной компаунд → его изоляция с переходом 30-45с. */
export function markPostExhaustPairs(plan: BBPlan): void {
  for (const week of plan.weeks) {
    if (week.phase === 'deload') continue;
    for (const session of week.sessions) {
      const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
      if (working.length < 2) continue;
      const compound = working.find((e) => e.role === 'primary' && isCompoundEx(e) && !e.supersetWith);
      if (!compound) continue;
      const iso = working.find(
        (e) => e !== compound && e.muscle === compound.muscle && !isCompoundEx(e) && !e.supersetWith,
      );
      if (!iso) continue;
      compound.restSeconds = 40;
      if (Array.isArray(compound.workSets))
        compound.workSets = compound.workSets.map((ws: any) => ({ ...ws, restSeconds: 40 }));
      pairSupersetStructure(compound, iso, week.week * 100 + (session.weekOffset || 0) * 10 + 45, 'post-exhaust');
      if (!String((compound as any).comment || '').includes('Post-exhaust')) {
        (compound as any).comment =
          `${(compound as any).comment || ''} · 🎯 Post-exhaust: добивка без длинной паузы (40с) → «${iso.name}»`.replace(
            /^\s*·\s*/,
            '',
          );
      }
    }
  }
}

/** Убрать точные дубли упражнений в сессии («две тяги подряд»): оставляем первое
 *  (после упорядочивания — обычно primary/тяжелее). Разминка не трогается. */
function dedupeExactExercises(plan: BBPlan): void {
  for (const week of plan.weeks)
    for (const session of week.sessions) {
      const seen = new Set<string>();
      session.exercises = session.exercises.filter((e: any) => {
        if ((e as any).warmupActivator) return true;
        const key = `${e.muscle}:${e.name}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
}

/** Гигант-сет: 3 упражнения ОДНОЙ группы (компаунд + 2 изоляции) подряд без отдыха.
 *  Метод для опытных (advanced/enhanced). Максимум 1 гигант-сет/сессию, не в deload.
 *  Только помечаем комментарием — объём/лимиты не меняются. */
export function markGiantSets(plan: BBPlan): void {
  for (const week of plan.weeks) {
    if (week.phase === 'deload') continue;
    for (const session of week.sessions) {
      const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
      const byMuscle: Record<string, any[]> = {};
      for (const ex of working) (byMuscle[ex.muscle] ||= []).push(ex);
      let done = false;
      for (const exs of Object.values(byMuscle)) {
        if (done) break;
        if (exs.length < 3) continue;
        const compound = exs.find((e) => isCompoundEx(e));
        const others = exs.filter((e) => e !== compound);
        if (!compound || others.length < 2) continue;
        // Гигант-сет — 3 упражнения ОДНОЙ группы: база + 2 других движения
        // группы (изоляции в приоритете; в спец-планах изоляции могут быть
        // primary — это не отменяет методику).
        const isos = others.filter((e) => !isCompoundEx(e));
        const members = [compound, ...(isos.length >= 2 ? isos.slice(0, 2) : others.slice(0, 2))];
        const label = members.map((e) => e.name).join(' → ');
        const groupId = week.week * 100 + (session.weekOffset || 0) * 10 + 70;
        members.forEach((m, idx) => {
          m.supersetGroup = groupId;
          m.supersetSlot = idx;
          if (idx < members.length - 1 && Array.isArray(m.workSets)) {
            for (const ws of m.workSets) ws.restSeconds = 0;
          }
          m.comment =
            (m.comment || '') +
            (m.comment ? ' · ' : '') +
            `🔄 Гигант-сет: ${label} — 3 упражнения одной группы без отдыха`;
        });
        done = true;
      }
    }
  }
}

/** Схемы объёма памп-дней: суммарный target на мышцу распределяется по
 *  памп-изоляциям сессии (cap 5 сетов/упражнение сохраняется).
 *  Волна-3.4: единый источник — REP_SCHEMES (repRange/rest/имя): GVT = ровно
 *  10×10 (ранее reps[1]=12 → фактически 12 повторов), Gironda = 8×8 (было 10). */
const VOLUME_SCHEMES: Record<
  string,
  { target: number; reps: [number, number]; rest: number; label: string; tempo: string }
> = {
  gvt: {
    target: 10,
    reps: REP_SCHEMES.gvt.repRange,
    rest: REP_SCHEMES.gvt.restSec,
    label: REP_SCHEMES.gvt.nameRu,
    tempo: REP_SCHEMES.gvt.tempo,
  },
  fst7: {
    target: 7,
    reps: REP_SCHEMES.fst7.repRange,
    rest: REP_SCHEMES.fst7.restSec,
    label: REP_SCHEMES.fst7.nameRu,
    tempo: REP_SCHEMES.fst7.tempo,
  },
  gironda: {
    target: 8,
    reps: REP_SCHEMES.gironda_8x8.repRange,
    rest: REP_SCHEMES.gironda_8x8.restSec,
    label: REP_SCHEMES.gironda_8x8.nameRu,
    tempo: REP_SCHEMES.gironda_8x8.tempo,
  },
};
/** Применить схему объёма к одному упражнению (сеты/reps/отдых/темп/workSets/коммент). */
function assignSchemeSets(
  ex: any,
  sets: number,
  cfg: { reps: [number, number]; rest: number; label: string; tempo?: string },
  weightScale = 1,
): void {
  if (cfg.tempo) {
    (ex as any).tempoSpec = cfg.tempo;
    if (Array.isArray(ex.workSets)) ex.workSets = ex.workSets.map((ws: any) => ({ ...ws, tempo: cfg.tempo }));
  }
  const needsUpdate =
    sets !== ex.sets ||
    !ex.repsRange ||
    ex.repsRange[0] !== cfg.reps[0] ||
    ex.repsRange[1] !== cfg.reps[1] ||
    ex.restSeconds !== cfg.rest ||
    Number((ex as any).schemeAssignedSets) !== sets;
  if (needsUpdate) {
    ex.sets = sets;
    ex.repsRange = cfg.reps;
    ex.restSeconds = cfg.rest;
    (ex as any).schemeAssignedSets = sets;
    (ex as any).schemeLabel = cfg.label;
    const applyWeightScale = weightScale !== 1 && !(ex as any).__schemeWeightScaled;
    if (Array.isArray(ex.workSets) && ex.workSets.length > 0) {
      const sample = ex.workSets[ex.workSets.length - 1];
      const scaledW =
        applyWeightScale && Number(sample.weight) > 0
          ? Math.max(5, Math.round(Number(sample.weight) * weightScale * 10) / 10)
          : sample.weight;
      ex.workSets = Array.from({ length: sets }, () => ({
        ...sample,
        weight: scaledW,
        reps: cfg.reps[1],
        restSeconds: cfg.rest,
        ...(cfg.tempo ? { tempo: cfg.tempo } : {}),
      }));
    }
    if (applyWeightScale) {
      (ex as any).__schemeWeightScaled = true;
      if (Array.isArray(ex.warmupSets) && ex.warmupSets.length > 0) {
        ex.warmupSets = ex.warmupSets.map((ws: any) => ({
          ...ws,
          ...(Number.isFinite(Number(ws?.load))
            ? { load: Math.max(0, Math.round(Number(ws.load) * weightScale * 2) / 2) }
            : {}),
          ...(Number.isFinite(Number(ws?.weight))
            ? { weight: Math.max(0, Math.round(Number(ws.weight) * weightScale * 2) / 2) }
            : {}),
        }));
      }
    }
    if (!String(ex.comment || '').includes(cfg.label)) {
      ex.comment =
        (ex.comment || '') +
        (ex.comment ? ' · ' : '') +
        `${cfg.label} (${sets}×${cfg.reps[0]}-${cfg.reps[1]}, отдых ${cfg.rest}с)`;
    }
    (ex as any).schemeBaseComment = ex.comment;
  }
}

/**
 * D-1b + G + H: комментарий схемы не должен обещать больше (или меньше), чем
 * осталось сетов. Реализация вынесена в `bb-scheme-comment-reconcile` — иначе
 * bb-autocoach (авто-регуляция объёма) и bb-finalize дают цикл импортов.
 * Здесь остаётся ре-экспорт: публичный API `bb-finalize` не менялся.
 */
export { reconcileSchemeComments } from './bb-scheme-comment-reconcile';

export function applyVolumeScheme(plan: BBPlan, scheme: string, opts?: { fst7Seven?: boolean }): void {
  const cfg = VOLUME_SCHEMES[scheme];
  if (!cfg) return;
  const caps = (plan as any).mrvByMuscle || {};
  const isClassical = scheme === 'gvt' || scheme === 'gironda';
  const redistributes = (scheme === 'fst7' && !!opts?.fst7Seven) || isClassical;
  const fst7MrvSkips: string[] = [];
  const fst7Overflow: Array<{ muscle: string; extra: number }> = [];
  for (const week of plan.weeks) {
    if (isDeloadLikeWeek(week) || week.phase === 'deload' || (week as any).deload || isTaperPrepOrPeakWeek(week))
      continue;
    const weekDirect: Record<string, number> = {};
    for (const s of week.sessions)
      for (const e of s.exercises) {
        if ((e as any).warmupActivator) continue;
        weekDirect[e.muscle] = (weekDirect[e.muscle] || 0) + (e.sets || 0);
      }
    const schemeApplied = new Set<string>();
    const musclesWithPumpAccessory = new Set<string>();
    for (const s of week.sessions) {
      for (const e of s.exercises) {
        if (!(e as any).warmupActivator && e.role === 'accessory' && e.character === 'памп') {
          musclesWithPumpAccessory.add(e.muscle);
        }
      }
    }
    const sessionsByPref = isClassical
      ? [...week.sessions]
      : [
          ...week.sessions.filter((s) => s.character === 'памп'),
          ...week.sessions.filter((s) => s.character !== 'памп'),
        ];
    for (const session of sessionsByPref) {
      const byMuscle: Record<string, any[]> = {};
      for (const ex of session.exercises) {
        if ((ex as any).warmupActivator) continue;
        if (!isClassical && ex.role !== 'accessory') continue;
        if (!isClassical && ex.character !== 'памп' && musclesWithPumpAccessory.has(ex.muscle)) continue;
        if (['forearms', 'abs', 'calves', 'traps'].includes(ex.muscle)) continue;
        (byMuscle[ex.muscle] ||= []).push(ex);
      }
      for (const exs of Object.values(byMuscle)) {
        const muscle = exs[0].muscle;
        if (schemeApplied.has(muscle)) continue;
        const cap = caps[muscle];
        if (cap && !redistributes) {
          const oldIsolation = exs.reduce((a: number, e: any) => a + (e.sets || 0), 0);
          const newTotal = (weekDirect[muscle] || 0) - oldIsolation + cfg.target;
          if (newTotal > cap) {
            if (scheme === 'fst7') fst7MrvSkips.push(muscle);
            continue;
          }
          let weekIndirect = 0;
          for (const s of week.sessions)
            for (const e of s.exercises) {
              if ((e as any).warmupActivator) continue;
              weekIndirect += indirectToMuscle(e, muscle);
            }
          if (newTotal + weekIndirect > cap * BB_MRV_TOLERANCE) {
            if (scheme === 'fst7') fst7MrvSkips.push(muscle);
            continue;
          }
        }
        // Классический GVT (10×10 ~60% 1RM) / Gironda (8×8 ~60% 1RM): одно главное движение мышцы.
        if (isClassical) {
          const mainEx =
            exs.find((e) => e.role === 'primary' && isCompoundEx(e)) || exs.find((e) => isCompoundEx(e)) || exs[0];
          if (
            !isCompoundEx(mainEx) &&
            ['hamstrings', 'quads', 'glutes', 'chest', 'back', 'shoulders'].includes(muscle)
          ) {
            continue;
          }
          const before = Number((mainEx as any).sets) || 0;
          const potentialDonors = week.sessions
            .flatMap((s) => s.exercises)
            .filter(
              (e: any) =>
                e !== mainEx &&
                !(e as any).warmupActivator &&
                e.muscle === muscle &&
                Number((e as any).schemeAssignedSets || 0) === 0,
            );
          const cuttable = potentialDonors.reduce((acc: number, d: any) => {
            const floor = d.role === 'primary' ? 3 : 2;
            return acc + Math.max(0, (Number(d.sets) || 0) - floor);
          }, 0);
          const rawAdd = Math.max(0, cfg.target - before);
          const projectedDirect = (weekDirect[muscle] || 0) + rawAdd - Math.min(rawAdd, cuttable);
          if (cap) {
            let weekIndirect = 0;
            for (const s of week.sessions)
              for (const e of s.exercises) {
                if ((e as any).warmupActivator) continue;
                weekIndirect += indirectToMuscle(e, muscle);
              }
            if (projectedDirect + weekIndirect > cap * BB_MRV_TOLERANCE) continue;
          }
          schemeApplied.add(muscle);
          const loadMult = scheme === 'gvt' ? 0.8 : 0.78;
          assignSchemeSets(mainEx, cfg.target, cfg, loadMult);
          let need = cfg.target - before;
          if (need > 0) {
            const donors = week.sessions
              .flatMap((s) => s.exercises)
              .filter(
                (e: any) =>
                  e !== mainEx &&
                  !(e as any).warmupActivator &&
                  e.muscle === muscle &&
                  Number((e as any).schemeAssignedSets || 0) === 0,
              )
              .sort(
                (a: any, b: any) =>
                  (a.role === 'accessory' ? -1 : 1) - (b.role === 'accessory' ? -1 : 1) ||
                  (b.sets || 0) - (a.sets || 0),
              );
            for (const d of donors as any[]) {
              if (need <= 0) break;
              const floor = d.role === 'primary' ? 3 : 2;
              const cut = Math.min(need, Math.max(0, (Number(d.sets) || 0) - floor));
              if (cut > 0) {
                d.sets = (Number(d.sets) || 0) - cut;
                if (Array.isArray(d.workSets) && d.workSets.length > d.sets) d.workSets = d.workSets.slice(0, d.sets);
                need -= cut;
              }
            }
          }
          continue;
        }
        schemeApplied.add(muscle);
        if (scheme === 'fst7' && opts?.fst7Seven) {
          const fin = [...exs].reverse().find((e) => (e as any).role === 'accessory') || exs[exs.length - 1];
          const before = Number((fin as any).sets) || 0;
          assignSchemeSets(fin, 7, cfg);
          // Финишер не должен ДОБАВЛЯТЬ недельный объём: FST-7 — это
          // перераспределение сетов мышцы на одно упражнение, а не +3 сверху.
          // Иначе недельный бюджет-проход в финализаторе честно видел overflow и
          // срезал финишер обратно до 2-4 сетов — обещанные 7 не доживали до
          // плана (замер: 17/17 финишеров урезаны, схема = NO-OP). Дельту
          // снимаем с ДРУГИХ упражнений этой мышцы в той же неделе, соблюдая пол
          // (3 у базы / 2 у изоляции), — недельный объём мышцы остаётся прежним.
          let need = 7 - before;
          if (need > 0) {
            const donors = week.sessions
              .flatMap((s) => s.exercises)
              .filter(
                (e: any) =>
                  e !== fin &&
                  !(e as any).warmupActivator &&
                  e.muscle === muscle &&
                  !/FST-7/.test(String(e.comment || '')),
              )
              .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
            for (const d of donors as any[]) {
              if (need <= 0) break;
              const floor = d.role === 'primary' ? 3 : 2;
              const cut = Math.min(need, Math.max(0, (Number(d.sets) || 0) - floor));
              if (cut > 0) {
                d.sets = (Number(d.sets) || 0) - cut;
                if (Array.isArray(d.workSets) && d.workSets.length > d.sets) d.workSets = d.workSets.slice(0, d.sets);
                need -= cut;
              }
            }
          }
          // Доноров не хватило — объём вырос. Не прячем это: оверрич допустим,
          // но должен быть виден тренеру и в rationale плана.
          if (need > 0) fst7Overflow.push({ muscle, extra: need });
          continue;
        }
        let remaining = cfg.target;
        for (const ex of exs) {
          if (remaining <= 0) break;
          // FST-7/GVT/8×8 дают target сетов на мышцу, распределяя по упражнениям
          // с капом 5 сетов/упражнение (инвариант). FST-7: 5+2, GVT: 5+5.
          const sets = Math.min(5, remaining);
          if (sets < 2) break;
          assignSchemeSets(ex, sets, cfg);
          remaining -= sets;
        }
      }
    }
  }
  if (scheme === 'fst7' && fst7MrvSkips.length) {
    const uniq = [...new Set(fst7MrvSkips)].map((m) => MUSCLE_RU_SHORT[m] || m).join(', ');
    const line = `📐 FST-7 (5+2) не применён на ${uniq}: мышца уже на MRV недели. Режим «7 в одном» объём не добавляет и применяется всегда; если нужен именно он — включите 7-сетовый финишер (enhanced, без joint-guard).`;
    const rat = ((plan as any).rationale ||= []);
    if (!rat.includes(line)) rat.push(line);
  }
  if (scheme === 'fst7' && fst7Overflow.length) {
    const uniq = [...new Set(fst7Overflow.map((o) => MUSCLE_RU_SHORT[o.muscle] || o.muscle))].join(', ');
    const total = fst7Overflow.reduce((a, b) => a + b.extra, 0);
    const line = `📐 FST-7 (${uniq}): финишер получил 7 подходов, доноров не хватило — недельный объём вырос на ${ruCount(total, RU_SETS)}. Это осознанный оверрич на блок: следите за восстановлением и силовыми.`;
    const rat = ((plan as any).rationale ||= []);
    if (!rat.includes(line)) rat.push(line);
  }
}

function addAdaptiveMEVFeeders(plan: BBPlan, options: BBFinalizeOptions): void {
  if (!options.level) return;
  const excluded = new Set(options.excludedExercises || []);
  const excludedMuscles = new Set(options.excludedMuscles || []);
  const gradedMuscles = new Set(options.gradedMuscles || []);
  const equipment = normalizeEquipmentIds(options.equipment || []);
  const candidates = EXERCISE_CATALOG.filter((candidate) => {
    if (
      (candidate.type !== 'isolation' && (candidate as any).exerciseType !== 'isolation') ||
      bbExerciseTier(candidate) > 2
    )
      return false;
    if (excluded.has(candidate.id) || excluded.has(candidate.name)) return false;
    if (excludedMuscles.has(candidate.group) || excludedMuscles.has(trueMuscleOf(candidate) || '')) return false;
    if (options.avoidAxialLoad && isAxialLoadExercise(candidate as any)) return false;
    if (isMobilityRestricted(candidate, options.mobilityRestrictions)) return false;
    if (equipment.length > 0 && !equipmentAllows(equipment, candidate.equipment as any)) return false;
    return trueMuscleOf(candidate) !== null;
  });
  const muscles = [...new Set(candidates.map((candidate) => trueMuscleOf(candidate) || ''))].filter(Boolean);
  for (const week of plan.weeks) {
    // Волна 5.3: единый структурный детектор разгрузки (флаг/фаза/deload;
    // комментарий — только legacy-фолбэк для планов из storage).
    if (isDeloadLikeWeek(week)) continue;
    // Аудит-2 (идемпотентность revalidate): taper-недели — намеренно сниженный
    // объём; добор до MEV отменял бы taper (на повторной финализации +15-23
    // сета в taper-неделях).
    if ((week as any).taperApplied === true || (week as any).taper === true) continue;
    const donors = tradeoffDonorsForWeek(options, week.week);
    const weekVolume = aggregateBBVolume(week.sessions);
    // P2-8 (аудит 2026-11): объём «плеч» в отчёте живёт ТРЕМЯ ключами
    // (delt_front/mid/rear), `shoulders` — только агрегат, поэтому прямой
    // `weekVolume['shoulders']` видел 0–4 сета при 8–12 реальных и добивал
    // группу заново (UL4enh: пресс-жим в добавку поверх накормленных пучков).
    const groupEffectiveOf = (muscle: string): number => {
      if (muscle !== 'shoulders') return weekVolume[muscle]?.effectiveSets || 0;
      return ['shoulders', 'delt_front', 'delt_mid', 'delt_rear'].reduce(
        (a, k) => a + (weekVolume[k]?.effectiveSets || 0),
        0,
      );
    };
    // Prioritize muscles by target-volume deficit (target vs effective), not just MEV.
    const deficitByMuscle = muscles
      .filter((muscle) => !donors.has(muscle))
      .map((muscle: string) => {
        const landmarks = lmForFinalize(options, muscle);
        const effectiveSets = groupEffectiveOf(muscle);
        const target = plan.volumeTargets?.[muscle];
        const targetSets = target?.targetSets ?? landmarks?.mav ?? 0;
        const mev = landmarks?.mev ?? 0;
        const deficit = Math.max(0, targetSets - effectiveSets);
        const mevDeficit = Math.max(0, mev - effectiveSets);
        return { muscle, landmarks, effectiveSets, target, targetSets, deficit, mevDeficit };
      })
      .filter((item) => item.landmarks && item.mevDeficit > 0)
      .sort((a: any, b: any) => b.deficit - a.deficit || b.mevDeficit - a.mevDeficit);

    for (const { muscle, landmarks, effectiveSets, target } of deficitByMuscle) {
      if (!landmarks || effectiveSets >= landmarks.mev) continue;
      // Щадящий режим: градированная травма намеренно снижает объём —
      // feeder-добивка до MEV отменяет снижение, пропускаем.
      if (gradedMuscles.has(muscle)) continue;
      // Интеграция с builder-feeder: если мышца уже получила MEV coverage
      // (builder-путь, до normalize) — finalize не дублирует свою добивку.
      const weekHasBuilderFeeder = week.sessions.some((s) =>
        s.exercises.some(
          (e) => /MEV coverage/.test(e.rationale || '') && bbMuscleGroup(e.muscle) === bbMuscleGroup(muscle),
        ),
      );
      if (weekHasBuilderFeeder) continue;
      const session = week.sessions.find((item) =>
        item.exercises.some(
          (exercise) =>
            (trueMuscleOf({
              name: exercise.name,
              muscle: exercise.muscle,
              type: (exercise as any).exerciseType,
            } as any) || exercise.muscle) === muscle,
        ),
      );
      if (!session || session.exercises.length >= (options.feederMaxExercises ?? 10)) continue;
      // Feeder volume is capped by MEV deficit, not full target deficit,
      // to avoid overloading the session with isolation feeders.
      let remaining = Math.max(0, landmarks.mev - effectiveSets);
      const sessionVolume = aggregateBBVolume([session])[muscle]?.directSets || 0;
      const maxSetsPerSession =
        target?.maxSetsPerSession ?? Math.max(2, Math.ceil(landmarks.mrv / Math.max(1, target?.frequency || 1)));
      remaining = Math.min(remaining, Math.max(0, maxSetsPerSession - sessionVolume));
      if (remaining <= 0) continue;
      const used = new Set(session.exercises.map((exercise) => exercise.name));
      const baseWeight = options.workMax?.[muscle] || 50;
      const weight = Math.max(5, Math.round(baseWeight * 0.3 * 10) / 10);
      // Интеграция с allocation: максимум 2 feeder-слота на мышцу (3+ одинаковых
      // изоляций = мусор); deficit разбивается: первый слот до 5 сетов (cap),
      // второй — остаток (макс. 3).
      let feederSlots = 0;
      // Строгий A/B: избегаемый паттерн — в конец очереди (мягко — добивка
      // до MEV обязана встать, но выбираем не-avoided при наличии).
      const sessAvoid: string[] = (session as any)?.abAvoidPatterns || [];
      const feederQueue = candidates.filter((item) => trueMuscleOf(item) === muscle && !used.has(item.name));
      if (sessAvoid.length > 0) {
        feederQueue.sort((a, b) => {
          let pa = 0,
            pb = 0;
          try {
            if (sessAvoid.includes(derivePattern(a))) pa = 1;
            if (sessAvoid.includes(derivePattern(b))) pb = 1;
          } catch {
            /* одно упражнение не ломает добивку */
          }
          return pa - pb;
        });
      }
      for (const candidate of feederQueue) {
        if (remaining <= 0 || session.exercises.length >= (options.feederMaxExercises ?? 10) || feederSlots >= 2) break;
        // remaining — float (effectiveSets из aggregateBBVolume несёт косвенные
        // доли); без округления второй слот пушит sets=2.4000000000000004 →
        // sets_mismatch валидатора (female-beginner матрица).
        const sets =
          feederSlots === 0
            ? Math.min(5, Math.max(2, Math.ceil(remaining / 2)))
            : Math.min(3, Math.max(2, Math.round(remaining)));
        if (sets < 2) break;
        const workSets = Array.from({ length: sets }, () => ({
          reps: 15,
          rir: 3,
          weight,
          tempo: '3-0-1-0',
          restSeconds: 45,
        }));
        session.exercises.push({
          muscle,
          name: candidate.name,
          exerciseName: candidate.name,
          role: 'accessory',
          character: 'памп',
          sets,
          repsRange: [12, 20],
          rir: 3,
          workSets,
          tempoSpec: '3-0-1-0',
          restSeconds: 45,
          comment: `Добивка до минимума MEV: ${sets}×12-20 (RIR 3, темп 3-0-1-0, отдых 45с) для покрытия минимума MEV ${ruCount(landmarks.mev, RU_SETS)} @${weight} кг; лимит сессии ${maxSetsPerSession}. Дефицит до цели: ${ruCount(target ? target.targetSets - effectiveSets : 0, RU_SETS)} — добивка даёт базовый стимул, не перегружая.`,
          rationale: `Авто-добивка до MEV для «${muscle}»: добавлен ${candidate.name} ${sets}×12-20 — минимум для роста, без перегрузки`,
          warmupSets: [],
        });
        used.add(candidate.name);
        remaining -= sets;
        feederSlots += 1;
      }
    }
  }
}

/**
 * Один проход вместо `filter(...).sort(...)[0]`.
 *
 * Прежний код вызывал `replacementScore` внутри компаратора — O(n log n)
 * вызовов классификаторов на каждую замену упражнения. Здесь score считается
 * ровно один раз на кандидата, победитель — первый с максимальным счётом
 * (как у стабильной сортировки).
 */
function bestReplacementFor<T>(
  candidates: readonly T[],
  score: (c: T) => number,
  ok: (c: T) => boolean,
): T | undefined {
  let best: T | undefined;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    if (!ok(candidate)) continue;
    const value = score(candidate);
    if (value > bestScore) {
      bestScore = value;
      best = candidate;
    }
  }
  return best;
}

function applyControlledAccessoryRotation(
  plan: BBPlan,
  options: Pick<
    BBFinalizeOptions,
    | 'equipment'
    | 'excludedExercises'
    | 'avoidAxialLoad'
    | 'excludedMuscles'
    | 'mobilityRestrictions'
    | 'level'
    | 'rotationMode'
  > = {},
): void {
  if (options.rotationMode === 'forbid') return;
  const optionsEquipment = options.equipment || [];
  const excluded = new Set(options.excludedExercises || []);
  const excludedMuscles = new Set(options.excludedMuscles || []);
  const usedNames = new Set<string>();
  const previousPatternByMuscle = new Map<string, string>();
  for (const week of plan.weeks) {
    const phase = String((week as any).phase || '').toLowerCase();
    for (const session of week.sessions) {
      for (const exercise of session.exercises) {
        if (exercise.role === 'primary') continue;
        const pattern = derivePattern(exercise);
        const previousPattern = previousPatternByMuscle.get(exercise.muscle);
        if (previousPattern && previousPattern === pattern) {
          const equipmentOf = (name: string): string => {
            const value = name.toLowerCase();
            if (/кроссовер|блок|кабел|трос/.test(value)) return 'cable';
            if (/гантел/.test(value)) return 'dumbbell';
            if (/штанг/.test(value)) return 'barbell';
            if (/тренажёр|тренажер|машин/.test(value)) return 'machine';
            return 'other';
          };
          const phaseEquipment =
            phase === 'accumulation'
              ? ['machine', 'cable', 'dumbbell']
              : phase === 'deload'
                ? ['machine', 'cable', 'bodyweight']
                : ['barbell', 'smith', 'machine', 'dumbbell'];
          const replacementScore = (candidate: (typeof EXERCISE_CATALOG)[number]): number => {
            const eq = String(candidate.equipment || '').toLowerCase();
            const phaseIndex = phaseEquipment.findIndex((preferred) => eq.includes(preferred));
            const sameEquipment = eq === equipmentOf(exercise.name) ? 1 : 0;
            const canonical = bbExerciseTier(candidate) === 1 ? 2 : 0;
            const phaseBonus = phaseIndex < 0 ? 0 : (phaseEquipment.length - phaseIndex) * 3;
            return phaseBonus + sameEquipment + canonical;
          };
          const replacement = bestReplacementFor(catalogByMuscle(exercise.muscle), replacementScore, (candidate) => {
            if (isBBJunk(candidate) || !isPoolAllowed(options.level, candidate)) return false;
            if (excluded.has(candidate.id) || excluded.has(candidate.name)) return false;
            if (excludedMuscles.has(candidate.group) || excludedMuscles.has(trueMuscleOf(candidate) || ''))
              return false;
            if (options.avoidAxialLoad && isAxialLoadExercise(candidate as any)) return false;
            if (isMobilityRestricted(candidate, options.mobilityRestrictions)) return false;
            if (usedNames.has(candidate.name) || bbExerciseTier(candidate) > 2) return false;
            if (trueMuscleOf(candidate) !== exercise.muscle) return false;
            // Ротация не меняет КЛАСС движения на ПЛЕЧАХ: замена «Жим гантелей
            // сидя» (компаунд) на «Обратные сведения в тренажёре» (изоляция
            // задней дельты) оставляла день без жима и давала третью
            // `isolation_shoulders` в сессии — замер phul_4/beginner/mass,
            // `audit_full_matrix` краснел (3 изоляции плеч).
            // Область — только плечи/дельты: на других мышцах фильтр резал
            // легитимную ротацию того же класса и менял indirect-бюджеты
            // (замер fullbody_2/beginner/mass: chest-добивка не ротировалась,
            // трицепс получал 7.6 > кап 6.9 против 6.7 на базе).
            // Класс определяется по ИМЕНИ + типу каталога (как в аудит-матрице):
            // у упражнения в плане поля `type` нет, и derivePattern без него уводил
            // «Разгибания ног в тренажёре» в 'squat'.
            const shoulderScope = exercise.muscle === 'shoulders' || /^delt_/.test(String(exercise.muscle));
            if (shoulderScope) {
              const patOf = (name: string, typeHint?: string): string => {
                const cat = EXERCISE_CATALOG.find((c: any) => c.name === name);
                const type = typeHint || String((cat as any)?.type || '');
                return derivePattern({ name, group: exercise.muscle, type: type || undefined } as any);
              };
              const curClass = /^isolation/.test(
                patOf(exercise.name, String((exercise as any).type || (exercise as any).exerciseType || '')),
              );
              const candClass = /^isolation/.test(patOf(candidate.name, String((candidate as any).type || '')));
              if (curClass !== candClass) return false;
            }
            if (optionsEquipment.length > 0) {
              const candidateEquipment = Array.isArray(candidate.equipment)
                ? candidate.equipment
                : [String(candidate.equipment || '')];
              if (candidateEquipment.length > 0 && !candidateEquipment.some((item) => optionsEquipment.includes(item)))
                return false;
            }
            if (derivePattern(candidate) === pattern && equipmentOf(candidate.name) === equipmentOf(exercise.name))
              return false;
            return (
              candidate.type === 'isolation' ||
              (exercise as any).type === 'compound' ||
              (exercise as any).exerciseType === 'compound'
            );
          });
          if (replacement) {
            const oldName = exercise.name;
            const oldEquipment = equipmentOf(oldName);
            const newEquipment = equipmentOf(replacement.name);
            const equipmentLoadRatio: Record<string, number> = {
              barbell: 1,
              smith: 0.9,
              dumbbell: 0.8,
              machine: 0.85,
              cable: 0.8,
              bodyweight: 0.7,
              other: 1,
            };
            const oldRatio = equipmentLoadRatio[oldEquipment] || 1;
            const newRatio = equipmentLoadRatio[newEquipment] || 1;
            const loadRatio = newRatio / oldRatio;
            exercise.name = replacement.name;
            exercise.exerciseName = replacement.name;
            exercise.workSets = (exercise.workSets || []).map((set) => ({
              ...set,
              weight: Math.round(set.weight * loadRatio * 10) / 10,
            }));
            exercise.comment = [
              exercise.comment?.replace(/\.\s*$/, ''),
              `Оборудование ротации: ${oldEquipment} → ${newEquipment}; вес скорректирован ×${loadRatio.toFixed(2)}`,
            ]
              .filter(Boolean)
              .join('. ');
            exercise.rationale = [exercise.rationale, `Controlled rotation: ${oldName} -> ${replacement.name}`]
              .filter(Boolean)
              .join(' | ');
            usedNames.add(replacement.name);
            previousPatternByMuscle.set(exercise.muscle, derivePattern(replacement));
            continue;
          }
        }
        previousPatternByMuscle.set(exercise.muscle, pattern);
        usedNames.add(exercise.name);
      }
    }
  }
}

function repairAdaptiveSafety(plan: BBPlan, options: BBFinalizeOptions): void {
  const equipment = normalizeEquipmentIds(options.equipment || []);
  const excludedExercises = new Set(options.excludedExercises || []);
  const cap = options.bodyweightCapability;
  const bwOk = (candidate: any) => {
    const nm = String(candidate?.name || '');
    if (/подтяг|pull.?up|chin.?up/i.test(nm) && cap) {
      const canPull =
        (cap.pullUpsStrict ?? 0) >= 5 ||
        (cap.chinUpsStrict ?? 0) >= 5 ||
        (cap.weightedPullUpLoad ?? 0) > 0 ||
        (cap.assistedPullUpLoad ?? 0) > 0;
      if (!canPull) return false;
    }
    if (cap?.dipsStrict === 0 && /брус|\bdips?\b/i.test(nm) && !/гравитрон|трен|машин|assist/i.test(nm)) return false;
    if (cap?.pushUpsStrict === 0 && /отжиман.*пол|push.?up/i.test(nm)) return false;
    return true;
  };
  for (const week of plan.weeks) {
    const excludedMuscles = expandExcludedMuscles([
      ...(options.excludedMuscles || []),
      ...(Array.isArray((week as any).excludedMuscles) ? (week as any).excludedMuscles : []),
    ]);
    for (const session of week.sessions) {
      const toRemove = new Set<any>();
      for (const exercise of session.exercises) {
        if ((exercise as any).warmupActivator) continue;
        const equipmentAllowed = (candidate: (typeof EXERCISE_CATALOG)[number]) => {
          if (!candidate || !candidate.name) return false;
          if (!equipment.length) return true;
          const raw = Array.isArray(candidate.equipment) ? candidate.equipment : [String(candidate.equipment || '')];
          return raw.length === 0 || equipmentAllows(equipment, candidate.equipment as any);
        };
        const catalogExercise = findCatalogExercise(exercise.name) || findCatalogExercise(exercise.exerciseName);
        const unknownWithEquipmentRestriction = equipment.length > 0 && !catalogExercise;
        const equipmentViolation = !!catalogExercise && !equipmentAllowed(catalogExercise as any);
        const unsafe =
          excludedExercises.has(exercise.name) ||
          excludedExercises.has(exercise.exerciseName || '') ||
          (!!catalogExercise?.id && excludedExercises.has(catalogExercise.id)) ||
          (options.avoidAxialLoad && isAxialLoadExercise({ name: exercise.name, id: exercise.exerciseName } as any)) ||
          isMobilityRestricted(exercise, options.mobilityRestrictions) ||
          unknownWithEquipmentRestriction ||
          equipmentViolation;
        // Исключённые мышцы здесь не ремонтируются: их удаляет purgeExcludedMuscleExercises.
        if (!unsafe) continue;
        const sessionNames = new Set(
          (session.exercises || []).filter((e: any) => e !== exercise).map((e: any) => String(e.name || '')),
        );
        const replacement = bestReplacementFor(
          catalogByMuscle(exercise.muscle),
          (candidate: any) =>
            -(exercise.role === 'primary' ? bbExerciseTier(candidate) : candidate.type === 'isolation' ? 0 : 1),
          (candidate) =>
            !isBBJunk(candidate) &&
            isPoolAllowed(options.level, candidate) &&
            bbExerciseTier(candidate) <= 2 &&
            trueMuscleOf(candidate) === exercise.muscle &&
            !excludedExercises.has(candidate.id) &&
            !excludedExercises.has(candidate.name) &&
            !excludedMuscles.has(candidate.group) &&
            (!options.avoidAxialLoad || !isAxialLoadExercise(candidate as any)) &&
            !isMobilityRestricted(candidate, options.mobilityRestrictions) &&
            bwOk(candidate) &&
            equipmentAllowed(candidate) &&
            !sessionNames.has(String(candidate.name || '')),
        );
        if (!replacement) {
          // Небезопасное упражнение нечем заменить в рамках ограничений — удаляем из сессии.
          toRemove.add(exercise);
          continue;
        }
        const oldName = exercise.name;
        exercise.name = replacement.name;
        exercise.exerciseName = replacement.name;
        const loadRatio: Record<string, number> = {
          barbell: 1,
          smith: 0.9,
          machine: 0.85,
          dumbbell: 0.8,
          cable: 0.8,
          bodyweight: 0.7,
        };
        const equipmentOfName = (name: string): string => {
          const value = name.toLowerCase();
          if (/гантел|dumbbell/.test(value)) return 'dumbbell';
          if (/штанг|barbell|гриф/.test(value)) return 'barbell';
          if (/тренаж|машин|smith|смит/.test(value)) return 'machine';
          if (/блок|кроссовер|кабел|трос|cable/.test(value)) return 'cable';
          if (/свой вес|собственн|bodyweight|подтяг|отжим/.test(value)) return 'bodyweight';
          return 'other';
        };
        const replacementEquipment = Array.isArray(replacement.equipment)
          ? replacement.equipment.find((item: any) => loadRatio[String(item)] != null)
          : replacement.equipment;
        const ratio = (loadRatio[String(replacementEquipment)] || 1) / (loadRatio[equipmentOfName(oldName)] || 1);
        exercise.workSets = exercise.workSets.map((set) => ({
          ...set,
          weight: Math.round(set.weight * ratio * 10) / 10,
        }));
        exercise.comment = [
          exercise.comment?.replace(/\.\s*$/, ''),
          `Safety repair: ${oldName} → ${replacement.name}; вес скорректирован ×${ratio.toFixed(2)}`,
        ]
          .filter(Boolean)
          .join('. ');
        exercise.rationale = [exercise.rationale, 'Adaptive safety replacement'].filter(Boolean).join(' | ');
      }
      if (toRemove.size > 0) {
        const removedNames = new Set(Array.from(toRemove).map((e: any) => e.name));
        session.exercises = session.exercises.filter((e: any) => !toRemove.has(e));
        for (const rem of session.exercises as any[]) {
          if (rem.supersetWith && removedNames.has(rem.supersetWith)) {
            delete rem.supersetWith;
            delete rem.supersetGroup;
            delete rem.supersetSlot;
            if (Number(rem.restSeconds) === 0) rem.restSeconds = 60;
          }
        }
      }
    }
  }
}

/**
 * P1-2 (аудит 2026-11): исключённая мышца — единственный случай, когда упражнение
 * нельзя «починить» заменой: замена упражнением той же мышцы снова нарушает
 * ограничение. Валидатор ставит за это ERROR `excluded_muscle_present`, а
 * `repairAdaptiveSafety` делал `continue` ДО поиска замены — то есть ремонт был
 * мёртвым кодом, и план с исключённой мышцей навсегда оставался невалидным.
 *
 * Здесь такие упражнения именно УДАЛЯЮТСЯ из готовых сессий; если вместе с ними
 * ушёл `primary`, роль поднимается у первого оставшегося (день не должен
 * остаться без основного движения). Проход работает и в faithful-режиме
 * (`reorder:false`) — удаление не является перестановкой.
 */
function expandExcludedMuscles(raw: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const item of raw) {
    const k = String(item || '')
      .toLowerCase()
      .trim();
    if (!k) continue;
    out.add(k);
    if (k === 'shoulders') {
      out.add('delt_front');
      out.add('delt_mid');
      out.add('delt_rear');
    } else if (k === 'legs' || k === 'lower') {
      out.add('quads');
      out.add('hamstrings');
      out.add('glutes');
      out.add('calves');
    } else if (k === 'arms') {
      out.add('biceps');
      out.add('triceps');
      out.add('forearms');
    }
  }
  return out;
}

function purgeExcludedMuscleExercises(plan: BBPlan, options: BBFinalizeOptions): void {
  const globalExcluded = expandExcludedMuscles(options.excludedMuscles || []);
  const allRemovedMuscles = new Set<string>();
  const removedNames: string[] = [];
  for (const week of plan.weeks) {
    const excludedMuscles = expandExcludedMuscles([
      ...globalExcluded,
      ...(Array.isArray((week as any).excludedMuscles) ? (week as any).excludedMuscles : []),
    ]);
    if (!excludedMuscles.size) continue;
    for (const session of week.sessions) {
      const kept = session.exercises.filter((exercise) => !excludedMuscles.has(exercise.muscle));
      if (kept.length === session.exercises.length) continue;
      for (const exercise of session.exercises) {
        if (excludedMuscles.has(exercise.muscle)) {
          allRemovedMuscles.add(exercise.muscle);
          removedNames.push(exercise.name || exercise.exerciseName || exercise.muscle);
        }
      }
      session.exercises = kept;
      if (kept.length > 0 && !kept.some((exercise) => exercise.role === 'primary')) {
        const promoted = kept.find((exercise) => exercise.role === 'accessory') || kept[0];
        promoted.role = 'primary';
        promoted.comment = [
          promoted.comment?.replace(/\.\s*$/, ''),
          'Роль primary: прежнее основное движение исключено ограничениями травм',
        ]
          .filter(Boolean)
          .join('. ');
      }
    }
  }
  if (!removedNames.length) return;
  const unique = [...new Set(removedNames)];
  const note = `🚫 Исключённые мышцы (${[...allRemovedMuscles].join(', ')}): убрано упражнений ${removedNames.length} (${unique.slice(0, 4).join(', ')}${unique.length > 4 ? '…' : ''}).`;
  if (!plan.rationale.some((line) => line.startsWith('🚫 Исключённые мышцы'))) plan.rationale.push(note);
}

/**
 * Bodyweight safety: подтягивания/подъёмы на перекладине без подтверждённой
 * способности (pullUpsStrict/chinUpsStrict/weightedPullUpLoad) не остаются в
 * плане. Раньше это проверяли только builder-пул и `bbPickCatalog`; поздние
 * аддитивные проходы (back balance/frequency, top-up) могли вернуть подтягивания
 * новичку. Замена — тяга верхнего блока/вертикальная тяга из каталога; если
 * оборудования нет — упражнение снимается, сеты переносятся на другую тягу.
 */
function enforceBodyweightPullCapability(plan: BBPlan, options: BBFinalizeOptions): void {
  if (options.preserveSource) return;
  const cap = options.bodyweightCapability;
  const beginner = options.level === 'beginner' || options.level === 'novice';
  if (!cap && !beginner) return;
  const canPullUp = !!(
    cap &&
    ((cap.pullUpsStrict ?? 0) >= 5 ||
      (cap.chinUpsStrict ?? 0) >= 5 ||
      (cap.weightedPullUpLoad ?? 0) > 0 ||
      (cap.assistedPullUpLoad ?? 0) > 0)
  );
  const banDips = cap?.dipsStrict === 0;
  const banPushUps = cap?.pushUpsStrict === 0;
  if (canPullUp && !banDips && !banPushUps) return;
  const equipmentOk = (c: any) => {
    if (!options.equipment?.length) return true;
    const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
    return !eq.length || eq.includes('bodyweight') || eq.some((x: string) => options.equipment!.includes(x));
  };
  for (const week of plan.weeks)
    for (const session of week.sessions) {
      const used = new Set(session.exercises.map((e: any) => String(e.name || '')));
      for (let i = 0; i < session.exercises.length; i += 1) {
        const e: any = session.exercises[i];
        const nm = String(e.name || e.exerciseName || '');
        const isPullViolation = !canPullUp && /подтяг|pull.?up|chin.?up/i.test(nm);
        const isDipViolation = banDips && /брус|\bdips?\b/i.test(nm) && !/гравитрон|трен|машин|assist/i.test(nm);
        const isPushViolation = banPushUps && /отжиман.*пол|push.?up/i.test(nm);
        if (!isPullViolation && !isDipViolation && !isPushViolation) continue;
        const targetMuscle = isPullViolation ? 'back' : e.muscle;
        const alt = (EXERCISE_CATALOG as any[]).find(
          (c: any) =>
            trueMuscleOf(c) === targetMuscle &&
            (isPullViolation
              ? /тяга верхн|верхн.*блок|lat.?pull|pulldown/i.test(String(c.name || ''))
              : !/брус|\bdips?\b|отжиман.*пол|push.?up/i.test(String(c.name || ''))) &&
            !used.has(c.name) &&
            equipmentOk(c) &&
            !isBBJunk(c) &&
            isPoolAllowed(options.level, c) &&
            !options.excludedExercises?.includes(c.id) &&
            !options.excludedExercises?.includes(c.name) &&
            !isMobilityRestricted(c, options.mobilityRestrictions) &&
            !(options.avoidAxialLoad && isAxialLoadExercise(c as any)),
        );
        if (alt) {
          const oldName = nm;
          used.delete(oldName);
          const sets = Math.max(1, e.sets || 3);
          const wm = options.workMax?.[targetMuscle] || 60;
          const weight = Math.max(5, Math.round(wm * 0.5 * 10) / 10);
          Object.assign(e, {
            name: alt.name,
            exerciseName: alt.name,
            muscle: targetMuscle,
            exerciseType: alt.type || 'compound',
            type: alt.type || 'compound',
            sets,
            repsRange: [10, 12],
            rir: 3,
            restSeconds: 90,
            workSets: Array.from({ length: sets }, () => ({ reps: 10, rir: 3, weight, restSeconds: 90 })),
            comment: isPullViolation
              ? '🛡 Подтягивания заменены тягой верхнего блока: способность к подтягиваниям не подтверждена (bodyweight safety).'
              : '🛡 Bodyweight-движение заменено безопасной альтернативой (bodyweight safety).',
          });
          used.add(alt.name);
          for (const other of session.exercises as any[]) {
            if (other !== e && other.supersetWith === oldName) other.supersetWith = alt.name;
          }
        } else {
          const oldName = nm;
          const sets = e.sets || 0;
          session.exercises = session.exercises.filter((x: any) => x !== e);
          i -= 1;
          for (const other of session.exercises as any[]) {
            if (other.supersetWith === oldName) {
              delete other.supersetWith;
              delete other.supersetGroup;
              delete other.supersetSlot;
              if (Number(other.restSeconds) <= 25) {
                const restored = other.character === 'тяж' ? 180 : 75;
                other.restSeconds = restored;
                if (Array.isArray(other.workSets)) {
                  for (const ws of other.workSets) if (ws && Number(ws.restSeconds) <= 25) ws.restSeconds = restored;
                }
              }
            }
          }
          const host = session.exercises
            .filter((x: any) => x.muscle === targetMuscle && !x.warmupActivator)
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))[0];
          if (host && sets > 0) bbAddSets(host, sets);
        }
      }
    }
}

/**
 * Финальный effective-MRV кламп после ВСЕХ аддитивных проходов.
 *
 * Основной cap-adjust стоит до поздних top-up/minimum-проходов; они могут
 * добавить 1–2 сета в мышцу, у которой direct уже у потолка, и WEEK effective
 * (direct + indirect компаундов) выходит за cap×1.15. Тест-инвариант
 * `ovf=0` для новичка ловит именно это. Режем только изоляции/аксессуары
 * с sets > 2, не трогая primary и не создавая 1-сетовых упражнений.
 */
export function enforceFinalEffectiveMrv(plan: BBPlan): void {
  const caps = (plan as any).mrvByMuscle as Record<string, number> | undefined;
  if (!caps) return;
  for (const week of plan.weeks) {
    if ((week as any).phase === 'deload' || (week as any).deload) continue;
    for (const muscle of Object.keys(caps)) {
      const cap = caps[muscle];
      if (!cap) continue;
      // Пересчёт на каждую мышцу: удаление упражнения для предыдущей мышцы
      // могло снять и его indirect-вклад в следующую — иначе режем по устаревшему
      // effective и уходим ниже цели.
      const volume = aggregateBBVolume(week.sessions);
      const eff = volume[muscle]?.effectiveSets || 0;
      if (eff <= cap * BB_MRV_TOLERANCE + 1e-6) continue;
      let indirect = 0;
      for (const s of week.sessions)
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          indirect += indirectToMuscle(e, muscle);
        }
      const targetDirect = Math.max(0, Math.floor(cap * BB_MRV_TOLERANCE - indirect));
      const direct = volume[muscle]?.directSets || 0;
      let need = direct - targetDirect;
      let remainingDirect = direct;
      if (need <= 0) continue;
      const candidates = week.sessions
        .flatMap((s) => s.exercises)
        .filter(
          (e: any) =>
            !(e as any).warmupActivator &&
            e.muscle === muscle &&
            (e.sets || 0) > 2 &&
            String(e.role) !== 'primary' &&
            !(Number((e as any).schemeAssignedSets) > 0),
        )
        .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
      for (const e of candidates as any[]) {
        if (need <= 0) break;
        const cut = Math.min(need, (e.sets || 0) - 2);
        if (cut <= 0) continue;
        e.sets -= cut;
        remainingDirect -= cut;
        if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
        need -= cut;
      }
      // Все упражнения уже на полу 2 сета, но effective всё ещё выше допуска
      // (напр. beginner glute_focus_4 W2: 14 direct при cap 12, все по 2 сета).
      // Снять целое 2-сетовое изоляционное упражнение — единственный способ
      // сохранить инвариант без появления 1-сетовых упражнений. Приоритет —
      // изоляция, затем сессия с наибольшим числом движений этой мышцы, чтобы
      // не опустошить специализированный день.
      if (need > 0) {
        const removalFloor = Math.max(2, targetDirect - 2);
        const sameMuscleIn = (s: any) =>
          s.exercises.filter((x: any) => !(x as any).warmupActivator && x.muscle === muscle).length;
        const isIso = (e: any) =>
          String(e.exerciseType || '') === 'isolation' || /^isolation/i.test(String(e.movementPattern || ''));
        const removable = week.sessions
          .flatMap((s: any) =>
            s.exercises
              .filter(
                (e: any) =>
                  !(e as any).warmupActivator &&
                  e.muscle === muscle &&
                  String(e.role) !== 'primary' &&
                  (e.sets || 0) >= 2 &&
                  !/GVT|FST-7|8\s*[x×]\s*8/i.test(String(e.comment || '')),
              )
              .filter(() => sameMuscleIn(s) > 1)
              .map((e: any) => ({ e, s, count: sameMuscleIn(s), iso: isIso(e) ? 1 : 0 })),
          )
          .filter(({ e }) => remainingDirect - (e.sets || 0) >= removalFloor)
          .sort((a: any, b: any) => b.iso - a.iso || (a.e.sets || 0) - (b.e.sets || 0) || b.count - a.count);
        for (const { e, s } of removable as any[]) {
          if (need <= 0) break;
          // Динамическая проверка: не опустошаем сессию, если предыдущая итерация уже сняла парное упражнение.
          if (sameMuscleIn(s) <= 1) continue;
          const oldName = String(e.name || e.exerciseName || '');
          s.exercises = s.exercises.filter((x: any) => x !== e);
          for (const other of s.exercises as any[]) {
            if (other.supersetWith === oldName) {
              delete other.supersetWith;
              delete other.supersetGroup;
              delete other.supersetSlot;
              if (Number(other.restSeconds) <= 25) {
                const restored = other.character === 'тяж' ? 180 : 75;
                other.restSeconds = restored;
                if (Array.isArray(other.workSets)) {
                  for (const ws of other.workSets) if (ws && Number(ws.restSeconds) <= 25) ws.restSeconds = restored;
                }
              }
            }
          }
          remainingDirect -= e.sets || 0;
          need -= e.sets || 0;
        }
      }
    }
  }
  syncBBPlanSetShape(plan);
}

/**
 * Финальная синхронизация метаданных упражнения с каталогом.
 *
 * Поздние проходы финализатора часто меняют только `name`/`exerciseName`
 * (level-swap, back-frequency, chest/back balance, PPL invariants). При этом
 * `exerciseType`/`type`/`movementPattern` остаются от прежнего движения:
 * Butterfly мог числиться «compound», а заменённая тяга — «isolation». Это
 * ломает порядок (isCompoundEx), дедуп паттернов и UI-бейджи. Каталог —
 * единственный источник этих полей; `muscle`/`role`/`character` не трогаем,
 * потому что они контекстные (delt_rear, primary-слот, тяж/памп дня).
 */
function syncExerciseMetadataFromCatalog(plan: BBPlan): void {
  const byName = new Map<string, any>();
  for (const c of EXERCISE_CATALOG as any[]) if (c?.name) byName.set(String(c.name), c);
  for (const week of plan.weeks)
    for (const session of week.sessions) {
      for (const ex of session.exercises as any[]) {
        const c = byName.get(String(ex.name || '')) || byName.get(String(ex.exerciseName || ''));
        if (!c) continue;
        if (c.type) {
          ex.exerciseType = c.type;
          ex.type = c.type;
        }
        // movementPattern может быть контекстным (biceps_lengthened/triceps_overhead
        // у рук) — не затираем уже проставленный аннотатором/пассом акцент.
        if (c.movementPattern && !ex.movementPattern) ex.movementPattern = c.movementPattern;
        if (c.equipment && !ex.equipment) ex.equipment = c.equipment;
        if (c.jointStress && !ex.jointStress) ex.jointStress = c.jointStress;
      }
    }
}

/**
 * В одной сессии у мышцы не может быть изоляция «primary», если уже есть
 * компаунд этой мышцы: primary-слот означает главное движение. Поздние
 * top-up/balance-проходы добавляли кикбэк/бабочку вторым primary — в UI это
 * выглядело как два «главных» движения, а в отчётах — как будто день строится
 * вокруг изоляции. Роль понижаем до accessory; сеты/характер не меняем.
 */
function normalizeIsolationRoles(plan: BBPlan): void {
  for (const week of plan.weeks)
    for (const session of week.sessions) {
      const byMuscle = new Map<string, any[]>();
      for (const ex of session.exercises as any[]) {
        if (ex.warmupActivator) continue;
        // Точная мышца, а не bbMuscleGroup: delt_rear-изоляция не должна
        // понижаться из-за жима delt_front — это разные акценты, и в
        // специализации задней дельты изоляция остаётся главной.
        const g = String(ex.muscle || '');
        byMuscle.set(g, [...(byMuscle.get(g) || []), ex]);
      }
      for (const [, list] of byMuscle) {
        const primary = list.filter((ex) => ex.role === 'primary');
        // Только «второй primary»: если изоляция — единственный primary, а
        // компаунд стоит accessory (pre-exhaust), роль НЕ трогаем: это осознанная
        // методика, а не поздний top-up.
        if (!primary.some((ex) => ex.exerciseType === 'compound' || ex.type === 'compound')) continue;
        if (!primary.some((ex) => !(ex.exerciseType === 'compound' || ex.type === 'compound'))) continue;
        for (const ex of primary) {
          if (!(ex.exerciseType === 'compound' || ex.type === 'compound')) ex.role = 'accessory';
        }
      }
    }
}

/**
 * Последняя сортировка после нормализации type/role.
 *
 * `syncExerciseMetadataFromCatalog`/`normalizeIsolationRoles` меняют признаки,
 * по которым строится rankKey (`exerciseType`, `role`). Если не пересортировать,
 * план остаётся с порядком, посчитанным по устаревшим данным: например,
 * `Махи гантелями` остаются перед `Жимом гантелей сидя`. Warmup-активатор
 * по-прежнему первый; остальные — через единый order-engine.
 */
function finalOrderSessions(plan: BBPlan, options: BBFinalizeOptions): void {
  if (options.reorder === false || options.preserveSource) return;
  for (const week of plan.weeks)
    for (const session of week.sessions) {
      const warmups = session.exercises.filter((e: any) => (e as any).warmupActivator);
      const rest = session.exercises.filter((e: any) => !(e as any).warmupActivator);
      const ordered = arrangeSupersetBlocks(
        orderSessionExercises(rest as any, {
          sessionTag: session.sessionTag,
          methodology: options.methodology,
          goal: options.goal,
          priorityMuscles: options.priorityMuscles,
          leadMuscles: options.priorityMuscles,
          interleave: shouldInterleave(session.sessionTag, rest as any),
          axialAware: /Legs|Lower|Glute|FullBody/i.test(String(session.sessionTag || '')),
        }) as any,
      );
      session.exercises = [...warmups, ...(ordered as any[])];
    }
}

function applyAdaptivePhaseSafety(plan: BBPlan): void {
  for (let index = 1; index < plan.weeks.length; index++) {
    const week = plan.weeks[index];
    const weekPhase = String((week as any).phase || '').toLowerCase();
    const isDeloadWeek = isDeloadLikeWeek(week) || weekPhase === 'transition';
    if (!isDeloadWeek) continue;
    const previous = plan.weeks[index - 1];
    const prevAll = previous.sessions.flatMap((item) => item.exercises).filter((item: any) => !item?.warmupActivator);
    for (const session of week.sessions) {
      for (const exercise of session.exercises) {
        if ((exercise as any).warmupActivator) continue;
        const exactPrev = prevAll.find((item) => item.name === exercise.name && item.muscle === exercise.muscle);
        if (!exactPrev) {
          // Ротированное упражнение в неделе, уже построенной как разгрузка: не режем повторно.
          exercise.rir = Math.max(3, exercise.rir ?? 2);
          exercise.workSets = (exercise.workSets || [])
            .slice(0, exercise.sets)
            .map((set) => ({ ...set, rir: Math.max(3, set.rir ?? 2) }));
          continue;
        }
        const previousSets = exactPrev.sets;
        const isMiniDeload =
          (week as any).deloadType === 'mini' || /мини-делоад|mini/i.test(String(exercise.comment || ''));
        const ratio = isMiniDeload ? 0.7 : 0.6;
        const targetSets = Math.max(1, Math.ceil(previousSets * ratio));
        if (exercise.sets > targetSets) exercise.sets = targetSets;
        exercise.rir = Math.max(3, exercise.rir ?? 2);
        exercise.workSets = (exercise.workSets || [])
          .slice(0, exercise.sets)
          .map((set) => ({ ...set, rir: Math.max(3, set.rir ?? 2) }));
      }
    }
  }
}

function enrichExerciseRationale(plan: BBPlan): void {
  for (const week of plan.weeks)
    for (const session of week.sessions)
      for (const [index, exercise] of session.exercises.entries()) {
        const contributions = exerciseVolumeContributions(exercise);
        const direct = contributions.find((item) => item.source === 'direct');
        const indirect = contributions
          .filter((item) => item.source === 'indirect')
          .map((item) => `${item.muscle} +${item.effectiveSets.toFixed(1)}`)
          .join(', ');
        // Человеко-читаемая логика: почему упражнение в программе
        const why: string[] = [];
        if (exercise.role === 'primary') why.push('Основное — максимальный механический стимул для гипертрофии');
        else why.push('Добивка — памп для слабой зоны/баланса углов');
        why.push(`прямые сеты: ${direct?.directSets ?? exercise.sets}`);
        if (indirect) why.push(`косвенная нагрузка: ${indirect} (учитывается в бюджете)`);
        if ((exercise as any).substituted)
          why.push(`замена исходного «${(exercise as any).originalName}» по оборудованию/безопасности`);
        const angleEntry = ANGLE_CLASSES[exercise.muscle]?.find((ac) => ac.match(exercise as any));
        if (angleEntry) why.push(`угол: ${angleEntry.name} — покрытие отстающего пучка`);
        if (lengthenedBonus(exercise.name || ''))
          why.push('растянутая позиция — приоритет гипертрофии (Schoenfeld 2022)');
        if ((exercise as any).supersetWith) why.push(`суперсет с «${(exercise as any).supersetWith}» для плотности`);
        // Позиция в сессии
        const position =
          index === 0
            ? 'ведущее (первое, тяжёлое)'
            : exercise.role === 'primary'
              ? 'второе базовое'
              : exercise.character === 'памп'
                ? 'финишер памп'
                : 'добивка';
        why.push(`позиция в сессии: ${position} (#${index + 1})`);
        // Сохраняем предыдущий rationale (если был) + добавляем почему
        exercise.rationale = [exercise.rationale, why.join('; ')].filter(Boolean).join(' | ');
      }
}

/**
 * Гейт уровней — backstop поверх всех добавляющих проходов: движения
 * HARD-списка (присед/становая/гудморнинг/пистолетик/плио/взвешенные скиллы)
 * меняются на регрессию той же мышцы (объём цел — только имя/вес).
 * Intermediate-движения разрешены всем по ACSM 2009.
 * Для beginner дополнительно гейтится любой каталожный advanced (JM-жим,
 * паузные/соревновательные варианты): недельная ротация выбирает кандидатов
 * по offset, а не только по _score, поэтому мягкого штрафа в пуле мало —
 * advanced-движение всплывало в 5–7-й неделе. Если регрессии той же мышцы
 * нет, swapExerciseForLevel возвращает null, и исходник остаётся (объём
 * важнее косметической замены).
 * Явный источник (preserveSource/faithful) не трогаем.
 * Advanced/enhanced/неизвестный уровень — без нового гейта (как пул).
 */
export function enforceExerciseLevels(plan: BBPlan, options: BBFinalizeOptions): void {
  const lvl = String((options as any)?.level || '').toLowerCase();
  if (lvl !== 'beginner' && lvl !== 'intermediate') return;
  if ((options as any)?.preserveSource) return;
  for (const week of plan.weeks) {
    for (const session of week.sessions) {
      const used = new Set(session.exercises.map((e: any) => e.name));
      for (const ex of session.exercises) {
        if ((ex as any).warmupActivator) continue;
        const cat = EXERCISE_CATALOG.find((c: any) => c.name === (ex as any).name || c.id === (ex as any).exerciseName);
        const exObj = cat || {
          id: (ex as any).exerciseName,
          name: (ex as any).name,
          difficulty: (ex as any).difficulty,
        };
        if (isPoolAllowed(lvl, exObj as any)) continue;
        const swapped = swapExerciseForLevel(
          { id: (cat as any)?.id || (ex as any).exerciseName, name: (ex as any).name },
          lvl,
          (c: any) => {
            try {
              return trueMuscleOf(c);
            } catch {
              return null;
            }
          },
          EXERCISE_CATALOG as any,
          {
            equipment: options.equipment,
            excludedExercises: options.excludedExercises,
            usedNames: used,
            mobilityRestrictions: options.mobilityRestrictions,
            avoidAxialLoad: options.avoidAxialLoad,
            trueMuscle: (ex as any).muscle,
          } as any,
        );
        if (!swapped) continue;
        const oldName = (ex as any).name;
        (ex as any).name = swapped.name;
        (ex as any).exerciseName = swapped.name;
        if (Array.isArray((ex as any).workSets)) {
          (ex as any).workSets = (ex as any).workSets.map((s: any) => ({
            ...s,
            weight: Math.round((s.weight || 0) * swapped.loadRatio * 10) / 10,
          }));
        }
        used.add(swapped.name);
        // Своп рвёт supersetWith-ссылки (указывали на старое имя) — чиним
        // в той же сессии, иначе висячие пары (ловит matrix-extended).
        for (const other of session.exercises) {
          if ((other as any).supersetWith === oldName) (other as any).supersetWith = swapped.name;
        }
        (ex as any).rationale = [
          String((ex as any).rationale || ''),
          `Замена по уровню (${lvl}): «${oldName}» → «${swapped.name}»`,
        ]
          .filter(Boolean)
          .join(' | ');
      }
    }
  }
}

/**
 * Ёмкость сессии циклового пути (expandAllMuscles): если мышца ниже
 * пер-сессионной цели, а ВСЕ её упражнения уже на perExerciseCap — добавляем
 * упражнение той же мышцы (каталог, tier ≤2, с фильтрами excluded/equipment/
 * mobility/axial), а не раздуваем одно движение до 24–30 сетов (аудит 2026-10:
 * calves/подтягивания/жимы получали 20–28 сетов на одно упражнение).
 * Не трогает делоды/prep/taper; соблюдает maxExercises/maxWorkingSets сессии;
 * для graded (щадящих) мышц не добавляет. Без expandAllMuscles — no-op.
 *
 * Аудит P3-6: новый кандидат подбирается с ДРУГИМ паттерном движения, чем уже есть в
 * дне (два жима лёжа подряд), и с весом по фактической интенсивности мышцы в сессии,
 * а не «плоскими 50 % workMax». Экспортируется для адресных тестов.
 */
export function ensureMuscleSessionCapacity(week: any, plan: BBPlan, options: BBFinalizeOptions): void {
  if (!(options as any).expandAllMuscles) return;
  const yrs = options.trainingYears ?? 0;
  const onCourse = !!options.onCourse;
  const maxSessionSets = options.maxWorkingSets ?? (options.level === 'enhanced' ? 40 : 60);
  const maxEx = options.maxExercises ?? (options.level === 'enhanced' ? 14 : 16);
  const excludedMuscles = new Set(options.excludedMuscles || []);
  const graded = new Set([...(options.gradedMuscles || []), ...(options.gradedInjuries || []).map((g) => g.muscle)]);
  const equipmentOk = (c: any): boolean => {
    if (!options.equipment?.length) return true;
    const eq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
    if (!eq.length) return true;
    if (eq.includes('bodyweight')) return true;
    return eq.some((x: string) => options.equipment!.includes(x));
  };
  const freq = new Map<string, number>();
  for (const s of week.sessions) {
    const seen = new Set<string>();
    for (const e of s.exercises) if (!(e as any).warmupActivator) seen.add(e.muscle);
    for (const m of seen) freq.set(m, (freq.get(m) || 0) + 1);
  }
  for (const s of week.sessions) {
    const working = () => s.exercises.filter((e: any) => !(e as any).warmupActivator);
    const sessSets = () => working().reduce((a: number, e: any) => a + (e.sets || 0), 0);
    const muscles: string[] = [...new Set((working() as any[]).map((e: any) => e.muscle as string))];
    for (const m of muscles) {
      if (excludedMuscles.has(m) || graded.has(m)) continue;
      const t = plan.volumeTargets?.[m]?.targetSets || 0;
      if (t <= 0) continue;
      const f = freq.get(m) || 1;
      const lm = lmForFinalize(options, m);
      let perSessionGoal = Math.max(2, Math.ceil(Math.max(t, lm?.mev ?? 0) / f));
      if (m === 'back' && options.level === 'enhanced' && yrs >= 3 && !/FullBody/i.test(s.sessionTag || '')) {
        perSessionGoal = Math.max(
          perSessionGoal,
          perSessionMuscleCap({ muscle: 'back', level: options.level, trainingYears: yrs, onCourse }),
        );
      }
      const exCap = perExerciseCap(options.level, m, yrs, onCourse);
      // До 2 добавлений на мышцу/сессию (иначе сессия из одного движения
      // не наберёт пер-сессионную цель при капе 10).
      for (let add = 0; add < 2; add++) {
        const exs = working().filter((e: any) => e.muscle === m);
        if (!exs.length) break;
        const sessDirect = exs.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        if (sessDirect >= perSessionGoal) break;
        // Есть куда растить существующие — не добавляем (это работа repair/expansion).
        if (!exs.every((e: any) => (e.sets || 0) >= exCap)) break;
        if (working().length >= maxEx || sessSets() >= maxSessionSets) break;
        const used = new Set(working().map((e: any) => e.name));
        const strengthLiftName = /становая|сумо|мёртв|мертв|жим стоя|армейск|швунг|толчок|рывок|overhead.?squat/i;
        // Аудит P3-6: добивка ставила ВТОРОЕ упражнение того же паттерна в один день
        // (два жима лёжа подряд). Сначала ищем кандидата с другим паттерном; прежний
        // поиск остаётся запасным — цель сессии важнее «идеального» выбора движения.
        const sessionPatterns = new Set(
          working()
            .map((e: any) => String(e.movementPattern || ''))
            .filter(Boolean),
        );
        const findCand = (avoidSamePattern: boolean) =>
          EXERCISE_CATALOG.find(
            (x: any) =>
              bbExerciseTier(x) <= 2 &&
              trueMuscleOf(x) === m &&
              !used.has(x.name) &&
              (!avoidSamePattern || !sessionPatterns.has(String((x as any).movementPattern || ''))) &&
              !options.excludedExercises?.includes(x.id) &&
              !options.excludedExercises?.includes(x.name) &&
              !excludedMuscles.has((x as any).group) &&
              (options.allowStrengthLifts === true || !strengthLiftName.test(x.name)) &&
              (!options.avoidAxialLoad || !isAxialLoadExercise(x)) &&
              !isMobilityRestricted(x, options.mobilityRestrictions) &&
              equipmentOk(x),
          );
        const cand = findCand(true) || findCand(false);
        if (!cand) break;
        const room = maxSessionSets - sessSets();
        const sets = Math.max(3, Math.min(exCap, perSessionGoal - sessDirect, room, 4));
        if (sets < 3 || room < 3) break;
        const wm = (options.workMax && (options.workMax[m] || options.workMax.chest)) || 60;
        // Вес — по ФАКТИЧЕСКОЙ интенсивности этой мышцы в сессии (аудит P3-6: жёсткие
        // 50 % workMax ставили второму жиму «ровный» вес, не связанный со схемой дня —
        // например 82.5 кг при схеме 40/60 %). Нет данных о рабочих весах — прежние 50 %.
        const ratios = exs.flatMap((e: any) =>
          (Array.isArray(e.workSets) ? e.workSets : [])
            .map((ws: any) => Number(ws?.weight))
            .filter((wt: number) => Number.isFinite(wt) && wt > 0)
            .map((wt: number) => wt / wm),
        );
        const ratio = ratios.length
          ? Math.min(0.9, Math.max(0.4, ratios.reduce((a: number, b: number) => a + b, 0) / ratios.length))
          : 0.5;
        const w = Math.round(wm * ratio * 10) / 10;
        s.exercises.push({
          muscle: m,
          name: cand.name,
          exerciseName: cand.name,
          role: 'accessory',
          character: 'памп',
          // Паттерн движения из каталога: без него отчёты/сводки по паттернам видели
          // добавленное упражнение как «без паттерна» (аудит P3-6).
          movementPattern: (cand as any).movementPattern,
          sets,
          repsRange: [10, 15],
          rir: 3,
          restSeconds: 90,
          warmupSets: [],
          workSets: Array.from({ length: sets }, () => ({ reps: 12, rir: 3, weight: w, restSeconds: 90 })),
          comment: `➕ Ёмкость сессии: ${cand.name} (${m}) — упражнения мышцы на капе ${exCap}, цель сессии ${ruCount(perSessionGoal, RU_SETS)}.`,
          rationale: 'Cycle capacity: движение вместо раздувания одного упражнения',
        } as any);
      }
    }
  }
}

/**
 * PRO+ФАРМА: тяговая сессия добивает СПИНУ до per-session канона (60/нед ÷
 * 2 стимула = 30) — паритет generic↔cycle. Бюджет сессии НЕ поднимаем: если
 * свободного бюджета нет, сеты переносятся 1:1 от не-спинных доноров дня
 * (сеты > 2), суммарный объём сессии неизменен. Гейт: enhanced на курсе, а
 * также natural advanced (про-уровень): цель спины 28/нед при двух Pull =
 * 14/сессию, иначе generic PPL стабильно недобирал 20–26/нед.
 * Раньше это жило только в цикловом `expandPlanToTargets` — generic PPL давал
 * спину 22/сессию при капе 30 (владелец: «30/сессию, 60/нед»).
 */
export function prioritizeBackSessions(
  plan: BBPlan,
  opts: {
    level?: string;
    trainingYears?: number;
    onCourse?: boolean;
    maxWorkingSets?: number;
  },
): void {
  const level = String(opts.level || '');
  // Enhanced без курса намеренно НЕ включаем: контракт
  // bb-back-volume-priority — ≤25 сетов/сессию (прежнее поведение).
  const enhancedOnCourse = !!opts.onCourse && level === 'enhanced';
  if (!enhancedOnCourse && level !== 'advanced') return;
  const yrs = Number.isFinite(opts.trainingYears) ? (opts.trainingYears as number) : 0;
  const backWeekly =
    Number((plan as any).volumeTargets?.back?.targetSets) || Number((plan as any).mrvByMuscle?.back) || 0;
  if (backWeekly <= 0) return;
  for (const week of plan.weeks) {
    const w: any = week;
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
    // Только ВЫДЕЛЕННЫЕ тяговые дни (PPL Pull / bro Back): в Upper/Lower спина
    // co-main с грудью — форс 30/сессию вытеснял грудь (bb-split-balance
    // «грудь не голодает»). Владелец: «спины ППЛ 30/сессию».
    const backSessions = week.sessions.filter(
      (s) =>
        /Pull|Back/i.test(String((s as any).sessionTag || '')) &&
        s.exercises.some((e) => !(e as any).warmupActivator && e.muscle === 'back'),
    );
    if (!backSessions.length) continue;
    const perSessCanon = perSessionMuscleCap({
      muscle: 'back',
      level: opts.level,
      trainingYears: yrs,
      onCourse: opts.onCourse,
    });
    const perSessGoal = Math.max(2, Math.min(perSessCanon, Math.ceil(backWeekly / backSessions.length)));
    const exCap = perExerciseCap(opts.level, 'back', yrs, opts.onCourse);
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
      if (Array.isArray(e.workSets)) e.workSets.push({ ...sample });
      e.sets = (e.sets || 0) + 1;
    };
    for (const s of backSessions) {
      let backSets = setsOf(backExsOf(s));
      if (backSets >= perSessGoal) continue;
      let sesSets = setsOf(s.exercises.filter((e: any) => !(e as any).warmupActivator));
      while (backSets < perSessGoal) {
        const cand = pickSmallestBack(s);
        if (!cand) break;
        if (opts.maxWorkingSets && sesSets >= opts.maxWorkingSets) break;
        addSet(cand);
        backSets++;
        sesSets++;
      }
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
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0) || String(a.name).localeCompare(String(b.name)))[0];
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

/**
 * Честная реконсиляция целей объёма: targetSets и сравнение — в ОДНОЙ метрике
 * (effective, как валидатор). Если план физически не набирает цель (сессионный
 * бюджет, число движений источника, perExerciseCap/кап) — цель переопределяется
 * до достижимой (peak effective рабочих недель) с причиной в rationale.
 * Паритет циклового (`expandPlanToTargets`) и generic путей: раньше generic
 * fullbody_3 держал цель chest 50 при фактическом 24 (недостижимо).
 */
export function reconcileVolumeTargets(plan: BBPlan, opts: { maxWorkingSets?: number } = {}): void {
  const vt: any = (plan as any).volumeTargets;
  if (!vt) return;
  const achieved: Record<string, number> = {};
  for (const week of plan.weeks) {
    const w: any = week;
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
    const v = aggregateBBVolume(week.sessions) as any;
    for (const [m, x] of Object.entries(v)) achieved[m] = Math.max(achieved[m] || 0, (x as any).effectiveSets || 0);
  }
  if (!Array.isArray(plan.rationale)) (plan as any).rationale = [];
  for (const [m, target] of Object.entries(vt as Record<string, any>)) {
    const t = Number(target?.targetSets) || 0;
    // Снимаем прошлую строку этого же счётчика: пассажи реконсиляции могут
    // вызываться повторно, и оставленная старая строка врала бы о текущей цели.
    const label = MUSCLE_LABEL_RU[m] || m;
    const prefix = `📉 Цель «${label}» переопределена`;
    plan.rationale = plan.rationale.filter((l) => !String(l).startsWith(prefix));
    if (t <= 0) continue;
    const got = achieved[m] || 0;
    if (got < t * 0.9) {
      const prev = t;
      // Округление не должно ПРЕВЫШАТЬ достижимое (иначе цель 1 при факте 0.75
      // снова недостижима): округляем вниз, если round завышает.
      let next = Math.round(got);
      if (next > got) next = Math.floor(got);
      target.targetSets = next;
      plan.rationale.push(
        `📉 Цель «${label}» переопределена до достижимой: ${prev} → ${ruCount(target.targetSets, RU_SETS)}/нед (сессионный бюджет ${opts.maxWorkingSets ?? '—'}, число движений источника, perExerciseCap/кап).`,
      );
    }
  }
}

/**
 * Итерация C (D-1): правило прогрессии на каждое упражнение. Экспортируется,
 * чтобы билдер мог переустановить правило упражнениям, добавленным ПОЗДНИМИ
 * добивками: они появляются после финализатора и иначе остаются без правила
 * (bb-visual/bb-progression-rule падали на новом упражнении «Махи гантелями»).
 */
export function assignProgressionRules(next: BBPlan, options: BBFinalizeOptions = {}): void {
  const specMusclesForRules = new Set<string>([
    ...((options.priorityMuscles as string[]) || []),
    ...(((next as any).priorityMuscles as string[]) || []),
  ]);
  const focusForRules = String((next as any).trainingFocus || '');
  for (const week of next.weeks) {
    const phaseForRules = String((week as any).phase || 'accumulation');
    const deloadForRules = !!(week as any).isDeloadLike || !!(week as any).deload || phaseForRules === 'deload';
    for (const session of week.sessions) {
      for (const ex of session.exercises) {
        try {
          ex.progressionRule = buildProgressionRule(ex as any, {
            phase: phaseForRules,
            isDeload: deloadForRules,
            isSpecMuscle: specMusclesForRules.has(ex.muscle),
            trainingFocus: focusForRules,
          });
        } catch {
          /* правило не критично для плана — финализацию не роняем */
        }
      }
    }
  }
}

/**
 * Поздняя страховка «одиночных» рабочих упражнений.
 *
 * Распределение объёма/бюджет сессии может оставить primary/accessory с
 * `sets = 1` даже в рабочую неделю (аудит 2026-11: upper_lower_6 enhanced,
 * Гакк-приседания). Один сет — это не рабочий стимул, а регресс: техники
 * (DC/Rest-Pause/Myo/drop/BFR) и deload/taper/peak сюда не входят, они
 * законно держат 1 слот. Сет НЕ добавляем (капы/объём не трогаем), а
 * переносим один сет у той же мышцы из соседнего упражнения с запасом
 * (donor ≥ 3 → останется ≥ 2). Это сохраняет недельный объём и лимиты сессии.
 */
export function repairSingleSetExercises(next: BBPlan): void {
  if (!next || !Array.isArray(next.weeks)) return;
  // Каталог/шаблоны могут переиспользовать одни и те же объекты упражнений
  // между планами и неделями. Мутация `sets/workSets` «на месте» протекала в
  // чужие планы (zero-state: chest 13→15, hamstrings 12→10). Клонируем перед
  // ремонтом — правка остаётся локальной для этого плана.
  for (const week of next.weeks as any[]) {
    if (!week || !Array.isArray(week.sessions)) continue;
    for (const session of week.sessions) {
      if (!session || !Array.isArray(session.exercises)) continue;
      session.exercises = session.exercises.map((e: any) =>
        e
          ? {
              ...e,
              workSets: Array.isArray(e.workSets) ? e.workSets.map((ws: any) => (ws ? { ...ws } : ws)) : e.workSets,
            }
          : e,
      );
    }
  }
  const isTechnique = (e: any): boolean => {
    if (!e) return true;
    if (Array.isArray(e.workSets) && e.workSets.some((ws: any) => !!ws?.technique)) return true;
    return /DC Rest-Pause|Rest-Pause|Myo-reps|Drop-set|дроп|кластер|cluster|21s|негатив|lengthened|FST-7|GVT|Gironda|DoggCrapp|BFR|окклюз|partial/i.test(
      String(e.comment || ''),
    );
  };
  const canDonate = (e: any): boolean => {
    if (!e || e.optional || e.warmupActivator || isTechnique(e)) return false;
    if (Array.isArray(e.workSets)) return e.workSets.length >= 3;
    return Number(e.sets) >= 3;
  };
  // Сырой `muscle` может отсутствовать/быть общим (shoulders) — переносить сет
  // между разными реальными мышцами нельзя. Сверяем и канонический ключ.
  const sameMuscle = (a: any, b: any): boolean => {
    const am = String(a?.muscle || '');
    const bm = String(b?.muscle || '');
    if (!am || !bm || am !== bm) return false;
    const at = trueMuscleOf({ name: a.name || a.exerciseName, muscle: am } as any) || am;
    const bt = trueMuscleOf({ name: b.name || b.exerciseName, muscle: bm } as any) || bm;
    return at === bt;
  };
  const moveOne = (donor: any, target: any): void => {
    // Переносим РОВНО один рабочий сет: donor −1, target +1.
    // P1-3: копируем СОБСТВЕННЫЙ workSet target (а не вес/повторы донора!), иначе
    // разводка гантелей 15кг×15 получала сет от жима лёжа 100кг×6.
    const hasDonorSets = Array.isArray(donor.workSets) && donor.workSets.length > 0;
    if (hasDonorSets) {
      donor.workSets.pop();
      donor.sets = Math.max(2, donor.workSets.length);
    } else {
      donor.sets = Math.max(2, Number(donor.sets) - 1);
    }
    if (!Array.isArray(target.workSets)) target.workSets = [];
    const template = target.workSets[target.workSets.length - 1] ||
      target.workSets[0] || {
        reps: target.repsRange?.[0] || 10,
        rir: target.rir ?? 2,
        weight: 0,
        restSeconds: target.restSeconds ?? 90,
      };
    const clone = { ...template };
    // Не дублируем технику последнего подхода при клонировании
    if ((clone as any).technique) delete (clone as any).technique;
    target.workSets.push(clone);
    while (target.workSets.length < 2) target.workSets.push({ ...clone });
    target.sets = target.workSets.length;
  };
  for (const week of next.weeks as any[]) {
    if (!week || !Array.isArray(week.sessions)) continue;
    const phase = String(week.phase || '').toLowerCase();
    if (
      week.deload === true ||
      week.taper === true ||
      week.taperApplied === true ||
      week.peakWeek === true ||
      week.contestPhase ||
      phase === 'deload' ||
      (typeof week.prepProtocol === 'string' && week.prepProtocol)
    )
      continue;
    for (const session of week.sessions) {
      if (!session || !Array.isArray(session.exercises)) continue;
      for (const target of [...session.exercises]) {
        if (!target || Number(target.sets) !== 1 || target.optional || target.warmupActivator || isTechnique(target))
          continue;
        // target мог быть удалён предыдущей консолидацией — не трогаем.
        if (!session.exercises.includes(target)) continue;
        // 1) донор в той же сессии — не меняет структуру дня.
        let donor = session.exercises.find((d: any) => d !== target && sameMuscle(d, target) && canDonate(d));
        // 2) донор в другой сессии той же недели — недельный объём мышцы сохраняется.
        if (!donor) {
          for (const other of week.sessions) {
            if (!other || other === session || !Array.isArray(other.exercises)) continue;
            donor = other.exercises.find((d: any) => d !== target && sameMuscle(d, target) && canDonate(d));
            if (donor) break;
          }
        }
        if (donor) {
          moveOne(donor, target);
          continue;
        }
        // 3) Донора нет, но в сессии есть второй same-muscle односетовик
        // (fullbody_2 beginner: два жима на грудь по 1 сету). Это не стимул и
        // не ремонт «переносом»: объединяем два слота в один, повторяя
        // собственный шаблон target. Недельный объём мышцы сохраняется —
        // удалённый сет возвращается как второй рабочий сет target.
        const twin = session.exercises.find(
          (d: any) =>
            d !== target &&
            Number(d.sets) === 1 &&
            !d.optional &&
            !d.warmupActivator &&
            !isTechnique(d) &&
            sameMuscle(d, target),
        );
        if (!twin) continue;
        // Не удаляем главное движение ради изоляции: при pre_exhaust изоляция
        // может стоять первой, и target окажется accessory. Оставляем слот с
        // более сильной ролью/компаундом, второму отдаём его же шаблон сета.
        const keepRank = (d: any) => (d.role === 'primary' ? 2 : 0) + (isCompoundEx(d) ? 1 : 0);
        const keeper = keepRank(twin) > keepRank(target) ? twin : target;
        const loser = keeper === target ? twin : target;
        if (!Array.isArray(keeper.workSets)) keeper.workSets = [];
        const template = keeper.workSets[0] || { reps: keeper.repsRange?.[0] || 8, rir: keeper.rir ?? 2, weight: 0 };
        if (keeper.workSets.length > 2) keeper.workSets = keeper.workSets.slice(0, 2);
        while (keeper.workSets.length < 2) keeper.workSets.push({ ...template });
        keeper.sets = 2;
        session.exercises = session.exercises.filter((x: any) => x !== loser);
      }
    }
  }
}

/**
 * Отпечаток структурных правок плана. Нужен, чтобы повторная финализация
 * неизменённого плана была строго no-op (аудит 2026-11: sets «гуляли» 4↔2
 * между одинаковыми прогонами), но ручные правки сетов/упражнений/весов
 * по-прежнему запускали полный пересчёт.
 */
function bbFinalizeInputFingerprint(plan: any): string {
  const weeks = Array.isArray(plan?.weeks)
    ? plan.weeks.map((w: any) => ({
        week: w?.week,
        phase: w?.phase,
        deload: !!w?.deload,
        taper: !!(w?.taper || w?.taperApplied),
        sessions: (w?.sessions || []).map((s: any) => ({
          tag: s?.sessionTag ?? s?.tag,
          exercises: (s?.exercises || []).map((e: any) => [
            e?.name || e?.exerciseName,
            e?.muscle,
            e?.sets,
            e?.role,
            (Array.isArray(e?.workSets) ? e.workSets : []).map((ws: any) => [
              ws?.weight,
              ws?.reps,
              ws?.rir,
              ws?.technique || '',
            ]),
          ]),
        })),
      }))
    : [];
  return JSON.stringify({
    weeks,
    vt: plan?.volumeTargets,
    pm: plan?.priorityMuscles,
    ss: plan?.specializationSchedule,
  });
}

/**
 * Обновить подпись после поздних проходов билдера (assignProgressionRules,
 * sync, добивки): иначе UI-revalidate не видел совпадения и зря пересобирал
 * уже финализированный план. Опции берутся из buildContext.
 */
export function stampBBPlanFinalizeSignature(plan: BBPlan): void {
  const ctx = (plan as any)?.buildContext;
  if (!ctx || typeof ctx !== 'object') return;
  const optionsFp =
    typeof ctx.finalizeOptionsFingerprint === 'string'
      ? ctx.finalizeOptionsFingerprint
      : bbFinalizeOptionsFingerprint(ctx);
  ctx.finalizeSignature = `${bbFinalizeInputFingerprint(plan)}|${optionsFp}`;
}

function bbFinalizeOptionsFingerprint(options: any): string {
  const pick = [
    'level',
    'trainingYears',
    'onCourse',
    'volumeRegime',
    'doseAwareMrv',
    'courseIntensity',
    'maxWorkingSets',
    'maxExercises',
    'priorityMuscles',
    'specializationSchedule',
    'specExplicitSchedule',
    'mrvMultiplier',
    'gradedMuscles',
    'gradedInjuries',
    'mobilityRestrictions',
    'autoTaper',
    'sex',
    'patternId',
    'trainingVolumeMode',
    'autoIntensityTechniques',
    'ensureMinimumVolume',
    'controlledRotation',
    'rotationMode',
    'volumeGoal',
    'volumeScheme',
    'supersetMode',
    'goal',
    'preserveSource',
    'bodyweightCapability',
    'favoriteExercises',
    'allowStrengthLifts',
    'expandAllMuscles',
    'feederMaxExercises',
    'mevCalibration',
    'inputWarnings',
    'equipment',
    'excludedExercises',
    'excludedMuscles',
    'avoidAxialLoad',
    'methodology',
    'checkOrder',
    'reorder',
    'phaseSafety',
    'workMax',
    'fst7Seven',
    'soloInsulin',
    'dcWidowmaker',
  ];
  const out: Record<string, unknown> = {};
  for (const key of pick) out[key] = options?.[key];
  return JSON.stringify(out);
}

/**
 * Общий последний проход для generic, проф-циклов и библиотечных программ.
 * Не меняет объём и не добавляет упражнения: только приводит форму результата
 * к единому BBPlan-контракту и восстанавливает тренерский порядок там, где
 * выбран adapt-путь.
 */
export function finalizeBBPlan(plan: BBPlan, options: BBFinalizeOptions = {}): BBPlan {
  if (!plan) {
    console.warn('[bb-finalize] finalizeBBPlan: plan is null/undefined — returning empty plan');
    return {
      pattern: {
        id: 'unknown',
        name: 'Unknown',
        rotationDays: 7,
        sessionsPerRotation: 1,
        schedule: [],
        level: [],
        description: '',
      },
      weeks: [],
      rotationMuscleVolume: {},
      rationale: [],
    };
  }
  if (!plan.weeks || plan.weeks.length === 0) {
    console.warn('[bb-finalize] finalizeBBPlan: plan.weeks is empty — returning plan as-is');
    return plan;
  }
  options = {
    ...options,
    equipment: options.equipment ?? plan.safetyConstraints?.equipment,
    excludedExercises: options.excludedExercises ?? plan.safetyConstraints?.excludedExercises,
    excludedMuscles: options.excludedMuscles ?? plan.safetyConstraints?.excludedMuscles,
    avoidAxialLoad: options.avoidAxialLoad ?? plan.safetyConstraints?.avoidAxialLoad,
  };
  // Волна 0 follow-up (аудит-2, идемпотентность revalidate): ПОВТОРНАЯ
  // финализация обязана идти с тем же ПЕД/сессионным контекстом, что сборка.
  // План после первой финализации несёт buildContext — без него UI-revalidate
  // курсового плана считал капы как у натурала (спина 60 → 24) и резал объём
  // на каждом ручном изменении веса/сетов. Первичная сборка (buildContext ещё
  // нет) не затрагивается — поведение первых прогонов байт-в-байт.
  const priorCtx = (plan as any).buildContext;
  if (priorCtx && typeof priorCtx === 'object') {
    options = {
      ...options,
      level: options.level ?? priorCtx.level,
      trainingYears: options.trainingYears ?? priorCtx.trainingYears,
      onCourse: options.onCourse ?? priorCtx.onCourse,
      volumeRegime: options.volumeRegime ?? priorCtx.volumeRegime,
      doseAwareMrv: options.doseAwareMrv ?? priorCtx.doseAwareMrv,
      courseIntensity: (options as any).courseIntensity ?? priorCtx.courseIntensity,
      maxWorkingSets: options.maxWorkingSets ?? priorCtx.maxWorkingSets,
      maxExercises: options.maxExercises ?? priorCtx.maxExercises,
      priorityMuscles: options.priorityMuscles ?? priorCtx.priorityMuscles,
      specializationSchedule: options.specializationSchedule ?? priorCtx.specializationSchedule,
      specExplicitSchedule: options.specExplicitSchedule ?? priorCtx.specExplicitSchedule,
      mrvMultiplier: options.mrvMultiplier ?? priorCtx.mrvMultiplier,
      gradedMuscles: options.gradedMuscles ?? priorCtx.gradedMuscles,
      gradedInjuries: options.gradedInjuries ?? priorCtx.gradedInjuries,
      mobilityRestrictions: options.mobilityRestrictions ?? priorCtx.mobilityRestrictions,
      autoTaper: options.autoTaper ?? priorCtx.autoTaper,
      sex: options.sex ?? priorCtx.sex,
      patternId: options.patternId ?? priorCtx.patternId,
      trainingVolumeMode: options.trainingVolumeMode ?? priorCtx.trainingVolumeMode,
      autoIntensityTechniques: options.autoIntensityTechniques ?? priorCtx.autoIntensityTechniques,
      ensureMinimumVolume: options.ensureMinimumVolume ?? priorCtx.ensureMinimumVolume,
      controlledRotation: options.controlledRotation ?? priorCtx.controlledRotation,
      rotationMode: options.rotationMode ?? priorCtx.rotationMode,
      volumeGoal: options.volumeGoal ?? priorCtx.volumeGoal,
      volumeScheme: options.volumeScheme ?? priorCtx.volumeScheme,
      supersetMode: options.supersetMode ?? priorCtx.supersetMode,
      goal: options.goal ?? priorCtx.goal,
      bodyweightCapability: options.bodyweightCapability ?? priorCtx.bodyweightCapability,
      favoriteExercises: options.favoriteExercises ?? priorCtx.favoriteExercises,
      allowStrengthLifts: options.allowStrengthLifts ?? priorCtx.allowStrengthLifts,
      expandAllMuscles: options.expandAllMuscles ?? priorCtx.expandAllMuscles,
      feederMaxExercises: options.feederMaxExercises ?? priorCtx.feederMaxExercises,
      mevCalibration: options.mevCalibration ?? priorCtx.mevCalibration,
      methodology: options.methodology ?? priorCtx.methodology,
      checkOrder: options.checkOrder ?? priorCtx.checkOrder,
      reorder: options.reorder ?? priorCtx.reorder,
      phaseSafety: options.phaseSafety ?? priorCtx.phaseSafety,
      workMax: options.workMax ?? priorCtx.workMax,
      fst7Seven: options.fst7Seven ?? priorCtx.fst7Seven,
      soloInsulin: options.soloInsulin ?? priorCtx.soloInsulin,
      dcWidowmaker: options.dcWidowmaker ?? priorCtx.dcWidowmaker,
      inputWarnings: options.inputWarnings ?? priorCtx.inputWarnings,
    };
  }
  const priorSignature = (priorCtx as any)?.finalizeSignature;
  const finalizeOptionsFp = bbFinalizeOptionsFingerprint(options);
  const currentSignature = `${bbFinalizeInputFingerprint(plan)}|${finalizeOptionsFp}`;
  if (priorSignature && priorSignature === currentSignature) return plan;

  const next: BBPlan = {
    ...plan,
    safetyConstraints: {
      ...plan.safetyConstraints,
      ...(options.equipment !== undefined ? { equipment: options.equipment } : {}),
      ...(options.excludedExercises !== undefined ? { excludedExercises: options.excludedExercises } : {}),
      ...(options.excludedMuscles !== undefined ? { excludedMuscles: options.excludedMuscles } : {}),
      ...(options.avoidAxialLoad !== undefined ? { avoidAxialLoad: options.avoidAxialLoad } : {}),
    },
    weeks: plan.weeks.map((week) => ({
      ...week,
      sessions: week.sessions.map((session) => ({
        ...session,
        exercises: session.exercises.map((ex: any) => ({
          ...ex,
          ...(Array.isArray(ex?.repsRange) ? { repsRange: [...ex.repsRange] } : {}),
          ...(Array.isArray(ex?.workSets)
            ? {
                workSets: ex.workSets.map((ws: any) => ({
                  ...ws,
                  ...(Array.isArray(ws?.miniSets) ? { miniSets: ws.miniSets.map((ms: any) => ({ ...ms })) } : {}),
                })),
              }
            : {}),
          ...(Array.isArray(ex?.warmupSets) ? { warmupSets: ex.warmupSets.map((ws: any) => ({ ...ws })) } : {}),
        })),
      })),
    })),
  };
  (next as any).buildContext = {
    level: options.level,
    trainingYears: options.trainingYears,
    onCourse: options.onCourse,
    volumeRegime: options.volumeRegime,
    doseAwareMrv: options.doseAwareMrv,
    courseIntensity: (options as any).courseIntensity,
    maxWorkingSets: options.maxWorkingSets,
    maxExercises: options.maxExercises,
    priorityMuscles: options.priorityMuscles,
    specializationSchedule: options.specializationSchedule,
    specExplicitSchedule: options.specExplicitSchedule,
    mrvMultiplier: options.mrvMultiplier,
    gradedMuscles: options.gradedMuscles,
    gradedInjuries: options.gradedInjuries,
    mobilityRestrictions: options.mobilityRestrictions,
    autoTaper: options.autoTaper,
    sex: options.sex,
    patternId: options.patternId,
    trainingVolumeMode: options.trainingVolumeMode,
    autoIntensityTechniques: options.autoIntensityTechniques,
    ensureMinimumVolume: options.ensureMinimumVolume,
    controlledRotation: options.controlledRotation,
    rotationMode: options.rotationMode,
    volumeGoal: options.volumeGoal,
    volumeScheme: options.volumeScheme,
    supersetMode: options.supersetMode,
    goal: options.goal,
    bodyweightCapability: options.bodyweightCapability,
    favoriteExercises: options.favoriteExercises,
    allowStrengthLifts: options.allowStrengthLifts,
    expandAllMuscles: options.expandAllMuscles,
    feederMaxExercises: options.feederMaxExercises,
    mevCalibration: options.mevCalibration,
    methodology: options.methodology,
    checkOrder: options.checkOrder,
    reorder: options.reorder,
    phaseSafety: options.phaseSafety,
    workMax: options.workMax,
    fst7Seven: options.fst7Seven,
    soloInsulin: options.soloInsulin,
    dcWidowmaker: options.dcWidowmaker,
    inputWarnings: options.inputWarnings,
  };
  for (const week of next.weeks)
    for (const session of week.sessions) {
      session.exercises = session.exercises.map((ex) => (ex.muscle === 'back' ? annotateBackExercise(ex) : ex));
    }
  syncBBPlanSetShape(next);
  // 🏁 Contest prep guard: план сконфигурирован каноническим prep-движком
  // (contestPhase/peakWeek/prepProtocol) — его недели уже сформированы:
  // подготовка (режим RIR 1–3/объём), финальная (×0.9), taper (кривая),
  // пик-неделя (памп). Повторная финализация (revalidate после ручных правок
  // в «Коррекции») НЕ должна перестраивать состав/объём — только форма.
  // Ручные правки пользователя применяются ДО revalidate (exerciseEdits →
  // applyEditsToPlan), поэтому ранний return их не теряет.
  if (
    next.weeks.some(
      (w: any) =>
        w.peakWeek === true ||
        w.contestPhase === 'taper' ||
        w.contestPhase === 'peak_week' ||
        (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')),
    )
  ) {
    // Safety-backstop поверх prep: HARD-движения новичка/любителя меняются на
    // регрессию той же мышцы (объём цел — только имя/вес). Позиция — до return,
    // иначе prep-план после revalidate остаётся со становой у новичка.
    enforceExerciseLevels(next, options);
    if (!options.preserveSource) purgeExcludedMuscleExercises(next, options);
    syncBBPlanSetShape(next);
    refreshBBPlanSnapshots(next, {
      validationOptions: {
        level: options.level,
        trainingYears: options.trainingYears,
        equipment: options.equipment,
        excludedExercises: options.excludedExercises,
        excludedMuscles: options.excludedMuscles,
        avoidAxialLoad: options.avoidAxialLoad,
        checkOrder: options.checkOrder,
        methodology: options.methodology,
        specializationTargets: (options as any).priorityMuscles,
        onCourse: options.onCourse,
        trainingVolumeMode: (options as any).trainingVolumeMode,
        maxWorkingSets: options.maxWorkingSets,
        maxExercises: options.maxExercises,
      } as any,
      specTargets: (options as any).priorityMuscles,
      canonicalMuscle: (m: string) => (WEAK_TO_MUSCLE as Record<string, string>)[m] || m,
      refreshFrequency: true,
      refreshValidationRationale: true,
      refreshRotationRationale: true,
    });
    (next as any).buildContext = {
      ...((next as any).buildContext || {}),
      finalizeOptionsFingerprint: finalizeOptionsFp,
      finalizeSignature: `${bbFinalizeInputFingerprint(next)}|${finalizeOptionsFp}`,
    };
    return next;
  }
  // 🏁 Contest prep guard: недели, управляемые каноническим prep-движком
  // (taper/пик-неделя с prepProtocol/contestPhase), НЕ должны получать объём
  // от финализатора при повторной финализации (revalidate после ручных правок):
  // иначе leg-target/feeders/back-аллокации «раздувают» taper обратно.
  const isPrepControlled = (w: any): boolean =>
    w.contestPhase === 'taper' ||
    w.contestPhase === 'peak_week' ||
    (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) ||
    w.peakWeek === true;
  const planHasPrep = next.weeks.some(isPrepControlled);
  // Generic taper: последние 3 недели перед deload/концом — объём ×0.75/0.50.
  // Leg/back heavy allocation не должен раздувать taper (иначе ×0.5 от накрученных 12).
  const isGenericTaperWeek = (w: any): boolean => {
    if (isPrepControlled(w)) return false;
    if (w.phase === 'deload' || (w as any).deload) return false;
    const total = next.weeks.length;
    if (total < 4) return false;
    const patId = String((next as any).pattern?.id || '');
    const isProgramSource = patId.startsWith('program_') || patId.startsWith('cycle');
    if (
      options.autoTaper === false &&
      !isProgramSource &&
      (w as any).taperApplied !== true &&
      (w as any).taper !== true
    ) {
      return false;
    }
    return w.week >= total - 2;
  };
  // Final hard invariant for adaptive high-volume leg sessions. This is kept
  // after every other pass so fatigue/rotation cannot silently turn a major
  // leg group into one 3-4 set exercise.
  if (!options.preserveSource && options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3) {
    const globalLegExcl = expandExcludedMuscles(options.excludedMuscles || []);
    const gradedLegSet = new Set(options.gradedMuscles || []);
    for (const week of next.weeks) {
      if (isPrepControlled(week) || isGenericTaperWeek(week)) continue; // prep/taper-недели не раздуваем
      if ((week as any).phase === 'deload' || (week as any).deload) continue;
      const wkLegExcl = expandExcludedMuscles([
        ...globalLegExcl,
        ...(Array.isArray((week as any).excludedMuscles) ? (week as any).excludedMuscles : []),
      ]);
      for (const session of week.sessions) {
        if (!/Legs|Lower|LowerPower|LowerHyp/.test(session.sessionTag || '')) continue;
        const target = (options.trainingYears ?? 0) >= 6 ? 12 : 10;
        for (const muscle of ['quads', 'hamstrings', 'glutes']) {
          if (wkLegExcl.has(muscle) || gradedLegSet.has(muscle)) continue;
          const items = session.exercises.filter((e: any) => !(e as any).warmupActivator && e.muscle === muscle);
          if (!items.length) continue;
          let total = items.reduce((n: number, e: any) => n + e.sets, 0);
          for (const e of items) {
            while (total < target && e.sets < 5) {
              const sample = e.workSets?.[e.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
              e.sets += 1;
              e.workSets.push({ ...sample });
              total += 1;
            }
            if (total >= target) break;
          }
          if (total < target) {
            const used = new Set(items.map((e: any) => e.name));
            const candidate =
              EXERCISE_CATALOG.find(
                (x: any) => trueMuscleOf(x) === muscle && !used.has(x.name) && bbLateCandidateOk(x, options, true),
              ) ||
              EXERCISE_CATALOG.find(
                (x: any) => trueMuscleOf(x) === muscle && !used.has(x.name) && bbLateCandidateOk(x, options, false),
              );
            if (candidate) {
              const base: any = items[0];
              const wm = options.workMax?.[muscle] || 80;
              const sets = Math.min(4, target - total);
              const legChar = base?.character || 'тяж';
              const legRepsRange: [number, number] =
                Array.isArray(base?.repsRange) && base.repsRange.length >= 2
                  ? [Number(base.repsRange[0]) || 8, Number(base.repsRange[1]) || 12]
                  : [8, 12];
              const legRir = base?.rir ?? 2;
              const legRest = base?.restSeconds ?? 90;
              const legReps = base?.workSets?.[0]?.reps ?? 10;
              const legWeight = Math.round(wm * 0.45 * 10) / 10;
              session.exercises.push({
                muscle,
                name: candidate.name,
                exerciseName: candidate.name,
                role: 'accessory',
                character: legChar,
                sets,
                repsRange: legRepsRange,
                rir: legRir,
                restSeconds: legRest,
                warmupSets: [],
                workSets: Array.from({ length: sets }, () => ({
                  reps: legReps,
                  rir: legRir,
                  weight: legWeight,
                  restSeconds: legRest,
                })),
                rationale: 'Опытный уровень: добор целевого объёма ног',
              });
            }
          }
        }
      }
    }
  }
  // P1-2 (аудит 2026-11): исключённые мышцы убираем всегда (и в faithful-режиме) —
  // это выполнение ограничения травм, а не перестановка упражнений. До
  // syncBBPlanSetShape, чтобы итоговые сеты/счётчики считались уже без них.
  if (!options.preserveSource) purgeExcludedMuscleExercises(next, options);
  syncBBPlanSetShape(next);
  if (!options.preserveSource && options.phaseSafety) applyAdaptivePhaseSafety(next);
  // P2-3 (аудит 2026-11): safety-ремонт — не перестановка: он меняет только имя упражнения
  // и вес (порядок, число упражнений и сеты сохраняются). Гейт `reorder` (то есть режим
  // «faithful» с `reorder:false`) держал на таком плане error-коды валидатора
  // `excluded_exercise_present` / `equipment_restriction_violation` /
  // `axial_restriction_violation` навсегда — при том что `purgeExcludedMuscleExercises`
  // от `reorder` уже не зависит. Теперь так же и здесь.
  if (!options.preserveSource) repairAdaptiveSafety(next, options);
  // 🏁 Prep guard: feeders/ротация добавляют или заменяют упражнения — для taper/пик
  // недель это нарушает «без новых упражнений и без роста объёма».
  if (!options.preserveSource && options.ensureMinimumVolume && !planHasPrep) addAdaptiveMEVFeeders(next, options);
  if (!options.preserveSource && options.controlledRotation && !planHasPrep)
    applyControlledAccessoryRotation(next, options);
  // Последний back allocation после rotation/fatigue/taper: именно здесь
  // проверяем фактические финальные сеты, а не промежуточный план.
  for (const week of next.weeks) {
    if (isPrepControlled(week) || isGenericTaperWeek(week)) continue; // prep/taper-недели: объём и состав фиксированы
    // BUG-FIX (audit 2026-08): deload-недели не получают leg/arm/chest-аллокации —
    // иначе тяжёлые блоки раздувают разгрузку (glutes 16.2 > cap 12 в deload).
    if ((week as any).phase === 'deload' || (week as any).deload) continue;
    // Аудит-2: taper-недели не получают аддитивные добивки (головки рук,
    // малые группы) на повторной финализации — иначе taper откатывается.
    if ((week as any).taperApplied === true || (week as any).taper === true) continue;
    for (const session of week.sessions) {
      allocateExperiencedArmSession(session, week, options);
      allocateExperiencedLegSession(session, week, options);
      diversifyExperiencedChestSession(session, week, options);
      ensureRearDeltInPull(session, week, options);
      ensureArmHeadCoverage(session, week, options);
      // Специализация/малые группы — только для генераторных планов (pattern.id):
      // произвольные/faithful входы сохраняют исходный набор упражнений.
      if ((next as any).pattern?.id) {
        const weekOptions = options.specializationSchedule?.active
          ? {
              ...options,
              priorityMuscles: specResForWeekSchedule(options.specializationSchedule, week.week).targets,
            }
          : options;
        ensureWeakPatternCoverage(session, weekOptions);
        ensureSmallMuscleQuality(session, week, options);
      }
    }
  }
  // Аудит Sep 2026 (P0-3): quads-гарантия для женских глут-сплитов (female_glute_5
  // не имеет quads-слота, leg-гарантии гейтятся на /Legs|Lower/ и мимо тегов Glutes).
  if (!options.preserveSource && !planHasPrep) ensureQuadsCoverageForGluteTags(next, options);
  // Аудит-2 (Волна 0): сплиты БЕЗ дня ног (push_pull_2) давали ногам 0 прямого
  // объёма — покрывающий проход добивает низ (нижняя часть тела обязательна).
  if (!options.preserveSource && !planHasPrep) ensureLegsCoverageForUpperOnlySplits(next, options);
  for (const week of next.weeks) {
    // 🏁 Prep guard: недели, управляемые contest prep, не проходят MEV-guard/
    // tidy/fit/repair/back-баланс — повторная финализация (revalidate после ручных
    // правок) НЕ должна менять их упражнения/объём (пользовательские правки и
    // prep-кривая сохраняются).
    if (isPrepControlled(week)) continue;
    // MEV-guard карта недели: бюджет не режет сеты ниже ceil(MEV/частота) —
    // иначе natural-планы получают deficit, а fill не может добавить (сессии
    // на лимите). Только для генераторных планов (pattern.id): произвольные/
    // faithful входы сохраняют исходный объём (контракт финализатора).
    const guardMap: Record<string, number> = {};
    if (options.level && !options.preserveSource && (next as any).pattern?.id) {
      // Волна 5.3: единый структурный детектор разгрузки (флаг/фаза/deload;
      // комментарий — legacy-фолбэк внутри helper).
      if (!isDeloadLikeWeek(week)) {
        const sessionsWith = new Map<string, number>();
        for (const s of week.sessions) {
          const seenInSession = new Set<string>();
          for (const e of s.exercises) {
            if ((e as any).warmupActivator) continue;
            seenInSession.add(e.muscle);
          }
          for (const m of seenInSession) sessionsWith.set(m, (sessionsWith.get(m) || 0) + 1);
        }
        for (const [muscle, freq] of sessionsWith) {
          const lm = lmForFinalize(options, muscle);
          if (!lm) continue;
          // Малые группы — константный минимум (freq может раздуваться
          // промежуточными проходами, ломая guard): calves 5, traps 6 (MEV
          // enhanced), forearms/abs 5, glutes 4 (natural-сплиты теряют их).
          const isBegGuard = options.level === 'beginner';
          const isIntGuard = options.level === 'intermediate';
          guardMap[muscle] =
            muscle === 'traps'
              ? isBegGuard
                ? 3
                : isIntGuard
                  ? 4
                  : 6
              : ['calves', 'forearms', 'abs'].includes(muscle)
                ? isBegGuard
                  ? 3
                  : isIntGuard
                    ? 4
                    : 5
                : muscle === 'glutes'
                  ? isBegGuard
                    ? 3
                    : 4
                  : Math.max(2, Math.ceil(lm.mev / freq));
        }
      }
    }
    for (const session of week.sessions) {
      // Если суммарный MEV-guard сессии превышает лимит — масштабируем guard'ы
      // пропорционально (минимум 2), иначе бюджет не сможет уложиться в лимит.
      const maxWorkingSets = options.maxWorkingSets ?? 24;
      let sessionGuard = guardMap;
      if (Object.keys(guardMap).length) {
        let totalGuard = 0;
        const sesGuard: Record<string, number> = {};
        for (const e of session.exercises) {
          const g = guardMap[e.muscle];
          if (g) {
            sesGuard[e.muscle] = g;
            totalGuard += g;
          }
        }
        if (totalGuard > maxWorkingSets) {
          const scale = maxWorkingSets / totalGuard;
          for (const m of Object.keys(sesGuard)) sesGuard[m] = Math.max(2, Math.floor(sesGuard[m] * scale));
        }
        // На курсе руки держат флор 4 даже после масштаба: иначе fit
        // сбривает аксессуарные руки до 2 при защищённых праймари груди/спины
        // (доказано BBDBG-трассировкой: remBudget 32/40, а итог 2/сессию).
        // Сброс идёт через другие аксессуары/удаления; last-for-muscle защита
        // фита страхует от полного удаления. Натуралов не касается.
        if (options.onCourse) {
          for (const m of ['biceps', 'triceps']) {
            if (sesGuard[m] != null) sesGuard[m] = Math.max(sesGuard[m], 4);
          }
        }
        sessionGuard = sesGuard;
      }
      if (!options.preserveSource && options.reorder !== false) {
        session.exercises = tidySessionExercises(
          session.exercises,
          undefined,
          session.sessionTag,
          options.priorityMuscles,
          options.methodology,
          // Про-объём спины (6+ лет) — до 6 back-паттернов; cap 4 срезал бы
          // vertical/lat после allocation (паттерны, а не сеты).
          options.level === 'enhanced' && (options.trainingYears ?? 0) >= 6 ? 6 : 4,
          options.goal,
        );
        dedupeAdaptivePatterns(
          session,
          options.priorityMuscles,
          options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3,
          isPPLPattern(options, next),
        );
      }
      // Faithful сохраняет исходный набор и порядок, но safety-budget
      // обязателен для каждого режима и источника BB-auto.
      const fitted = options.preserveSource
        ? { removed: [], cost: estimateBBSessionCost(session) }
        : fitBBSessionToBudget(session, {
            maxExercises: options.maxExercises ?? (isPPLPattern(options, next) ? 12 : 10),
            maxWorkingSets,
            minSetsByMuscle: sessionGuard,
            ...(options.avoidAxialLoad ? { maxAxial: 8 } : {}),
            maxTimeSeconds:
              (options.trainingYears ?? 0) >= 6 && (options.level === 'enhanced' || options.onCourse)
                ? 175 * 60
                : options.onCourse
                  ? 135 * 60
                  : 112 * 60,
          });
      if (fitted.removed.length > 0) {
        next.rationale.push(
          `Fatigue budget: ${session.sessionTag || `день ${session.day}`} — удалено ${ruAdjCount(fitted.removed.length, RU_ADJ_SECONDARY, RU_EXERCISES)}, расчётная длительность ${Math.round(fitted.cost.timeSeconds / 60)} мин.`,
        );
      }
    }
  }
  // Финальный инвариант груди (после fit): грудь в Upper/ChestBack/Push — со-главная
  // со спиной, как и ноги/спина защищены от fit-резки. Добиваем грудь до target
  // (14-18 сетов/сессию), иначе fit урезал её после diversify (спина 22, грудь 9).
  if (!options.preserveSource && options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3) {
    const chestExclGlobal = expandExcludedMuscles(options.excludedMuscles || []);
    const chestGradedSet = new Set(options.gradedMuscles || []);
    const chestLimits = finalizeSessionLimits(options, next);
    const chestMaxEx = options.maxExercises ?? chestLimits.maxExercises;
    const chestMaxSets = options.maxWorkingSets ?? chestLimits.maxWorkingSets;
    for (const week of next.weeks) {
      // P1-5: chest co-main invariant не должен раздувать грудь в делод/тапер-неделях!
      if (
        isPrepControlled(week) ||
        isGenericTaperWeek(week) ||
        (week as any).deload ||
        (week as any).phase === 'deload'
      )
        continue;
      const chestExclWk = expandExcludedMuscles([
        ...chestExclGlobal,
        ...(Array.isArray((week as any).excludedMuscles) ? (week as any).excludedMuscles : []),
      ]);
      if (chestExclWk.has('chest') || chestGradedSet.has('chest')) continue;
      for (const session of week.sessions) {
        if (!/^(Push|Chest|ChestBack|Upper|UpperPower|UpperHyp|Torso)$/i.test(session.sessionTag || '')) continue;
        const donorSet = tradeoffDonorsForWeek(options, (week as any)?.week ?? 0);
        if (donorSet.has('chest') || donorSet.has('shoulders')) continue;
        const working = session.exercises.filter((e: any) => !(e as any).warmupActivator);
        const chest = working.filter((e: any) => e.muscle === 'chest');
        if (!chest.length) continue;
        let workingSetsSum = working.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        const targetSets = (options.trainingYears ?? 0) >= 6 ? 18 : 14;
        const current = chest.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        if (current >= targetSets || workingSetsSum >= chestMaxSets) continue;
        const usedNames = new Set(chest.map((e: any) => e.name));
        let added = 0;
        for (const e of chest) {
          if (added >= targetSets - current || workingSetsSum >= chestMaxSets) break;
          if (/жим|press|отжим|брус/.test(e.name) && e.sets < 4) {
            const add = Math.min(4 - e.sets, targetSets - current - added, chestMaxSets - workingSetsSum);
            if (add <= 0) break;
            e.sets += add;
            added += add;
            workingSetsSum += add;
            const sample = e.workSets?.[e.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
            if (Array.isArray(e.workSets)) for (let k = 0; k < add; k++) e.workSets.push({ ...sample });
          }
        }
        if (added < targetSets - current && working.length < chestMaxEx && chestMaxSets - workingSetsSum >= 2) {
          const cand =
            EXERCISE_CATALOG.find(
              (x: any) =>
                trueMuscleOf(x) === 'chest' &&
                !usedNames.has(x.name) &&
                !session.exercises.some((e: any) => e.name === x.name) &&
                bbLateCandidateOk(x, options, true),
            ) ||
            EXERCISE_CATALOG.find(
              (x: any) =>
                trueMuscleOf(x) === 'chest' &&
                !usedNames.has(x.name) &&
                !session.exercises.some((e: any) => e.name === x.name) &&
                bbLateCandidateOk(x, options, false),
            );
          if (cand) {
            const wm = options.workMax?.chest || 100;
            const sets = Math.min(4, targetSets - current - added, chestMaxSets - workingSetsSum);
            if (sets >= 2) {
              session.exercises.push({
                muscle: 'chest',
                name: cand.name,
                exerciseName: cand.name,
                role: 'accessory',
                character: 'памп',
                sets,
                repsRange: [10, 15],
                rir: 3,
                restSeconds: 90,
                warmupSets: [],
                workSets: Array.from({ length: sets }, () => ({
                  reps: 12,
                  rir: 3,
                  weight: Math.round(wm * 0.5 * 10) / 10,
                  restSeconds: 90,
                })),
                rationale: 'Опытный уровень: chest co-main invariant (Upper/Push)',
              });
            }
          }
        }
      }
    }
  }
  syncBBPlanSetShape(next);
  // Back allocation — ПОСЛЕ fit-бюджета (audit 2026-08): раньше fit срезал
  // back-блок (17 < 18 сетов, тест bb-back-quality), потому что allocation
  // шёл до бюджета. Теперь back добивается на фактических финальных сетах.
  for (const week of next.weeks) {
    if (isPrepControlled(week) || isGenericTaperWeek(week)) continue;
    if ((week as any).phase === 'deload' || (week as any).deload) continue;
    for (const session of week.sessions) {
      allocateExperiencedBackSession(session, week, options);
      ensureBackBalance(session, week, options);
    }
  }
  // Аудит 2026-11: минимальные недельные объёмы и структура (ягодицы/дельты/
  // икры/руки, bikini traps/chest, hip-thrust-якорь, недельный баланс жимы/тяги).
  // Идёт после всех аддитивных проходов и back-аллокации, но ДО глобального
  // per-exercise капа — добавленные сеты не могут выйти за кап упражнения.
  if (!options.preserveSource && !planHasPrep) ensureBodybuildingMinimums(next, options);
  syncBBPlanSetShape(next);
  // Глобальный кап из единого источника perExerciseCap (legacy 3-arg: 5, enhanced 3+
  // на главных — 8). Раньше хардкод 5 срезал enhanced-минимумы обратно после билдера.
  // BIG на курсе (8-10) приходит из билдера через mrv-капы; финализатор не душит ниже perExerciseCap.
  if (!options.preserveSource) {
    for (const week of next.weeks)
      for (const session of week.sessions) {
        for (const e of session.exercises) {
          if ((e as any).warmupActivator) continue;
          let exCap = 5;
          try {
            exCap = perExerciseCap(options.level, (e as any).muscle, options.trainingYears, options.onCourse);
          } catch {
            exCap = 5;
          }
          if (e.sets > exCap) {
            e.sets = exCap;
            if (Array.isArray(e.workSets) && e.workSets.length > exCap) e.workSets = e.workSets.slice(0, exCap);
          }
        }
      }
  }
  // MEV-repair по ФАКТУ (после фита/fill/нормализации): мышцы с direct < MEV
  // получают подъём сетов до ceil(MEV/частота) в пределах cap 5 и лимита
  // сессии. Финал budget-фита резал всё до 2 сетов в переполненных natural-
  // сессиях (deep-дефициты), а MEV-guard в buildSession не переживал фит.
  if (options.level && !options.preserveSource && (next as any).pattern?.id) {
    // Артефакт 'arms' (синтетическая группа FullBody): разворачиваем по факту
    // упражнения (жим узким хватом → triceps, сгибания → biceps).
    for (const week of next.weeks)
      for (const session of week.sessions) {
        for (const e of session.exercises) {
          if (e.muscle === 'arms') {
            const tm = trueMuscleOf({ name: e.name } as any);
            if (tm === 'biceps' || tm === 'triceps') e.muscle = tm;
          }
        }
      }
    for (const week of next.weeks) {
      // 🏁 Prep guard: MEV-repair/back-баланс не трогает недели contest prep.
      if (isPrepControlled(week)) continue;
      // Волна 5.3: единый структурный детектор разгрузки.
      if (isDeloadLikeWeek(week)) continue;
      const weekVolume = aggregateBBVolume(week.sessions);
      const freq = new Map<string, number>();
      for (const s of week.sessions) {
        const seen = new Set<string>();
        for (const e of s.exercises) if (!(e as any).warmupActivator) seen.add(e.muscle);
        for (const m of seen) freq.set(m, (freq.get(m) || 0) + 1);
      }
      const maxSessionSets = options.maxWorkingSets ?? 24;
      const raisedByMuscle = new Map<string, number>();
      const donors = tradeoffDonorsForWeek(options, week.week);
      for (const s of week.sessions) {
        // Лимит сессии считает рабочие сеты (без warmup).
        const working = s.exercises.filter((x: any) => !(x as any).warmupActivator);
        let sesSets = working.reduce((sum: number, e: any) => sum + (e.sets || 0), 0);
        // Сессионная direct-сумма по мышцам: repair работает per-session
        // (неделя может быть покрыта, а день — нет — распределение перекашено).
        const sessDirect: Record<string, number> = {};
        for (const x of working) sessDirect[x.muscle] = (sessDirect[x.muscle] || 0) + (x.sets || 0);
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          // Донорская политика: не возвращать объём мышце-донору.
          if (donors.has(e.muscle)) continue;
          // Repair поднимает только ИЗОЛЯЦИИ и тяги: push-compound (жимы/
          // приседы) создают косвенный объём на triceps/shoulders, выталкивая
          // их effective за кап. Руки (biceps/triceps/forearms) тоже исключены
          // — их прямой объём регулируется редукцией по indirect.
          // Цикловой путь (expandAllMuscles): поднимаем ВСЕ мышцы до цели.
          if (!(options as any).expandAllMuscles) {
            if (['biceps', 'triceps', 'forearms'].includes(e.muscle)) continue;
            if (/жим|press|присед|squat|выпад|lunge|мост|hip.?thrust|разгибан.*ног|leg.?extension/i.test(e.name || ''))
              continue;
          }
          const lm = lmForFinalize(options, e.muscle);
          if (!lm) continue;
          const weekDirect = weekVolume[e.muscle]?.directSets || 0;
          const f = freq.get(e.muscle) || 1;
          const mrvCap = (next as any).mrvByMuscle?.[e.muscle];
          // Мышца на 80%+ капа: repair не поднимает (косвенный объём от
          // compound уже близок к потолку — подъём выталкивает за кап).
          if (mrvCap && weekDirect >= mrvCap * 0.8) continue;
          // Цель: target-объём плана (MAV/MAV×1.05 и т.д.), не только MEV.
          const targetSets = plan.volumeTargets?.[e.muscle]?.targetSets;
          let goal = targetSets && targetSets > lm.mev ? targetSets : lm.mev;
          // Spec-trim симметрия (только явное расписание, активная неделя без
          // tradeoff, мышца не цель/фокус): билдер капнул supporting
          // rotation-таргетом (== MEV) — repair целится в MEV, а не в
          // план-таргет, иначе сессии < plan-split отрастают до 5 сетов и
          // блоки не различаются. Enhanced-back стандарт ниже не тронут.
          if ((options as any).specExplicitSchedule && options.specializationSchedule) {
            const wNo = (week as any)?.week ?? 0;
            const wres = specResForWeekSchedule(options.specializationSchedule, wNo);
            if (
              wres.active &&
              !tradeoffForWeek(options.specializationSchedule, wNo) &&
              !isSpecializationWeak(e.muscle, wres) &&
              !isSpecializationFocus(e.muscle, wres)
            )
              goal = lm.mev;
          }
          let perSessionGoal = Math.max(2, Math.ceil(goal / f));
          // Спина для опытных: цель сессии — из КАНОНА (недельный рецепт ÷
          // число стимулов), а не зашитые 18/22. Зашитое число делало недельный
          // рецепт 60 недостижимым: ремонт добивал день до 22 и останавливался,
          // хотя канон для про-на-курсе — 30/сессию.
          if (
            e.muscle === 'back' &&
            options.level === 'enhanced' &&
            (options.trainingYears ?? 0) >= 3 &&
            !/FullBody/i.test(s.sessionTag || '')
          ) {
            const canonSess = perSessionMuscleCap({
              muscle: 'back',
              level: options.level,
              trainingYears: options.trainingYears,
              onCourse: options.onCourse,
            });
            perSessionGoal = Math.max(perSessionGoal, canonSess);
          }
          if ((sessDirect[e.muscle] || 0) >= perSessionGoal) continue;
          // Сколько упражнений этой мышцы в сессии — чтобы поднимать ПО ПРИНЦИПУ
          // (по 1 сету на упражнение по кругу), а не сваливать +5 в якорное
          // (3+3+3+3+3+3+8). Итог — ровная форма 5/5/4/4/4/4/4.
          const muscleExs = working.filter((x: any) => x.muscle === e.muscle);
          const share = Math.max(2, Math.ceil(perSessionGoal / Math.max(1, muscleExs.length)));
          // Адекватность (аудит 2026-10): потолок одного упражнения — perExerciseCap
          // (10 big / 8 прочие на курсе 6+). Раньше сессия с 1–2 упражнениями мышцы
          // поднимала каждое до perSessionGoal (24–30 сетов на calves/подтягивания) —
          // неадекватная программа. Если всё на капе — добор идёт УПРАЖНЕНИЕМ
          // (ensureMuscleSessionCapacity ниже), а не раздуванием одного.
          const exCapRepair = perExerciseCap(options.level, e.muscle, options.trainingYears, options.onCourse);
          let guard = Math.max(2, Math.min(share, perSessionGoal, exCapRepair));
          // Кап-запас: подъём не должен выталкивать недельный effective
          // (direct + indirect от compound) выше MRV×1.15.
          if (mrvCap) {
            const indirect = Math.max(0, (weekVolume[e.muscle]?.effectiveSets || 0) - weekDirect);
            // ×1.0: direct не превышает MRV — подъём одной мышцы не должен
            // выталкивать indirect (жимы→shoulders/triceps) за кап связанных.
            // (старый комментарий: ×1.05 против safety-порога ×1.1)
            const maxDirect = Math.floor(mrvCap - indirect);
            const raised = raisedByMuscle.get(e.muscle) || 0;
            const weekRoom = Math.max(0, maxDirect - weekDirect - raised);
            guard = Math.max(2, Math.min(guard, e.sets + weekRoom));
          }
          if (e.sets < guard && sesSets < maxSessionSets) {
            const sample = e.workSets?.[e.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
            while (e.sets < guard && sesSets < maxSessionSets && (sessDirect[e.muscle] || 0) < perSessionGoal) {
              e.workSets.push({ ...sample });
              e.sets += 1;
              sesSets += 1;
              // Счётчик сессии ОБНОВЛЯЕМ — иначе каждое упражнение мышцы
              // поднималось до guard и сумма улетала за рецепт.
              sessDirect[e.muscle] = (sessDirect[e.muscle] || 0) + 1;
              raisedByMuscle.set(e.muscle, (raisedByMuscle.get(e.muscle) || 0) + 1);
            }
          }
        }
        // Страховка лимита: поздние подъёмы не должны превышать maxSessionSets
        // (вторичные accessory сеты срезаются до лимита, минимум 2).
        if (sesSets > maxSessionSets) {
          const reducible = s.exercises.filter(
            (x: any) => !(x as any).warmupActivator && x.role === 'accessory' && x.sets > 2,
          );
          for (const e of reducible) {
            while (sesSets > maxSessionSets && e.sets > 2) {
              e.sets -= 1;
              if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
              sesSets -= 1;
            }
          }
        }
        // Баланс ширины/толщины спины в сессии: вертикальные тяги (ширина) не
        // должны отставать от горизонтальных (толщина) больше чем 0.6×.
        // FullBody-сессия без back получает вертикальную тягу. Если сессия на
        // лимите — освобождаем место за счёт мелких изоляций (calves/forearms/
        // abs/traps), не трогая primary.
        const backExs = s.exercises.filter((x: any) => !(x as any).warmupActivator && x.muscle === 'back');
        const tag = s.sessionTag || '';
        if (/Pull|FullBody|Torso|Upper|Back/i.test(tag)) {
          let w = 0,
            t = 0;
          for (const e of backExs) {
            const c = classifyBackExercise(e.name);
            if (c.subgroup === 'back_width') w += e.sets;
            else if (c.subgroup === 'back_thickness') t += e.sets;
          }
          const wantVertical = backExs.length === 0 || (t > 0 && w < t * 0.6);
          if (wantVertical) {
            const targetW = backExs.length === 0 ? 3 : Math.ceil(t * 0.65);
            const verts = backExs.filter((e) => classifyBackExercise(e.name).subgroup === 'back_width');
            const deficit = Math.min(targetW - w, 3);
            if (deficit > 0 && sesSets + deficit > maxSessionSets) {
              // Освобождаем место: сет с самой большой горизонтальной тяги
              // (пока держим баланс t >= 0.6*w и back-стандарт 18/22),
              // затем с мелких изоляций.
              let sessBack = backExs.reduce((sum: number, e: any) => sum + (e.sets || 0), 0);
              const backFloor =
                options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3 && !/FullBody/i.test(tag)
                  ? (options.trainingYears ?? 0) >= 6
                    ? 22
                    : 18
                  : 0;
              const heavies = backExs
                .filter((e) => classifyBackExercise(e.name).subgroup === 'back_thickness')
                .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0));
              for (const e of heavies) {
                while (sesSets + deficit > maxSessionSets && e.sets > 2) {
                  const after = t - 1;
                  if (w + deficit > 0 && after < (w + deficit) * 0.6) break;
                  if (sessBack - 1 < backFloor) break;
                  e.sets -= 1;
                  if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
                  sesSets -= 1;
                  t -= 1;
                  sessBack -= 1;
                }
              }
              const cuttable = s.exercises.filter(
                (x: any) =>
                  !(x as any).warmupActivator &&
                  x.sets > 2 &&
                  (/calves|forearms|abs|traps/.test(x.muscle) ||
                    (x.role === 'accessory' && /shoulders|biceps|triceps/.test(x.muscle))),
              );
              for (const e of cuttable) {
                while (sesSets + deficit > maxSessionSets && e.sets > 2) {
                  e.sets -= 1;
                  if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
                  sesSets -= 1;
                }
              }
            }
            if (verts.length > 0) {
              // Поднимаем существующую вертикальную тягу (максимум 1 на сессию).
              const e = verts[0];
              while (w < targetW && e.sets < 5 && sesSets < maxSessionSets) {
                e.sets += 1;
                if (Array.isArray(e.workSets)) e.workSets.push({ ...e.workSets[e.workSets.length - 1] });
                sesSets += 1;
                w += 1;
              }
            } else {
              // Вертикальной тяги нет вообще — добавляем (с учётом оборудования
              // и bodyweight-капабилити), но не более одной на сессию.
              const maxEx =
                options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
                  ? 14
                  : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 1
                    ? 12
                    : 10;
              const eqNormPull = normalizeEquipmentIds(options.equipment || []);
              const exclMusclesPull = expandExcludedMuscles(options.excludedMuscles || []);
              const equipmentOk = (c: any) => {
                if (!eqNormPull.length) return true;
                return equipmentAllows(eqNormPull, c.equipment as any);
              };
              const isPullCandAllowed = (x: any): boolean => {
                if (exclMusclesPull.has('back')) return false;
                if (isBBJunk(x) || isInappropriateBB(x)) return false;
                if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name))
                  return false;
                if (options.avoidAxialLoad && isAxialLoadExercise(x)) return false;
                if (isMobilityRestricted(x, options.mobilityRestrictions)) return false;
                if (!isPoolAllowed(options.level, x)) return false;
                return equipmentOk(x);
              };
              const cap = options.bodyweightCapability;
              const canPullUp = !!(
                cap &&
                ((cap.pullUpsStrict ?? 0) >= 5 || (cap.chinUpsStrict ?? 0) >= 5 || (cap.weightedPullUpLoad ?? 0) > 0)
              );
              const pool = EXERCISE_CATALOG.filter((x: any) => /подтяг|pull.?up/i.test(x.name || ''));
              const pool2 = EXERCISE_CATALOG.filter((x: any) => /тяга верхн|lat.?pull/i.test(x.name || ''));
              const pull =
                (canPullUp
                  ? pool.find(
                      (x: any) => isPullCandAllowed(x) && !/с подхватом|широким хватом|узким/i.test(x.name || ''),
                    ) || pool.find((x: any) => isPullCandAllowed(x))
                  : null) || pool2.find((x: any) => isPullCandAllowed(x));
              // Аудит Sep 2026 (качество цикла): и заменённый слот, и добавленный
              // строятся с весом ОТ workMax спины (раньше spread шаблона тащил
              // вес чужого упражнения и чужой executionProfile).
              const pullWeight = Math.max(5, Math.round((options.workMax?.back || 60) * 0.5 * 10) / 10);
              const pullSets = (n: number) =>
                Array.from({ length: n }, () => ({ reps: 10, rir: 3, weight: pullWeight, restSeconds: 60 }));
              if (pull) {
                let placed = false;
                if (working.length >= maxEx) {
                  // Лимит упражнений исчерпан: заменяем мелкую изоляцию
                  // (calves/forearms/abs/traps до 3 сетов) на vertical pull.
                  const repIdx = s.exercises.findIndex(
                    (x: any) =>
                      !(x as any).warmupActivator && /calves|forearms|abs|traps/.test(x.muscle) && (x.sets || 0) <= 3,
                  );
                  if (repIdx >= 0) {
                    const old = s.exercises[repIdx];
                    const oldSets = old.sets || 0;
                    const newSets = Math.max(deficit, oldSets);
                    Object.assign(old, {
                      name: (pull as any).name,
                      exerciseName: (pull as any).name,
                      muscle: 'back',
                      role: 'accessory',
                      character: 'памп',
                      sets: newSets,
                      repsRange: [8, 12],
                      rir: 3,
                      restSeconds: 60,
                      workSets: pullSets(newSets),
                      // Чужие хвосты шаблона/старого слота не переносим.
                      supersetWith: undefined,
                      supersetGroup: undefined,
                      supersetSlot: undefined,
                      techniqueTag: undefined,
                      optional: false,
                      executionProfile: undefined,
                      comment: 'Баланс ширины спины: замена мелкой изоляции на vertical pull',
                    });
                    sesSets += newSets - oldSets;
                    placed = true;
                  }
                }
                if (!placed && working.length < maxEx && sesSets + deficit <= maxSessionSets) {
                  s.exercises.push({
                    muscle: 'back',
                    name: (pull as any).name || 'Подтягивания',
                    exerciseName: (pull as any).name || 'Подтягивания',
                    role: 'accessory',
                    character: 'памп',
                    sets: deficit,
                    repsRange: [8, 12],
                    rir: 3,
                    restSeconds: 60,
                    warmupSets: [],
                    workSets: pullSets(deficit),
                    comment: 'Баланс ширины спины: vertical pull (подтягивания/верхний блок)',
                  } as any);
                  sesSets += deficit;
                  placed = true;
                }
              }
            }
          }
        }
      }
    }

    syncBBPlanSetShape(next);
    // Цикловой adapt: после капа на упражнение добавляем ЁМКОСТЬ упражнением,
    // если мышца не добирает пер-сессионную цель (а не 24–30 сетов на одно).
    if ((options as any).expandAllMuscles) {
      for (const w of next.weeks) {
        if (isPrepControlled(w) || isDeloadLikeWeek(w)) continue;
        ensureMuscleSessionCapacity(w, plan, options);
      }
      syncBBPlanSetShape(next);
    }
  }
  // Taper is a source-independent final phase pass. It is deliberately here
  // rather than in the generic builder so cycle/program outputs get it too.
  if (!options.preserveSource && options.autoTaper !== false) {
    const tapered = applyTaperToFinalWeeks(next, next.weeks.length);
    next.weeks = tapered.weeks;
    syncBBPlanSetShape(next);
  }
  // FullBody/Lower/Upper: после всех проходов добираем отсутствующие группы
  // (fbUsedIds может вытеснить мышцы между сессиями; enhanced-бюджеты
  // вытесняют calves/traps/abs из Lower/Upper). Для natural — 3 сета,
  // для enhanced 3+ — 4 (крупные) / 3 (малые).
  if (!options.preserveSource) {
    const excludedMusclesFinal = new Set(options.excludedMuscles || []);
    const gradedMusclesFinal = new Set(options.gradedMuscles || []);
    const fillSets = (muscle: string) =>
      ['calves', 'abs', 'traps', 'forearms'].includes(muscle)
        ? 3
        : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
          ? 4
          : 3;
    // P0-6 (аудит 2026-09): единый источник сессионных лимитов — centralizedSessionLimits
    // (level/стаж/PPL-оверрайд), а не локальный хардкод 18/14/10 и 60/40/24, который
    // разошёлся бы при изменении капов (tier 6+ = 65/20, PPL = 36/11).
    const execLimits = finalizeSessionLimits(options, next);
    for (const week of next.weeks) {
      // Ф1.1: deload-недели не добираются fill'ом — иначе pump-разгрузка (×0.5
      // сетов) откатывается добором до паритета с рабочей неделей (73=73).
      if (isPrepControlled(week) || isGenericTaperWeek(week) || week.phase === 'deload' || (week as any).deload)
        continue; // prep/taper/deload-недели не добираем
      const donors = tradeoffDonorsForWeek(options, week.week);
      // Natural: малые группы (abs/traps) добираем ТОЛЬКО если их нет во всей
      // неделе — иначе fill дублирует пресс в каждой сессии (> MRV).
      const weekMuscles = new Set(week.sessions.flatMap((s) => s.exercises.map((e: any) => e.muscle)));
      const weekHas = (m: string) => weekMuscles.has(m);
      // Сколько сессий недели уже содержат мышцу (для natural-лимитов дублей).
      const weekCount = (m: string) => week.sessions.filter((s) => s.exercises.some((e: any) => e.muscle === m)).length;
      for (const session of week.sessions) {
        const tag = session.sessionTag || '';
        if (
          !/Legs|Lower|LowerPower|LowerHyp/.test(tag) &&
          !/FullBody/.test(tag) &&
          !/Upper|Push|Pull/.test(tag) &&
          !/Torso|Limbs/.test(tag)
        )
          continue;
        const present = new Set(session.exercises.map((e: any) => e.muscle));
        const template = session.exercises[0];
        if (!template) continue;
        // Не превышаем level-aware лимит упражнений в сессии (единый источник — см. execLimits).
        const maxEx = execLimits.maxExercises;
        const workingCount = () => session.exercises.filter((e: any) => !(e as any).warmupActivator).length;
        if (workingCount() >= maxEx) continue;
        // Сетовой лимит сессии — единый источник (см. execLimits).
        const maxSessionSets = execLimits.maxWorkingSets;
        const sessionSets = () => session.exercises.reduce((sum: number, e: any) => sum + (e.sets || 0), 0);
        const isPPLPattern2 = String((next && next.pattern && next.pattern.id) || (options && options.patternId) || '')
          .toLowerCase()
          .includes('ppl');
        const needMuscles = /FullBody/.test(tag)
          ? [
              'chest',
              'back',
              'quads',
              'hamstrings',
              'glutes',
              'shoulders',
              'biceps',
              'triceps',
              'calves',
              'forearms',
              'abs',
              'traps',
            ]
          : isPPLPattern2
            ? /Pull|Back/.test(tag)
              ? ['traps', 'abs']
              : /Push|Chest/.test(tag)
                ? ['abs']
                : /Legs|Lower/.test(tag)
                  ? ['glutes', 'quads', 'hamstrings', 'calves', 'abs']
                  : ['traps', 'abs']
            : /Upper|Push|Pull/.test(tag)
              ? ['traps', 'abs']
              : ['glutes', 'quads', 'hamstrings', 'calves', 'abs'];
        for (const muscle of needMuscles) {
          // BUG-FIX: fill не должен добирать мышцы, исключённые травмами (exclude=true)
          // или находящиеся в щадящем режиме (graded — объём снижен намеренно).
          if (excludedMusclesFinal.has(muscle) || gradedMusclesFinal.has(muscle) || donors.has(muscle)) continue;
          if (present.has(muscle)) continue;
          // Дубли малых групп по сессиям: abs до 2 источников (natural) / 3
          // (enhanced 1-3, MEV выше); traps/calves до 2 (обе Pull/Lower сессии).
          const isFullEnhanced = options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3;
          if (!isFullEnhanced) {
            const absCap = options.level === 'enhanced' ? 3 : 2;
            if (['abs'].includes(muscle) && weekCount(muscle) >= absCap) continue;
            if (['traps', 'calves'].includes(muscle) && weekCount(muscle) >= 2) continue;
          }
          if (workingCount() >= maxEx) break;
          // Строгий сетовой лимит сессии: если добавление не влезает — не добавляем
          // (иначе 24/60 нарушается; MEV покрывается guardMap в budget-фите).
          const addSets = fillSets(muscle);
          // Пресс/предплечья — «при наличии сил» (optional, вне капа сессии).
          const isOptionalSmall = muscle === 'abs' || muscle === 'forearms';
          if (!isOptionalSmall && sessionSets() + addSets > maxSessionSets) continue;
          const fillEqNorm = normalizeEquipmentIds(options.equipment || []);
          const fillOpt: BBFinalizeOptions = { ...options, equipment: fillEqNorm };
          const fillPred = (strict: boolean) => (x: any) =>
            trueMuscleOf(x) === muscle && bbLateCandidateOk(x, fillOpt, strict);
          const candidate = EXERCISE_CATALOG.find(fillPred(true)) || EXERCISE_CATALOG.find(fillPred(false));
          if (!candidate) continue;
          // Аудит Sep 2026 (качество цикла): раньше — `structuredClone(session.exercises[0])`,
          // и добор наследовал ВЕС/повторы/профиль лид-упражнения (fill предплечий
          // получал вес и инструкции приседа — 153% ПМ, «приседательный паттерн»).
          // Теперь слот строится заново: вес от workMax СВОЕЙ мышцы, профиль
          // достраивает enrich-проход по собственному имени.
          const isCompoundCand = String((candidate as any).type || '') === 'compound';
          const addWeight = Math.max(
            5,
            Math.round((options.workMax?.[muscle] || 40) * (isCompoundCand ? 0.5 : 0.3) * 10) / 10,
          );
          const addReps = isCompoundCand ? 10 : 15;
          session.exercises.push({
            muscle,
            name: candidate.name,
            exerciseName: candidate.name,
            role: 'accessory',
            character: 'памп',
            // Покрытие «выпавшей» мышцы намеренное (MEV-гарантия), а не утечка
            // чужой мышцы в день — иначе валидатор сыпал session_muscle_leak.
            coverageFill: true,
            sets: addSets,
            repsRange: isCompoundCand ? [8, 12] : [12, 20],
            rir: 3,
            restSeconds: 60,
            warmupSets: [],
            workSets: Array.from({ length: addSets }, () => ({
              reps: addReps,
              rir: 3,
              weight: addWeight,
              restSeconds: 60,
            })),
            ...(isOptionalSmall
              ? { optional: true, comment: 'Опционально — при наличии сил и времени.' }
              : { rationale: `Добор малой/выпавшей группы ${muscle}: ${addSets}×${addReps} RIR 3 (MEV-гарантия)` }),
          } as any);
          present.add(muscle);
        }
      }
    }
  }
  // Повторный MRV-кап ПОСЛЕ fill/ensureSmall/alloc: builder-кап был до
  // finalize, а поздние проходы могли добавить сверх (overflow-контроль).
  if ((next as any).mrvByMuscle) {
    for (const week of next.weeks)
      normalizeWeekMrv(week.sessions, (next as any).mrvByMuscle, !!(week as any).deload, {
        level: options.level,
        trainingYears: options.trainingYears,
        onCourse: options.onCourse,
      });
    syncBBPlanSetShape(next);
  }
  // Повторный tidy ПОСЛЕ allocation/дозаполнения: добавленные упражнения
  // должны встать в правильные группы (иначе quads → hamstrings → quads).
  // Только сортировка — НЕ capExercisesPerMuscle (это срезало бы добавленный
  // allocation back-объём до 4 упражнений).
  if (!options.preserveSource) {
    for (const week of next.weeks)
      for (const session of week.sessions) {
        session.exercises = arrangeSupersetBlocks(
          orderSessionExercises(session.exercises, {
            sessionTag: session.sessionTag,
            methodology: options.methodology,
            goal: options.goal,
            priorityMuscles: options.priorityMuscles,
          }),
        );
      }
    syncBBPlanSetShape(next);
  }
  // Последний adaptive-проход: после дозаполнения и всех поздних проходов
  // ремонтируем weekly back frequency (повтор одного vertical профиля).
  for (const week of next.weeks) repairBackFrequency(week, options);
  for (const week of next.weeks) capAdaptiveSpecializationFrequency(week, options);
  syncBBPlanSetShape(next);
  if (options.level) {
    const peakWeek = next.weeks.reduce(
      (best, week) => {
        const total = week.sessions.reduce(
          (sum, session) => sum + session.exercises.reduce((s, exercise) => s + exercise.sets, 0),
          0,
        );
        return total > best.total ? { total, week } : best;
      },
      { total: -1, week: next.weeks[0] },
    );
    const peakSessions = peakWeek.week?.sessions || [];
    const peakVolume = aggregateBBVolume(peakSessions);
    const frequency: Record<string, number> = {};
    for (const week of next.weeks)
      for (const session of week.sessions) {
        const seen = new Set(session.exercises.map((exercise) => exercise.muscle));
        for (const muscle of seen) frequency[muscle] = (frequency[muscle] || 0) + 1 / Math.max(1, next.weeks.length);
      }
    const targets: NonNullable<BBPlan['volumeTargets']> = {};
    // Композитные ключи (shoulders/arms/legs) — фантомные цели: peak-факт их
    // учитывает (косвенный shoulders, агрегат arms/legs), но объём мышцы
    // измеряется по каноническим ключам (delt_*/biceps/triceps/quads/...).
    // Цель по агрегату недостижима и давала ложный дефицит 100% + давила
    // упражнения к капу. Пер-мышечные цели строятся отдельно.
    const COMPOSITE_TARGETS = new Set(['shoulders', 'arms', 'legs', 'core', 'delts']);
    for (const [muscle, volume] of Object.entries(peakVolume)) {
      if (COMPOSITE_TARGETS.has(String(muscle).toLowerCase())) continue;
      const landmarks = lmForFinalize(options, muscle);
      if (!landmarks) continue;
      targets[muscle] = buildBBVolumeTarget({
        muscle,
        frequency: Math.max(1, Math.round(frequency[muscle] || 1)),
        landmarks,
        rotationSets: Math.round(volume.directSets),
        volumeGoal: options.volumeGoal || 'mav',
      });
    }
    // Аудит Sep 2026 (P0-3): пик-факт НЕ перезаписывает предписанные таргеты билдера —
    // раньше одноразовый quads-фидер в пик-неделе зеркалился как «таргет quads:8»
    // для сплита, который quad-работу вообще не планировал. Прескриптивные таргеты
    // билдера приоритетны; пик-факт дозаполняет только отсутствующие мышцы.
    next.volumeTargets = { ...targets, ...(next.volumeTargets || {}) };
  }
  enrichExerciseRationale(next);
  // FIX-B3: autoAssignIntensityTechniques — автоматическое назначение
  // техник интенсивности (dropset/rest_pause/myo_rep) для ≥intermediate.
  // Проф-тренер назначает: cable fly → dropset, leg extension → myo_rep,
  // curl → rest_pause. Без этого 0% планов имеют intensity techniques.
  if (!options.preserveSource && options.autoIntensityTechniques !== false) {
    autoAssignIntensityTechniques(
      next,
      options.level || 'intermediate',
      options.priorityMuscles,
      options.specializationSchedule,
      !(options as any).soloInsulin,
    );
  }
  const rotation = analyzeBBRotation(next);
  next.rotationReport = rotation;
  // Предел 20 прежний, но без молчаливого обреза: сначала смена базы внутри фазы,
  // затем «нет ротации весь план», затем локальные повторы; скрытое суммируется.
  const rotationWarnings = rotationRationaleLines(
    rotation.issues.filter((issue) => issue.code !== 'primary_changed' || options.reorder === false),
    ROTATION_LINE_PREFIX,
  );
  if (rotationWarnings.length) next.rationale = [...next.rationale, ...rotationWarnings];
  // PPL: полные правила по ТЗ (трапы/задняя дельта/бицепс/трицепс/икры/грудь/спина/ноги).
  if (!options.preserveSource && isPPLPattern(options, next)) {
    applyPPLRules(next, options);
    enforceSessionExerciseLimit(next, options);
  }
  // Финальная страховка лимита сессии (после всех проходов): ни одна сессия
  // не превышает maxWorkingSets (вторичные accessory сеты срезаются, мин. 2).
  // PPL-лифт 42/46 убран: централизованный лимит уже PPL-aware (30/11 натурал,
  // 40 enhanced / 34 для 1–2 лет; 60/18 — вне доказанного диапазона, ACSM 2026,
  // PMID 41843416) — явный options.maxWorkingSets приоритетнее, иначе центр.
  // Optional-добивки («при наличии сил») в кап не входят.
  const finMaxSets =
    options.maxWorkingSets ??
    (() => {
      try {
        return finalizeSessionLimits(options, next).maxWorkingSets;
      } catch {
        return 24;
      }
    })();
  for (const week of next.weeks) {
    for (const session of week.sessions) {
      const workingEx = session.exercises.filter((e: any) => !(e as any).warmupActivator && !(e as any).optional);
      let total = workingEx.reduce((a: number, e: any) => a + (e.sets || 0), 0);
      if (total <= finMaxSets) continue;
      // PPL-минимумы сессии (bb-ppl-invariant) — трим их не трогает, режем
      // только сверх минимумов (вторые жимы/тяги, лишние дельты/предплечья).
      const tag = session.sessionTag || '';
      const sessTotals: Record<string, number> = {};
      for (const x of workingEx) sessTotals[x.muscle] = (sessTotals[x.muscle] || 0) + (x.sets || 0);
      const sessMin: Record<string, number> = /Pull|Back/i.test(tag)
        ? { traps: 5, biceps: 8, delt_rear: 5, shoulders: 5 }
        : /Push|Chest/i.test(tag)
          ? { triceps: 10 }
          : /Legs|Lower/i.test(tag)
            ? { calves: 9 }
            : {};
      const isProtected = (x: any): boolean => {
        const m = x.muscle as string;
        if (
          /Legs|Lower/i.test(tag) &&
          m === 'calves' &&
          /стоя|standing|сидя|seated|жим.*ног|leg.?press|ослик/i.test(x.name || '')
        ) {
          return (x.sets || 0) <= (/стоя|standing|жим.*ног|leg.?press|ослик/i.test(x.name || '') ? 5 : 4);
        }
        if (m === 'traps' && /шраг|shrug/i.test(x.name || '')) return (x.sets || 0) <= 5;
        const floor = sessMin[m];
        if (floor == null) return false;
        return (sessTotals[m] || 0) <= floor;
      };
      for (const e of workingEx.filter((x: any) => x.role === 'accessory' && x.sets > 2 && !isProtected(x))) {
        while (total > finMaxSets && e.sets > 2 && !isProtected(e)) {
          e.sets -= 1;
          if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
          total -= 1;
          sessTotals[e.muscle] = (sessTotals[e.muscle] || 0) - 1;
        }
        if (total <= finMaxSets) break;
      }
    }
  }

  // Проф-методики (по выбору пользователя): суперсеты-антагонисты и схемы
  // объёма памп-дней (GVT 10×10 / FST-7 / 8×8). Применяются ПОСЛЕ всех
  // проходов — cap 5 и лимиты сессий сохраняются.
  // Специализация (RIR/икры/частота) ДО cap-adjust: спец-частота добавляет
  // изоляции, cap-adjust затем режет по фактическому effective (иначе
  // спец-частота возвращала бы удалённое капом).
  // BUG-FIX (audit 2026-08): проф-методики (суперсеты/GVT/гигант-сеты/
  // pre-exhaust) — для intermediate и выше. Новичку они не нужны и дают
  // MRV-overflow (метаболические схемы поверх базового объёма).
  const proMethodsAllowed = options.level !== 'beginner';
  if (!options.preserveSource && (next as any).pattern?.id) {
    applySpecializationPass(next, options);
  }

  if (!options.preserveSource && (next as any).pattern?.id && proMethodsAllowed) {
    if (options.supersetMode === 'antagonist') markAntagonistSupersets(next);
    else if (options.supersetMode === 'same_muscle') markSameMuscleSupersets(next);
    else if (options.supersetMode === 'giant') {
      if (options.level === 'advanced' || options.level === 'enhanced') markGiantSets(next);
      else if (Array.isArray(next.rationale))
        next.rationale.push(
          '⛔ Гигант-сеты (3 упр. без отдыха): доступны с уровня advanced — отключены для intermediate.',
        );
    }
    if (options.methodology === 'pre_exhaust') markPreExhaustPairs(next);
    else if (options.methodology === 'post_exhaust') markPostExhaustPairs(next);
    dedupeExactExercises(next);
    if (options.volumeScheme && options.volumeScheme !== 'standard')
      applyVolumeScheme(next, options.volumeScheme, { fst7Seven: (options as any).fst7Seven });
    if (!options.preserveSource) {
      for (const week of next.weeks)
        for (const session of week.sessions) {
          session.exercises = arrangeSupersetBlocks(session.exercises);
        }
    }
  }
  // Метаданные каталога (type/movementPattern) должны быть проставлены ДО
  // effective-volume cap-adjust: иначе indirect-вклад компаундов считается по
  // старым/пустым типам, кап пропускает перебор, а финальный sync «включает»
  // его уже после резки (напр. glutes 14 > 12×1.15 у новичка).
  if (!options.preserveSource) syncExerciseMetadataFromCatalog(next);
  if (!options.preserveSource && (next as any).pattern?.id) {
    // Post-hoc cap-adjust для ВСЕХ мышц: фактический effective = direct +
    // indirect от compound может превысить адаптированный MRV (GVT-изоляции
    // + жимы/тяги/приседы). Раньше — только triceps/shoulders/biceps.
    // ПОРЯДОК: сначала большие/compound-мышцы (quads/chest/back), руки —
    // последними. Резка больших снижает ИХ direct и ЧУЖОЙ indirect (тяги→
    // бицепс, жимы→трицепс), освобождая место под PPL-флоры рук; иначе руки
    // режутся первыми по завышенному indirect, а флор потом не влезает.
    const CAP_MUSCLES = [
      'quads',
      'hamstrings',
      'glutes',
      'chest',
      'back',
      'shoulders',
      'calves',
      'forearms',
      'traps',
      'abs',
      'delt_front',
      'delt_mid',
      'delt_rear',
      'triceps',
      'biceps',
    ] as const;
    const isIsolationName = (n: string) =>
      /разгибан|сгибан|curl|raise|fly|мах|развод|шраг|pushdown|скручив|отведен|сведен|face.?pull|тяга.*лиц|подъём.*бицепс|подъем.*бицепс|подъём гантел|подъем гантел|наклонн.*скам|incline.*curl|молот|hammer|француз|french|из.?за.*голов|overhead/i.test(
        n,
      );
    // Аудит Sep 2026: определение изоляции — по каталогу (exerciseType/type), имя-regex
    // только fallback для неизвестных имён. Раньше «Раскладушка»/«Гидрант» (не матчат
    // regex) считались не-изоляцией и переживали резку, а machine abduction снимался.
    const catByName = new Map<string, any>((EXERCISE_CATALOG as any[]).map((c: any) => [c.name, c]));
    const isIsolationEx = (e: any) => {
      const t = String(e.exerciseType || '').toLowerCase();
      if (t === 'isolation') return true;
      if (t === 'compound') return false;
      const cat = catByName.get(e.exerciseName || e.name || '');
      if (cat) return String(cat.type) === 'isolation';
      return isIsolationName(e.name || '');
    };
    const fatigueOf = (e: any) => Number(catByName.get(e.exerciseName || e.name || '')?.fatigueCost ?? 99);
    for (const week of next.weeks) {
      const w: any = week;
      if (w.phase === 'deload') continue;
      const caps = (next as any).mrvByMuscle || {};
      const volume = aggregateBBVolume(week.sessions);
      for (const muscle of CAP_MUSCLES) {
        const cap = caps[muscle];
        if (!cap) continue;
        const eff = volume[muscle]?.effectiveSets || 0;
        // Волна-2.6 (единый допуск): порог резки = канонический BB_MRV_TOLERANCE
        // (раньше 1.05 — резал строже валидатора 1.15: план «зелёный», но урезанный).
        if (eff <= cap * BB_MRV_TOLERANCE) continue;
        let indirectTotal = 0;
        for (const s of week.sessions)
          for (const e of s.exercises) {
            if ((e as any).warmupActivator) continue;
            indirectTotal += indirectToMuscle(e, muscle);
          }
        const directTotal = volume[muscle]?.directSets || 0;
        // PPL-флор: нижняя граница резки (не только гейт входа). Новичкам флор
        // MEV-масштаба; остальным — низ пользовательских требований
        // (bb-ppl-invariant: biceps 8/Pull, triceps 8/Push, shrug 5, calves 9).
        let pplFloor: number | null = null;
        if (isPPLPattern(options, next)) {
          const minWeekly2 = pplWeeklyFloorFor(
            muscle,
            {
              pullCnt: (week as any).sessions.filter((s: any) => /Pull|Back/i.test(s.sessionTag || '')).length || 1,
              pushCnt: (week as any).sessions.filter((s: any) => /Push|Chest/i.test(s.sessionTag || '')).length || 1,
              legsCnt: (week as any).sessions.filter((s: any) => /Legs|Lower/i.test(s.sessionTag || '')).length || 1,
            },
            options.level,
          );
          // Флор ограничен сверху не только капом, но и местом, которое остаётся
          // после indirect: иначе direct 8 при floor 9 и indirect 6 даёт effective
          // 14 > 12×1.15, а ранний continue вообще пропускает резку (PPL glutes).
          const maxDirectWithinTolerance = Math.max(0, Math.floor(cap * BB_MRV_TOLERANCE - indirectTotal));
          if (minWeekly2 != null && directTotal <= Math.min(minWeekly2, maxDirectWithinTolerance)) continue;
          if (minWeekly2 != null) pplFloor = Math.min(minWeekly2, cap, maxDirectWithinTolerance);
        }
        let targetDirect = Math.max(0, Math.floor(cap - indirectTotal));
        // Ниже флора не режем — но только если сам флор влезает в cap×1.15
        // с учётом indirect (иначе флор противоречит MRV и уступает: новичок).
        if (pplFloor != null && pplFloor + indirectTotal <= cap * BB_MRV_TOLERANCE) {
          targetDirect = Math.max(targetDirect, pplFloor);
        }
        let need = Math.max(0, directTotal - targetDirect);
        if (need <= 0) continue;
        // Изоляции в первую очередь (памп-сеты ценности ниже), по всем сессиям.
        const candidates = week.sessions.flatMap((s) =>
          s.exercises.filter((e: any) => !(e as any).warmupActivator && e.muscle === muscle && e.sets > 2),
        );
        // Порядок резки изоляций: по sets-asc (legacy) для всех мышц; для glutes —
        // fatigue-first (rehab-дрели первыми) + отведение последним
        // (NSCA Hodge: abduction — отдельный глут-паттерн, не «добивка»).
        // Скоуп строго glutes: изменение порядка резки для других мышц
        // сдвигало калиброванные объёмы (tradeoff/zero-state).
        const abdLast = (e: any) => (/отведен.*бедр|abduction/i.test(e.name || '') ? 1 : 0);
        const isolations = candidates.filter(isIsolationEx).sort((a: any, b: any) => {
          if (muscle === 'glutes')
            return (a.sets || 0) - (b.sets || 0) || fatigueOf(a) - fatigueOf(b) || abdLast(a) - abdLast(b);
          return (a.sets || 0) - (b.sets || 0);
        });
        const others = candidates
          .filter((e) => !isIsolationEx(e))
          .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
        // PPL-минимумы по-сессионно (bb-ppl-invariant: Pull biceps 8, Push
        // triceps 8): режем сначала сессии ВЫШЕ минимума, сессии на минимуме
        // щадим — иначе глобальный smallest-first складывает всю резку в одну
        // сессию (6+10), а топ-апы потом не чинят (доноров нет: все accessories
        // сидят ровно на своих минимумах). Недобранный остаток — старым путём
        // (floor 2), чтобы не ломать overflow-инварианты. Остальные мышцы и
        // не-PPL — строго старый путь.
        const useSessAware =
          isPPLPattern(options, next) && options.level !== 'beginner' && (muscle === 'biceps' || muscle === 'triceps');
        if (useSessAware) {
          const sessMinForCap = (s: any): number => {
            const tag = s.sessionTag || '';
            if (muscle === 'biceps' && /Pull|Back/i.test(tag)) return 8;
            if (muscle === 'triceps' && /Push|Chest/i.test(tag)) return 8;
            return 0;
          };
          const sessOf = new Map<any, any>();
          const sessTot = new Map<any, number>();
          for (const s of week.sessions) {
            let t = 0;
            for (const x of s.exercises) {
              if ((x as any).warmupActivator || x.muscle !== muscle) continue;
              sessOf.set(x, s);
              t += x.sets || 0;
            }
            sessTot.set(s, t);
          }
          const cutOne = (e: any): void => {
            e.sets -= 1;
            if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
            need -= 1;
            const s = sessOf.get(e);
            if (s) sessTot.set(s, (sessTot.get(s) || 0) - 1);
          };
          const ordered = [...isolations, ...others].sort((a: any, b: any) => {
            const sa = (sessTot.get(sessOf.get(a)) || 0) - sessMinForCap(sessOf.get(a));
            const sb = (sessTot.get(sessOf.get(b)) || 0) - sessMinForCap(sessOf.get(b));
            if (sb !== sa) return sb - sa;
            return (a.sets || 0) - (b.sets || 0);
          });
          // Проход 1: только сессии с излишком над минимумом.
          for (const e of ordered) {
            if (need <= 0) break;
            const s = sessOf.get(e);
            while (need > 0 && (e.sets || 0) > 2 && (sessTot.get(s) || 0) > sessMinForCap(s)) cutOne(e);
          }
        }
        // Объёмные схемы — режем последними: GVT-пятёрки/FST-7/8×8 это
        // пользовательская форма (pro-methods-levels требует выживший максимум:
        // 5×10@75с). need обычно закрывается обычными изоляциями; сортировка
        // стабильная — внутри групп порядок sets-asc сохранён, без схем — путь
        // байт-в-байт как раньше.
        const isSchemeMarked = (e: any) => /GVT|FST-7|8×8/.test(String((e as any).comment || ''));
        const cutOrder = [...isolations, ...others].sort(
          (a: any, b: any) => (isSchemeMarked(a) ? 1 : 0) - (isSchemeMarked(b) ? 1 : 0),
        );
        for (const e of cutOrder) {
          if (need <= 0) break;
          // FST-7 7-in-1 — назначенный про-протокол (гейт в билдере, MRV-гейт в
          // applyVolumeScheme): не режем недельным бюджетом, иначе финишер
          // терял 7 сетов и схема становилась NO-OP. Бюджет закрывается обычными
          // изоляциями; при исчерпании — снимаем остаток с не-схемных.
          if (Number((e as any).schemeAssignedSets) > 0 || /FST-7/.test(String((e as any).comment || ''))) continue;
          while (need > 0 && e.sets > 2) {
            // GVT/Gironda/8×8 держат форму ≥4 сетов (bb-pro-methods).
            if (isSchemeMarked(e) && e.sets <= 4) break;
            e.sets -= 1;
            if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
            need -= 1;
          }
        }
        // Если срез до 2 не хватил: удаляем лишние изоляции мышцы
        // (дубли паттернов по сессиям), оставляя минимум 1 упражнение
        // мышцы на неделю (indirect от compound уже покрывает стимул).
        if (need > 0) {
          let weekCount = week.sessions
            .flatMap((s) => s.exercises)
            .filter((x: any) => x.muscle === muscle && !(x as any).warmupActivator).length;
          // Частотная защита FullBody (validator low_training_frequency + GVT):
          // рукам нужно 2×/нед (Schoenfeld) — не удаляем ПОСЛЕДНЕЕ упражнение
          // biceps/triceps в сессии, если мышца останется <2 сессий в неделю.
          // Иначе fullbody-руки схлопываются до 1× (гарантия добавила, removal
          // удалил), а GVT не на чем держаться в единственной untapered-неделе
          // (w1): w2/w3 сбривает taper ×0.75/×0.5. Скоуп строго FullBody —
          // PPL/bro не трогаем (там removal работает корректно, а unmet-need
          // каскад в compound-синглы для beginner-PPL доказан).
          const isFBWeek =
            (muscle === 'biceps' || muscle === 'triceps') &&
            (week.sessions as any[]).some((s: any) => /FullBody/i.test(s.sessionTag || ''));
          const sessWithMuscle = new Set<any>();
          if (isFBWeek) {
            for (const ss of week.sessions) {
              if ((ss.exercises as any[]).some((x: any) => !(x as any).warmupActivator && x.muscle === muscle))
                sessWithMuscle.add(ss);
            }
          }
          // PPL-хамсы: контракт квадр-дня — «RDL + сгибания/гипер» (bb-ppl-invariant).
          // При переборе MRV режем сначала ХАМ-день (там остаются база-колодец + RDL),
          // а сгибания/гипер квадр-дня защищаем, пока в другом Legs-дне есть хамсы:
          // удаление изоляции с квадр-дня оставляло день без второго паттерна.
          const isLegsTag = (s: any) => /Legs|Lower/i.test(s.sessionTag || '');
          const legsSessions = (week.sessions as any[]).filter(isLegsTag);
          const protectQuadCurl = muscle === 'hamstrings' && isPPLPattern(options, next) && legsSessions.length >= 2;
          const legsIdx = (s: any) => legsSessions.indexOf(s);
          const sessOrder = protectQuadCurl
            ? [...week.sessions].sort((a: any, b: any) => (legsIdx(a) <= 0 ? 1 : 0) - (legsIdx(b) <= 0 ? 1 : 0))
            : (week.sessions as any[]);
          for (const s2 of sessOrder) {
            for (const e of [...s2.exercises]) {
              if (need <= 0) break;
              if ((e as any).warmupActivator) continue;
              if (e.muscle !== muscle) continue;
              // Удаляем только изоляции (дубли паттернов: сгибания сидя +
              // сгибания в тренажёре и т.п.); compound-движения не трогаем.
              if (!isIsolationName(e.name || '')) continue;
              if (
                protectQuadCurl &&
                legsIdx(s2) <= 0 &&
                /сгибан.*ног|leg.?curl|гипер|hyper|сведен|отведен/i.test(e.name || '') &&
                legsSessions.some(
                  (ss: any) =>
                    ss !== s2 &&
                    (ss.exercises as any[]).some((x: any) => !(x as any).warmupActivator && x.muscle === muscle),
                )
              ) {
                continue;
              }
              // FST-7 7-in-1 не удаляем целиком (иначе схема бессмысленна);
              // остаток need — через compounds ниже (как раньше).
              if (Number((e as any).schemeAssignedSets) > 0 || /FST-7/.test(String((e as any).comment || ''))) continue;
              // MGF-слот (+1 частота) не удаляем целиком — иначе теряется
              // физическая частота (сеты и так на полу 2, резка их не трогает).
              if (/MGF\/IGF1 слот/.test(String((e as any).comment || ''))) continue;
              // Минимум 1 изоляция на неделю — НО если косвенный объём уже
              // покрывает почти весь кап (indirect >= 0.9×cap), последнюю
              // изоляцию можно убрать (direct 0 — стимул даёт indirect).
              const sessArmCount = (s2.exercises as any[]).filter(
                (x: any) => !(x as any).warmupActivator && x.muscle === muscle,
              ).length;
              if (useSessAware && sessArmCount <= 2) continue;
              let curDirect = 0;
              for (const ss of week.sessions)
                for (const xx of ss.exercises)
                  if (!(xx as any).warmupActivator && xx.muscle === muscle) curDirect += xx.sets || 0;
              if (
                !isPPLPattern(options, next) &&
                (muscle === 'biceps' || muscle === 'triceps') &&
                curDirect - (e.sets || 0) < 4
              )
                continue;
              if (weekCount <= 1 && indirectTotal < cap * 0.9) break;
              if (
                isFBWeek &&
                sessWithMuscle.size <= 2 &&
                ![...s2.exercises].some((x: any) => x !== e && !(x as any).warmupActivator && x.muscle === muscle)
              )
                continue;
              need -= e.sets || 0;
              weekCount -= 1;
              s2.exercises = s2.exercises.filter((x: any) => x !== e);
              if (![...s2.exercises].some((x: any) => !(x as any).warmupActivator && x.muscle === muscle))
                sessWithMuscle.delete(s2);
            }
            if (need <= 0) break;
          }
        }
        // Экстремальные капы (лаб-коррекция/дефицит/плохое восстановление):
        // indirect от compound физически не влезает — итеративно режем
        // compound-сеты (жимы/тяги, дающие indirect на эту мышцу) до пола
        // 2 сетов, пересчитывая effective после каждого прохода; если все
        // вкладчики уже на полу — снимаем целое упражнение мышцы (см. ниже).
        for (let iter = 0; iter < 20; iter++) {
          let indirect2 = 0;
          let direct2 = 0;
          for (const s of week.sessions)
            for (const e of s.exercises) {
              if ((e as any).warmupActivator) continue;
              if (e.muscle === muscle) direct2 += e.sets || 0;
              indirect2 += indirectToMuscle(e, muscle);
            }
          const eff2 = direct2 + indirect2;
          // Резерв под восстановление PPL-минимумов топ-апом: если direct ниже
          // флора и флор влезает в кап — режем compounds, пока не влезет флор
          // целиком (иначе топ-ап упрётся в MRV и минимум не восстановится).
          // Без флора/дона — старый порог cap×1.15.
          let effTarget = cap * BB_MRV_TOLERANCE;
          if (
            pplFloor != null &&
            direct2 < Math.min(pplFloor, cap) &&
            pplFloor + indirect2 <= cap * BB_MRV_TOLERANCE + 2
          ) {
            effTarget = cap * BB_MRV_TOLERANCE - (Math.min(pplFloor, cap) - direct2);
          }
          if (eff2 <= effTarget) break;
          const target2 = Math.max(0, Math.floor(cap - indirect2));
          const need2 = Math.max(0, direct2 - target2);
          if (need2 <= 0) break;
          // Пол упражнения — 2 рабочих сета (инвариант аудит-матрицы `single work
          // set`): «жим на 1 сет» не стимул и не валидный день. Поэтому compound
          // режется только пока у него есть запас над полом.
          const comps = week.sessions
            .flatMap((s) => s.exercises)
            .filter(
              (e: any) =>
                !(e as any).warmupActivator &&
                (e.sets || 0) > 2 &&
                !isIsolationName(e.name || '') &&
                indirectMuscleContributions(e).some((c: any) => c.muscle === muscle),
            );
          if (comps.length) {
            const e2 = comps[0];
            e2.sets -= 1;
            if (Array.isArray(e2.workSets) && e2.workSets.length > e2.sets) e2.workSets = e2.workSets.slice(0, e2.sets);
            continue;
          }
          // Все вкладчики уже на полу → освобождаем объём ЦЕЛЫМИ слотами, а не
          // калечим чужой примари-жим до 1 сета.
          const hostOf = (target: any) => week.sessions.find((s: any) => (s.exercises as any[]).includes(target));
          const droppable = (target: any) =>
            !(target as any).warmupActivator &&
            !(target as any).optional &&
            !/FST-7|MGF\/IGF1 слот|GVT|Gironda|8×8/.test(String((target as any).comment || ''));
          // (a) Дубль упражнения САМОЙ перегруженной мышцы (дубль паттерна в другой
          // сессии). Замер fullbody_4/beginner/mass: «Жим в Смите на наклонной»
          // (примари груди) резался 2→1 из-за косвенного вклада в трицепс
          // (eff 11.6 против допуска 11.5) → план уходил в `single_work_set`.
          // Оставляем минимум два упражнения мышцы на неделе.
          const own = week.sessions.flatMap((s: any) =>
            (s.exercises as any[]).filter(
              (x: any) => droppable(x) && x.muscle === muscle && (x as any).role !== 'primary',
            ),
          );
          own.sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
          if (own.length > 2) {
            const victim: any = own[0];
            const host = hostOf(victim);
            if (!host) break;
            host.exercises = (host.exercises as any[]).filter((x: any) => x !== victim);
            continue;
          }
          // (b) Дубль compound-слота ДРУГОЙ мышцы в той же сессии (второй жим той
          // же мышцы и того же паттерна). Именно такую пару раньше «схлопывал»
          // `repairSingleSetExercises` после резки 2→1 (док-кейс fullbody_2
          // beginner: два жима на грудь по 1 сету). Платить 1-сетовым
          // промежуточным шагом нельзя, поэтому снимаем слот сразу.
          // Замер fullbody_2/beginner/mass: три грудь-жима в дне держали трицепс
          // на 7.6 при допуске 6.9 (indirect 3.6 против 2.7).
          // Условия: не лид сессии, не изоляция, даёт indirect перегруженной
          // мышце, у своей мышцы останется ≥2 упражнения в неделе.
          const dupSlot = week.sessions
            .flatMap((s: any) => {
              const work = (s.exercises as any[]).filter((x: any) => droppable(x));
              return work
                .slice(1)
                .map((x: any) => ({ host: s, x }))
                .filter(
                  ({ x }) =>
                    x.muscle !== muscle &&
                    !isIsolationName(x.name || '') &&
                    indirectToMuscle(x, muscle) > 0 &&
                    work.some(
                      (o: any) =>
                        o !== x &&
                        o.muscle === x.muscle &&
                        derivePattern({ name: o.name, group: o.muscle, type: (o as any).exerciseType } as any) ===
                          derivePattern({ name: x.name, group: x.muscle, type: (x as any).exerciseType } as any),
                    ),
                );
            })
            .find(
              ({ x }) =>
                week.sessions.reduce(
                  (n: number, s: any) =>
                    n + (s.exercises as any[]).filter((y: any) => droppable(y) && y.muscle === x.muscle).length,
                  0,
                ) >= 3,
            );
          if (!dupSlot) break;
          dupSlot.host.exercises = (dupSlot.host.exercises as any[]).filter((x: any) => x !== dupSlot.x);
        }
      }
    }
  }

  // Аудит Sep 2026: восстановление частоты spec-мышцы ПОСЛЕ cap-adjust —
  // именно cap-adjust резал памп-dedicated-сессию до нуля (6/6/6 → 6/6/0),
  // и частота 3×/нед тихо деградировала в 2×. Ребаланс объём-нейтрален.
  if (!options.preserveSource && (next as any).pattern?.id && !planHasPrep) {
    rebalanceSpecFrequency(next, options);
    syncBBPlanSetShape(next);
  }

  // PPL-гарантия по-сессионных минимумов (bb-ppl-invariant): cap-adjust и
  // тримы могут срезать руки ниже пользовательских минимумов (Pull biceps
  // <8, Push triceps <10). Добиваем smallest-упражнение мышцы +1 сет (в
  // пределах per-exercise капа и лимита сессии). Только intermediate+:
  // новичок держит MEV-масштаб. Структуру (упражнения/пары) не меняем.
  if (
    !options.preserveSource &&
    (next as any).pattern?.id &&
    options.level !== 'beginner' &&
    isPPLPattern(options, next)
  ) {
    let sessCap = 30;
    try {
      sessCap = finalizeSessionLimits(options, next).maxWorkingSets;
    } catch {
      sessCap = 30;
    }
    for (const week of next.weeks) {
      if ((week as any).phase === 'deload' || (week as any).deload || isTaperPrepOrPeakWeek(week)) continue;
      for (const s of week.sessions) {
        const tag = s.sessionTag || '';
        const need = /Pull|Back/i.test(tag)
          ? { muscle: 'biceps', min: 8 }
          : /Push|Chest/i.test(tag)
            ? { muscle: 'triceps', min: 8 }
            : null;
        if (!need) continue;
        const items = s.exercises.filter((e: any) => !(e as any).warmupActivator && e.muscle === need.muscle);
        if (!items.length) continue;
        // Добиваем до минимума циклом (распределение резки неровное: 7+9 → 8+8).
        // Два пути: plain +1 (влезает в MRV и кап сессии) или БАЛАНС — перенос
        // 1 сета из sibling-сессии той же недели (у неё выше минимума): недельный
        // объём и eff не меняются, MRV-safe по построению. Топ-ап не должен
        // отменять работу cap-adjust (иначе вечный overflow).
        const caps0 = (next as any).mrvByMuscle || {};
        const weekOf = (sess: any) => week.sessions;
        for (let guard = 0; guard < 4; guard++) {
          const total = items.reduce((a: number, e: any) => a + (e.sets || 0), 0);
          if (total >= need.min) break;
          const cap0 = caps0[need.muscle];
          let d = 0,
            ind = 0;
          if (cap0) {
            for (const ss of week.sessions)
              for (const ex of ss.exercises) {
                if ((ex as any).warmupActivator) continue;
                if (ex.muscle === need.muscle) d += ex.sets || 0;
                ind += indirectToMuscle(ex, need.muscle);
              }
          }
          // Путь 1: plain +1 — влезает в cap×1.15 (порог инвариантов) и кап сессии.
          const target = [...items].sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
          let exCap = 5;
          try {
            exCap = perExerciseCap(options.level, need.muscle, options.trainingYears, options.onCourse);
          } catch {
            exCap = 5;
          }
          const sessTotal = s.exercises
            .filter((e: any) => !(e as any).warmupActivator && !(e as any).optional)
            .reduce((a: number, e: any) => a + (e.sets || 0), 0);
          if ((!cap0 || d + ind + 1 <= cap0 * BB_MRV_TOLERANCE) && (target.sets || 0) < exCap) {
            // Сессия полная — забираем 1 сет у крупнейшего accessory НЕ-минимума
            // (вторые жимы/тяги, пресс), итог сессии не меняется. Донор не роняет
            // СВОЮ мышцу ниже её PPL-минимума (иначе чиним одно, ломаем другое).
            if (sessTotal + 1 > sessCap) {
              const sessMinFor = (m: string): number => {
                if (/Pull|Back/i.test(tag)) {
                  if (m === 'traps') return 5;
                  if (m === 'biceps') return 8;
                  if (m === 'delt_rear' || m === 'shoulders') return 5;
                } else if (/Push|Chest/i.test(tag)) {
                  if (m === 'triceps') return 8;
                } else if (/Legs|Lower/i.test(tag)) {
                  if (m === 'calves') return 9;
                }
                return 0;
              };
              const sessMuscleTotals: Record<string, number> = {};
              for (const x of s.exercises) {
                if ((x as any).warmupActivator || (x as any).optional) continue;
                sessMuscleTotals[x.muscle] = (sessMuscleTotals[x.muscle] || 0) + (x.sets || 0);
              }
              const donor = s.exercises
                .filter(
                  (e: any) =>
                    !(e as any).warmupActivator &&
                    !(e as any).optional &&
                    e.muscle !== need.muscle &&
                    (e.role === 'accessory' || e.muscle === 'abs') &&
                    (e.sets || 0) > 2 &&
                    !/FST-7/.test(String((e as any).comment || '')) &&
                    (sessMuscleTotals[e.muscle] || 0) - 1 >= sessMinFor(e.muscle),
                )
                .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))[0];
              if (!donor) break;
              donor.sets -= 1;
              if (Array.isArray(donor.workSets) && donor.workSets.length > donor.sets)
                donor.workSets = donor.workSets.slice(0, donor.sets);
            }
            target.sets += 1;
            const sample = target.workSets?.[target.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
            if (Array.isArray(target.workSets)) target.workSets.push({ ...sample });
            continue;
          }
          // Путь 2: баланс — sibling-сессия той же недели выше минимума:
          // переносим 1 сет оттуда (недельный объём и eff неизменны).
          if ((target.sets || 0) >= exCap || sessTotal + 1 > sessCap) break;
          const sib = weekOf(s)
            .filter((ss: any) => ss !== s && !((ss as any).phase === 'deload' || (ss as any).deload))
            .map((ss: any) => ({
              ss,
              tot: ss.exercises
                .filter((e: any) => !(e as any).warmupActivator && e.muscle === need.muscle)
                .reduce((a: number, e: any) => a + (e.sets || 0), 0),
            }))
            .filter((r: any) => r.tot > need.min)
            .sort((a: any, b: any) => b.tot - a.tot)[0];
          if (!sib) break;
          const sibDonor = [...sib.ss.exercises]
            .filter((e: any) => !(e as any).warmupActivator && e.muscle === need.muscle && (e.sets || 0) > 2)
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))[0];
          if (!sibDonor) break;
          sibDonor.sets -= 1;
          if (Array.isArray(sibDonor.workSets) && sibDonor.workSets.length > sibDonor.sets)
            sibDonor.workSets = sibDonor.workSets.slice(0, sibDonor.sets);
          target.sets += 1;
          const sample2 = target.workSets?.[target.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
          if (Array.isArray(target.workSets)) target.workSets.push({ ...sample2 });
        }
      }
    }
  }

  // Глобальный инвариант: 0 упражнений выше per-exercise капа (Раунд 4: 5,
  // enhanced 3+ на больших группах — 8 по perExerciseCap, Фаза 2.5).
  // Аддитивные проходы (arm-guarantee/MEV-repair/добивки) могут сложить 6–8
  // сетов в одно упражнение в обход per-pass клампов, а объёмные схемы второй
  // сессии той же мышцы (schemeApplied) такие упражнения пропускают.
  // ПЕРЕРАСПРЕДЕЛЕНИЕ (не резка): избыток уезжает младшему сиблингу той же
  // мышцы в той же сессии (6+4 → 5+5) — Totals недели/сессии/мышцы не меняются,
  // PPL-минимумы (8-10 руки) и GVT-форма (≤5) держатся одновременно.
  // Некуда перелить — режем остаток, workSets синхронизируем.
  if (!options.preserveSource && (next as any).pattern?.id) {
    for (const week of next.weeks) {
      if ((week as any).phase === 'deload' || (week as any).deload) continue;
      for (const s of week.sessions)
        for (const e of s.exercises) {
          if ((e as any).warmupActivator) continue;
          let exCap = 5;
          try {
            exCap = perExerciseCap(options.level, (e as any).muscle, options.trainingYears, options.onCourse);
          } catch {
            exCap = 5;
          }
          // FST-7 7-in-1 (явное разрешение fst7Seven): финишер держит ровно 7 —
          // не разбираем обратно на 5+2. Выше 7 — всё равно разбираем (защита
          // от мусора). Остальные схемы — как раньше (GVT и так ≤5).
          if (
            Number((e as any).schemeAssignedSets) > 0 ||
            ((e.sets || 0) > exCap && (e.sets || 0) <= 7 && /FST-7/.test(String((e as any).comment || '')))
          )
            continue;
          let excess = (e.sets || 0) - exCap;
          if (excess <= 0) continue;
          const sibs = s.exercises
            .filter(
              (x: any) =>
                x !== e && !(x as any).warmupActivator && x.muscle === (e as any).muscle && (x.sets || 0) < exCap,
            )
            .sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0));
          for (const sib of sibs) {
            if (excess <= 0) break;
            const room = exCap - ((sib as any).sets || 0);
            if (room <= 0) continue;
            const move = Math.min(excess, room);
            (sib as any).sets += move;
            const sample = (sib as any).workSets?.[(sib as any).workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
            if (Array.isArray((sib as any).workSets)) {
              for (let k = 0; k < move; k++) (sib as any).workSets.push({ ...sample });
            }
            excess -= move;
          }
          // Остаток без комнаты — режем (инвариант важнее; объём уже у сиблингов).
          e.sets = exCap;
          if (Array.isArray((e as any).workSets) && (e as any).workSets.length > e.sets)
            (e as any).workSets = (e as any).workSets.slice(0, e.sets);
        }
    }
  }

  // Лимит упражнений сессии пост-фактум (слабые группы могут дать перебор в buildSession).
  if (!options.preserveSource && (next as any).pattern?.id) {
    enforceSessionExerciseLimit(next, options);
  }

  // TAG-гигиена сессий (bb-selection-quality): кросс-мышечные заносы
  // (спина в день ног, грудь в Pull и т.п. от ротации/добивок) удаляются.
  // Правило 1-в-1 как в тесте: push ↛ back/quads/hams/glutes/calves,
  // pull ↛ chest/quads/hams/glutes/calves, lower/legs ↛ chest/back/shoulders/triceps.
  // Только рабочие (warmup не трогаем); бицепс/предплечья в ногах допустимы
  // (LegsBiceps-сплиты). Объём только падает → ovf/капы в безопасности.
  if (!options.preserveSource && (next as any).pattern?.id) {
    // Аудит-2: сплит без дня ног (push_pull_2) получает ножное покрытие —
    // для него ноги разрешены в Push/Pull-сессиях (иначе гигиена снесла бы
    // добивку и низ остался бы нулевым).
    const scheduleLegs: any[] = Array.isArray((next as any).pattern?.schedule) ? (next as any).pattern.schedule : [];
    const upperOnlySplit =
      scheduleLegs.length > 0 &&
      !scheduleLegs.some(
        (d: any) => d?.kind === 'тренировка' && /Legs|Lower|FullBody|Glutes|Torso/i.test(String(d?.sessionTag || '')),
      );
    for (const week of next.weeks) {
      if ((week as any).phase === 'deload' || (week as any).deload || isTaperPrepOrPeakWeek(week)) continue;
      for (const s of week.sessions) {
        const t = String(s.sessionTag || '').toLowerCase();
        const forbidden: Set<string> | null = t.includes('push')
          ? new Set(upperOnlySplit ? ['back'] : ['back', 'quads', 'hamstrings', 'glutes', 'calves'])
          : t.includes('pull')
            ? new Set(upperOnlySplit ? ['chest'] : ['chest', 'quads', 'hamstrings', 'glutes', 'calves'])
            : t.includes('lower') || t.includes('legs')
              ? new Set(['chest', 'back', 'shoulders', 'triceps'])
              : null;
        if (!forbidden) continue;
        const before = s.exercises.length;
        s.exercises = s.exercises.filter((e: any) => (e as any).warmupActivator || !forbidden.has(e.muscle));
        if (s.exercises.length !== before) {
          (next as any).rationale = [
            ...((next as any).rationale || []),
            `🧹 TAG-гигиена: убрано ${before - s.exercises.length} кросс-мышечных из ${s.sessionTag}`,
          ];
        }
      }
    }
  }

  // Frequency-guard для fullbody (bb-focus-phase, Schoenfeld 2019: 2× — удобный дефолт):
  // у fullbody каждая мажорная мышца должна быть минимум в 2 сессиях недели.
  // Ротация аксессуаров может оставить мышцу в 1× (w4 без бицепса) — добавляем
  // маленькую изоляцию (3 сета) в сессию без неё. ТОЛЬКО fullbody-паттерны:
  // у bro-сплитов 1× — дизайн (там warning валидатора корректен).
  if (
    !options.preserveSource &&
    (next as any).pattern?.id &&
    /fullbody/i.test(String((next as any).pattern.id || ''))
  ) {
    const MAJORS = ['chest', 'back', 'quads', 'hamstrings', 'shoulders', 'glutes', 'biceps', 'triceps'];
    const fbMaxEx =
      options.maxExercises ??
      (options.level === 'enhanced' && (options.trainingYears ?? 0) >= 3
        ? 14
        : options.level === 'enhanced' && (options.trainingYears ?? 0) >= 1
          ? 12
          : 10);
    const freqEqNorm = normalizeEquipmentIds(options.equipment || []);
    const gradedSet = new Set((options.gradedMuscles || []).map((g: any) => String(g).toLowerCase()));
    for (const week of next.weeks) {
      if ((week as any).phase === 'deload' || (week as any).deload || isTaperPrepOrPeakWeek(week)) continue;
      const donors = tradeoffDonorsForWeek(options, (week as any)?.week ?? 0);
      const freqExclMuscles = expandExcludedMuscles((week as any).excludedMuscles ?? options.excludedMuscles ?? []);
      for (const m of MAJORS) {
        if (freqExclMuscles.has(m) || gradedSet.has(m) || donors.has(m)) continue;
        const withMuscle = week.sessions.filter((s: any) =>
          s.exercises.some((e: any) => !(e as any).warmupActivator && e.muscle === m),
        );
        if (withMuscle.length >= 2) continue;
        const target = week.sessions.find(
          (s: any) =>
            !s.exercises.some((e: any) => !(e as any).warmupActivator && e.muscle === m) &&
            s.exercises.filter((e: any) => !(e as any).warmupActivator).length < fbMaxEx,
        );
        if (!target) continue;
        const used = new Set(target.exercises.map((e: any) => e.name));
        const cand = EXERCISE_CATALOG.find((x: any) => {
          if (trueMuscleOf(x) !== m) return false;
          if (x.type !== 'isolation' && (x as any).exerciseType !== 'isolation') return false;
          if (used.has(x.name)) return false;
          if (isBBJunk(x) || isInappropriateBB(x)) return false;
          if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
          if (options.avoidAxialLoad && isAxialLoadExercise(x)) return false;
          if (isMobilityRestricted(x, options.mobilityRestrictions)) return false;
          if (!isPoolAllowed(options.level, x)) return false;
          if (/подтяг|pull.?up|chin.?up/i.test(x.name || '')) {
            const cap = options.bodyweightCapability;
            const canPull =
              cap &&
              ((cap.pullUpsStrict ?? 0) >= 5 ||
                (cap.chinUpsStrict ?? 0) >= 5 ||
                (cap.weightedPullUpLoad ?? 0) > 0 ||
                (cap.assistedPullUpLoad ?? 0) > 0);
            if (!canPull) return false;
          }
          if (freqEqNorm.length > 0 && !equipmentAllows(freqEqNorm, x.equipment as any)) return false;
          return true;
        });
        if (!cand) continue;
        const wm = (options.workMax as any)?.[m] || 50;
        target.exercises.push({
          muscle: m,
          name: cand.name,
          exerciseName: cand.name,
          role: 'accessory',
          character: 'памп',
          sets: 3,
          repsRange: [10, 15],
          rir: 3,
          restSeconds: 60,
          tempoSpec: '2-1-1-0',
          workSets: Array.from({ length: 3 }, () => ({
            reps: 12,
            rir: 3,
            weight: Math.round(wm * 0.4 * 10) / 10,
            tempo: '2-1-1-0',
            restSeconds: 60,
          })),
          warmupSets: [],
          comment:
            '📡 Frequency-guard: мышца реже 2×/нед в fullbody — добивка 3×12 для частоты (Schoenfeld 2019, PMID 30558493).',
          rationale: 'Frequency guard fullbody 2×',
        });
      }
    }
  }

  // Back-vertical ≤1 на сессию (bb-back-quality + backQualityIssues «дубль
  // вертикали»): лишний vertical_pull заменяется row-паттерном с сохранением
  // сетов (объём ≥15 не страдает). Финальная страховка после всех проходов,
  // добавляющих спину (repair/баланс/фидеры могут дублировать вертикали).
  if (!options.preserveSource && (next as any).pattern?.id) {
    for (const week of next.weeks) {
      // Тайпер/пик-недели структурно заморожены (объём-кривая + отбор уже заданы):
      // замена вертикальной тяги на горизонтальную меняла бы состав недели, где
      // по определению не должно быть новой работы.
      if ((week as any).phase === 'deload' || (week as any).deload || isTaperPrepOrPeakWeek(week)) continue;
      for (const s of week.sessions) {
        const verts = s.exercises.filter(
          (e: any) =>
            !(e as any).warmupActivator &&
            e.muscle === 'back' &&
            classifyBackExercise(e.name).pattern === 'vertical_pull',
        );
        if (verts.length <= 1) continue;
        // Wide/parallel держим в первую очередь (bb-ppl-invariant требует
        // широкий/параллельный хват в каждом Pull; заменяем НЕ-wide).
        const isWide = (e: any) => /широк|wide|параллел|parallel|v.?bar/i.test(e.name || '');
        verts.sort((a: any, b: any) => (isWide(b) ? 1 : 0) - (isWide(a) ? 1 : 0));
        const used = new Set(s.exercises.map((e: any) => e.name));
        const bvEqNorm = normalizeEquipmentIds(options.equipment || []);
        for (const dup of verts.slice(1)) {
          const rep = EXERCISE_CATALOG.find((x: any) => {
            if (trueMuscleOf(x) !== 'back') return false;
            if (used.has(x.name)) return false;
            // Замена дублирующей вертикали — только ТЯГОВЫЙ паттерн (горизонт/
            // одноручная/с опорой/изоляция широчайших). Иначе дубль вертикали
            // заменялся гиперэкстензией/становой («erector») — терялась тяга дня.
            const rp = classifyBackExercise(x.name).pattern;
            if (rp === 'vertical_pull') return false;
            if (!['heavy_row', 'supported_row', 'unilateral_row', 'lat_isolation'].includes(rp)) return false;
            if (isBBJunk(x) || isInappropriateBB(x)) return false;
            if (!isPoolAllowed(options.level, x)) return false;
            if (options.excludedExercises?.includes(x.id) || options.excludedExercises?.includes(x.name)) return false;
            if (options.avoidAxialLoad && isAxialLoadExercise(x)) return false;
            if (isMobilityRestricted(x, options.mobilityRestrictions)) return false;
            if (bvEqNorm.length > 0 && !equipmentAllows(bvEqNorm, x.equipment as any)) return false;
            return true;
          });
          if (!rep) continue;
          const prevName = String(dup.name || dup.exerciseName || '');
          used.add(rep.name);
          dup.name = rep.name;
          dup.exerciseName = rep.name;
          for (const other of s.exercises as any[]) {
            if (other !== dup && other.supersetWith === prevName) other.supersetWith = rep.name;
          }
          const ann = annotateBackExercise(dup);
          dup.movementPattern = ann.movementPattern;
          dup.backSubgroup = ann.backSubgroup;
        }
      }
    }
  }

  // Cleanup dangling supersetWith после всех удалений (fit/cap/donor/superset)
  // Per-session: партнёр должен быть в той же сессии, global check ложно считал
  // существующим, если имя есть в другой неделе.
  for (const w of next.weeks)
    for (const s of w.sessions) {
      const remaining = new Set(s.exercises.map((e) => (e as any).exerciseName || (e as any).name));
      for (const e of s.exercises as any[]) {
        if (e.supersetWith && !remaining.has(e.supersetWith)) {
          delete e.supersetWith;
          delete e.supersetGroup;
          delete e.supersetSlot;
          const baseRest = Number(e.restSeconds) > 25 ? Number(e.restSeconds) : e.character === 'тяж' ? 180 : 75;
          if (Number(e.restSeconds) <= 25) e.restSeconds = baseRest;
          if (Array.isArray(e.workSets)) {
            for (const ws of e.workSets) {
              if (ws && Number(ws.restSeconds) <= 25) ws.restSeconds = baseRest;
            }
          }
          if (e.comment)
            e.comment = e.comment
              .replace(/\s*\[Суперсет с:[^\]]*\]/, '')
              .replace(/Суперсет с\s*“[^”]*”\s*·?/g, '')
              .trim();
          if (e.comment) e.comment = e.comment.replace(/🔗 Суперсет с[^·]*·?/g, '').trim();
        }
      }
    }

  // Поздняя доводка PPL-минимумов (перед weeklyVolume): ранний топ-ап решал
  // по до-трим цифрам (cap-adjust ещё не срезал / лимитер не удалял), здесь —
  // по финальным. Сначала plain +1 (MRV+капы на финальных цифрах), иначе
  // баланс из sibling-сессии выше минимума (недельный объём неизменен).
  if (
    !options.preserveSource &&
    (next as any).pattern?.id &&
    options.level !== 'beginner' &&
    isPPLPattern(options, next)
  ) {
    let lateCap = 30;
    try {
      lateCap = centralizedSessionLimits(
        {
          level: options.level,
          trainingYears: options.trainingYears,
          patternId: (options as any).patternId,
          onCourse: (options as any).onCourse,
          peds: (options as any).peds,
          pedDoses: (options as any).pedDoses,
          volumeRegime: (options as any).volumeRegime,
          trainingVolumeMode: (options as any).trainingVolumeMode,
          volumeGoal: options.volumeGoal ?? (next as any)?.volumeGoal,
        } as any,
        (next as any).pattern ? ({ id: (next as any).pattern.id } as any) : undefined,
      ).maxWorkingSets;
      if (Number.isFinite(options.maxWorkingSets) && (options.maxWorkingSets as number) > lateCap) {
        lateCap = options.maxWorkingSets as number;
      }
    } catch {
      lateCap = 30;
    }
    const lateCaps = (next as any).mrvByMuscle || {};
    for (const week of next.weeks) {
      // Аудит 2026-10: поздний PPL-топ-ап обязан пропускать taper/пик-недели, как
      // это делает его ранний близнец (4907). Иначе добивка рук до минимума
      // частично откатывала кривую тайпера (Bosquet 2005: объём только вниз).
      if ((week as any).phase === 'deload' || (week as any).deload || isTaperPrepOrPeakWeek(week)) continue;
      for (const s of week.sessions) {
        const tag = s.sessionTag || '';
        // PPL-минимумы сессии (bb-ppl-invariant): руки 8 + шраги 5 в Pull.
        // Проверяем обе мышцы Pull (biceps, затем traps), Push — triceps.
        const needs = /Pull|Back/i.test(tag)
          ? [
              { muscle: 'biceps', min: 8 },
              { muscle: 'traps', min: 5 },
            ]
          : /Push|Chest/i.test(tag)
            ? [{ muscle: 'triceps', min: 8 }]
            : [];
        for (const need of needs) {
          // До 4 итераций: добивка 2→5 требует 3 шага.
          for (let guard = 0; guard < 4; guard++) {
            const items = s.exercises.filter((e: any) => !(e as any).warmupActivator && e.muscle === need.muscle);
            if (!items.length) break;
            const total = items.reduce((a: number, e: any) => a + (e.sets || 0), 0);
            if (total >= need.min) break;
            const target = [...items].sort((a: any, b: any) => (a.sets || 0) - (b.sets || 0))[0];
            let exCap = 5;
            try {
              exCap = perExerciseCap(options.level, need.muscle, options.trainingYears, options.onCourse);
            } catch {
              exCap = 5;
            }
            if ((target.sets || 0) >= exCap) break;
            const sessTotal = s.exercises
              .filter((e: any) => !(e as any).warmupActivator && !(e as any).optional)
              .reduce((a: number, e: any) => a + (e.sets || 0), 0);
            // Сессия полная — донор из НЕ-минимума той же сессии (итог неизменен).
            // Донор не должен уронить СВОЮ мышцу ниже её PPL-минимума (иначе
            // чиним трапеции за счёт бицепса: одна дыра закрывается, другая нет).
            if (sessTotal + 1 > lateCap) {
              const sessMinFor = (m: string): number => {
                if (/Pull|Back/i.test(tag)) {
                  if (m === 'traps') return 5;
                  if (m === 'biceps') return 8;
                  if (m === 'delt_rear' || m === 'shoulders') return 5;
                } else if (/Push|Chest/i.test(tag)) {
                  if (m === 'triceps') return 8;
                } else if (/Legs|Lower/i.test(tag)) {
                  if (m === 'calves') return 9;
                }
                return 0;
              };
              const sessMuscleTotals: Record<string, number> = {};
              for (const x of s.exercises) {
                if ((x as any).warmupActivator || (x as any).optional) continue;
                sessMuscleTotals[x.muscle] = (sessMuscleTotals[x.muscle] || 0) + (x.sets || 0);
              }
              const donor = s.exercises
                .filter(
                  (e: any) =>
                    !(e as any).warmupActivator &&
                    !(e as any).optional &&
                    e.muscle !== need.muscle &&
                    (e.role === 'accessory' || e.muscle === 'abs') &&
                    (e.sets || 0) > 2 &&
                    !/FST-7/.test(String((e as any).comment || '')) &&
                    (sessMuscleTotals[e.muscle] || 0) - 1 >= sessMinFor(e.muscle),
                )
                .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))[0];
              if (!donor) break;
              donor.sets -= 1;
              if (Array.isArray(donor.workSets) && donor.workSets.length > donor.sets)
                donor.workSets = donor.workSets.slice(0, donor.sets);
              sessMuscleTotals[donor.muscle] = (sessMuscleTotals[donor.muscle] || 0) - 1;
            }
            const cap0 = lateCaps[need.muscle];
            let d = 0,
              ind = 0;
            if (cap0) {
              for (const ss of week.sessions)
                for (const ex of ss.exercises) {
                  if ((ex as any).warmupActivator) continue;
                  if (ex.muscle === need.muscle) d += ex.sets || 0;
                  ind += indirectToMuscle(ex, need.muscle);
                }
            }
            const addOne = () => {
              target.sets += 1;
              const smp = target.workSets?.[target.workSets.length - 1] || { reps: 10, rir: 2, weight: 0 };
              if (Array.isArray(target.workSets)) target.workSets.push({ ...smp });
            };
            if (!cap0 || d + ind + 1 <= cap0 * BB_MRV_TOLERANCE) {
              addOne();
              continue;
            }
            const sib = week.sessions
              .filter((ss: any) => ss !== s)
              .map((ss: any) => ({
                ss,
                tot: ss.exercises
                  .filter((e: any) => !(e as any).warmupActivator && e.muscle === need.muscle)
                  .reduce((a: number, e: any) => a + (e.sets || 0), 0),
              }))
              .filter((r: any) => r.tot > need.min)
              .sort((a: any, b: any) => b.tot - a.tot)[0];
            if (!sib) break;
            const sibDonor = [...sib.ss.exercises]
              .filter((e: any) => !(e as any).warmupActivator && e.muscle === need.muscle && (e.sets || 0) > 2)
              .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))[0];
            if (!sibDonor) break;
            sibDonor.sets -= 1;
            if (Array.isArray(sibDonor.workSets) && sibDonor.workSets.length > sibDonor.sets)
              sibDonor.workSets = sibDonor.workSets.slice(0, sibDonor.sets);
            addOne();
          }
        }
      }
    }
  }

  // Финальный трим сессий (перед weeklyVolume): поздние добавки (топ-апы,
  // armhead, баланс) могут поднять сессию над капом ПОСЛЕ раннего трима.
  // Режем accessory >2 (PPL-минимумы защищены), в крайнем случае — primary
  // (мин. 3, тяжёлый характер сохраняется). Упражнения не удаляем (счётчик цел).
  if (!options.preserveSource && (next as any).pattern?.id) {
    let lateCap = 34;
    try {
      lateCap = centralizedSessionLimits(
        {
          level: options.level,
          trainingYears: options.trainingYears,
          patternId: (options as any).patternId,
          onCourse: (options as any).onCourse,
          peds: (options as any).peds,
          pedDoses: (options as any).pedDoses,
          volumeRegime: (options as any).volumeRegime,
          trainingVolumeMode: (options as any).trainingVolumeMode,
          volumeGoal: options.volumeGoal ?? (next as any)?.volumeGoal,
        } as any,
        (next as any).pattern ? ({ id: (next as any).pattern.id } as any) : undefined,
      ).maxWorkingSets;
      if (Number.isFinite(options.maxWorkingSets) && (options.maxWorkingSets as number) > lateCap) {
        lateCap = options.maxWorkingSets as number;
      }
    } catch {
      lateCap = 34;
    }
    for (const week of next.weeks) {
      if ((week as any).phase === 'deload' || (week as any).deload) continue;
      for (const s of week.sessions) {
        const tag = s.sessionTag || '';
        const includeOptionalInCap =
          /fullbody/i.test(String((next as any).pattern?.id || (options as any).patternId || '')) ||
          /fullbody/i.test(String(tag));
        const allWorking = s.exercises.filter((e: any) => !(e as any).warmupActivator);
        const workingEx = includeOptionalInCap ? allWorking : allWorking.filter((e: any) => !(e as any).optional);
        let total = workingEx.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        if (total <= lateCap) continue;
        // FullBody: все группы сидят в одной сессии, поэтому optional-добивки (abs/forearms)
        // входят в жёсткий потолок lateCap (60). Сначала подрезаем optional до пола 2 сета,
        // сохраняя покрытие малых групп, а далее режем лишний не-optional объём до lateCap.
        if (includeOptionalInCap) {
          for (const e of allWorking.filter((x: any) => (x as any).optional && (x.sets || 0) > 2)) {
            while (total > lateCap && e.sets > 2) {
              e.sets -= 1;
              if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
              total -= 1;
            }
            if (total <= lateCap) break;
          }
          if (total <= lateCap) continue;
        }
        const sessTotals: Record<string, number> = {};
        for (const x of workingEx) sessTotals[x.muscle] = (sessTotals[x.muscle] || 0) + (x.sets || 0);
        const sessMin: Record<string, number> = /Pull|Back/i.test(tag)
          ? { traps: 5, biceps: 8, delt_rear: 5, shoulders: 5 }
          : /Push|Chest/i.test(tag)
            ? { triceps: 8 }
            : /Legs|Lower/i.test(tag)
              ? { calves: 9 }
              : {};
        const prot = (x: any): boolean => {
          if (includeOptionalInCap && (x as any).optional) return (x.sets || 0) <= 2;
          const f = sessMin[x.muscle];
          if (x.muscle === 'calves' && /Legs|Lower/i.test(tag))
            return (x.sets || 0) <= (/стоя|standing|жим.*ног|leg.?press|ослик/i.test(x.name || '') ? 5 : 4);
          if (x.muscle === 'traps' && /шраг|shrug/i.test(x.name || '')) return (x.sets || 0) <= 5;
          if (f == null) return false;
          return (sessTotals[x.muscle] || 0) <= f;
        };
        const isSchemeProtected = (x: any) =>
          Number((x as any).schemeAssignedSets) > 0 ||
          /GVT|Gironda|8\s*[x×]\s*8/i.test(String((x as any).comment || ''));
        const accCands = workingEx
          .filter(
            (x: any) =>
              !(x as any).optional &&
              x.role === 'accessory' &&
              x.sets > 2 &&
              !prot(x) &&
              !/FST-7/.test(String((x as any).comment || '')),
          )
          .sort((a: any, b: any) => (isSchemeProtected(a) ? 1 : 0) - (isSchemeProtected(b) ? 1 : 0));
        for (const e of accCands) {
          const isSchemeLate = isSchemeProtected(e);
          if (isSchemeLate) continue; // не режем назначенную объёмную схему раньше обычных аксессуаров и primary
          while (total > lateCap && e.sets > 2 && !prot(e)) {
            e.sets -= 1;
            if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
            total -= 1;
            sessTotals[e.muscle] = (sessTotals[e.muscle] || 0) - 1;
          }
          if (total <= lateCap) break;
        }
        if (total > lateCap) {
          for (const e of workingEx
            .filter((x: any) => x.role === 'primary' && x.sets > 3 && !isSchemeProtected(x))
            .sort((a: any, b: any) => (b.sets || 0) - (a.sets || 0))) {
            while (total > lateCap && e.sets > 3) {
              e.sets -= 1;
              if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
              total -= 1;
            }
            if (total <= lateCap) break;
          }
        }
        if (total > lateCap) {
          for (const e of accCands.filter(isSchemeProtected)) {
            while (total > lateCap && e.sets > 4 && !prot(e)) {
              e.sets -= 1;
              if (Array.isArray(e.workSets) && e.workSets.length > e.sets) e.workSets = e.workSets.slice(0, e.sets);
              total -= 1;
              sessTotals[e.muscle] = (sessTotals[e.muscle] || 0) - 1;
            }
            if (total <= lateCap) break;
          }
        }
      }
    }
  }

  // DC widowmaker (Dante): добивочный 1×20 к квадрицепс-упражнению.
  // Здесь (а не в билдере): все rep-переписчики уже отработали, 20 выживает.
  // Валидация ниже — честная (видит сет). Без флага/комнаты — пропуск.
  if ((options as any).dcWidowmaker) {
    const capQ = (next as any).mrvByMuscle?.['quads'];
    const maxSets = options.maxWorkingSets ?? 30;
    const wmQ = (options as any).workMax?.['quads'] ?? 140;
    let hostCap = 5;
    try {
      hostCap = perExerciseCap(options.level, 'quads', options.trainingYears, options.onCourse);
    } catch {
      hostCap = 5;
    }
    let widowWeeks = 0;
    for (const week of next.weeks) {
      // Волна 5.3: единый детектор разгрузки (фаза/делод/флаг/legacy-комментарий).
      // Плюс taper/prep/пик: добивочный 1×20 — это НОВАЯ работа, её нельзя
      // добавлять в неделю, где объём уже срезан по кривой тайпера.
      if (isDeloadLikeWeek(week) || isTaperPrepOrPeakWeek(week)) continue;
      let qDirect = 0;
      for (const s of week.sessions)
        for (const ex of s.exercises) {
          if ((ex as any).warmupActivator) continue;
          if ((ex as any).muscle === 'quads') qDirect += ex.sets || 0;
        }
      if (capQ && qDirect + 1 > capQ) continue;
      let bestHost: any = null;
      let bestScore = -Infinity;
      for (const s of week.sessions) {
        const tag = (s.sessionTag || '').toLowerCase();
        if (!/legs|lower|fullbody/.test(tag)) continue;
        const working = (s.exercises as any[]).filter((x: any) => !(x as any).warmupActivator && !(x as any).optional);
        const wSets = working.reduce((a: number, x: any) => a + (x.sets || 0), 0);
        if (wSets + 1 > maxSets) continue;
        const host = working
          .filter(
            (x: any) =>
              (x as any).muscle === 'quads' &&
              (x.sets || 0) >= 2 &&
              (x.sets || 0) < hostCap &&
              Array.isArray((x as any).workSets) &&
              !isWidowmakerExercise(x),
          )
          .sort(
            (a: any, b: any) =>
              (a.role === 'primary' ? 1 : 0) - (b.role === 'primary' ? 1 : 0) || (b.sets || 0) - (a.sets || 0),
          )[0];
        if (!host) continue;
        const score = (host.role === 'primary' ? -10000 : 0) + (maxSets - wSets) * 10 + ((host as any).sets || 0);
        if (score > bestScore) {
          bestScore = score;
          bestHost = host;
        }
      }
      if (!bestHost) continue;
      const wgt = Math.max(20, Math.round(wmQ * 0.55 * 10) / 10);
      bestHost.sets += 1;
      bestHost.workSets.push({ reps: 20, rir: 2, weight: wgt, tempo: '2-1-1-0', restSeconds: 120 });
      // Волна 5.3: структурный тег рядом с комментарием (потребители читают тег,
      // комментарий остаётся для UI/печати).
      bestHost.techniqueTag = 'widowmaker';
      bestHost.comment =
        `${(bestHost as any).comment || ''} · 💀 DC widowmaker 1×20 @${wgt}кг (Dante — добивочный 20-повторный сет).`.replace(
          /^\s*·\s*/,
          '',
        );
      widowWeeks++;
    }
    if (widowWeeks > 0 && Array.isArray((next as any).rationale))
      (next as any).rationale.push(`💀 DC widowmaker: 1×20 квадрам в ${widowWeeks} нед.`);
  }

  // Аудит Sep 2026: инвариант аудита «изол-паттернов на сессию/мышцу»
  // (quads/calves/shoulders — 2 всегда; прочие — 1). Гейт ТОЛЬКО
  // beginner/intermediate: у advanced/enhanced мульти-изоляция откалибрована
  // (back-стандарты 18-22 сета с несколькими углами, blast>cruise) — вычитка
  // рвала пороги. Слоты одной мышцы в одной сессии подбираются независимо
  // (primary + accessory) и могли дать leg curl + TRX-сгибание новичку.
  // Финальная вычитка: лишняя (поздняя) accessory-добивка удаляется;
  // избранное и primary не трогаем; faithful (reorder:false) не переписываем.
  if (options.reorder !== false) {
    const lvl = String(options.level || 'intermediate');
    const dedupeActive = lvl === 'beginner' || lvl === 'intermediate';
    const isoLimitFor = (p: string): number => {
      if (p === 'isolation_calves' || p === 'isolation_legs_quad' || p === 'isolation_shoulders') return 2;
      if (
        isPPLPattern(options, next) &&
        lvl !== 'beginner' &&
        (p === 'isolation_elbow_flex' || p === 'isolation_elbow_ext' || p === 'isolation_arms')
      )
        return 2;
      return 1;
    };
    if (dedupeActive) {
      for (const week of next.weeks) {
        for (const session of week.sessions) {
          const seen = new Map<string, any[]>();
          for (const ex of session.exercises) {
            if ((ex as any).warmupActivator) continue;
            const m = String((ex as any).muscle || '');
            let p = '';
            try {
              p = derivePattern({ name: (ex as any).name, group: m } as any);
            } catch {
              continue;
            }
            if (!/^isolation/.test(p)) continue;
            const key = `${m}:${p}`;
            const list = seen.get(key) || [];
            list.push(ex);
            seen.set(key, list);
          }
          for (const [key, list] of seen) {
            const limit = isoLimitFor(key.split(':')[1]);
            const favs = new Set((options.favoriteExercises as any[] | undefined) || []);
            const isFav = (ex: any) => favs.has((ex as any).exerciseId) || favs.has((ex as any).name);
            while (list.length > limit) {
              const removableIdx = (() => {
                for (let i = list.length - 1; i >= 0; i--) {
                  if ((list[i] as any).role === 'primary') continue;
                  if (isFav(list[i])) continue;
                  return i;
                }
                return -1;
              })();
              if (removableIdx < 0) break;
              const victim = list[removableIdx];
              const victimName = (victim as any).name;
              session.exercises = session.exercises.filter((x: any) => x !== victim);
              list.splice(removableIdx, 1);
              // Чистим supersetWith-ссылки на удалённого партнёра (в той же сессии).
              const remainingNames = new Set(session.exercises.map((x: any) => (x as any).name));
              for (const ex of session.exercises) {
                const partner = (ex as any).supersetWith;
                if (partner && !remainingNames.has(partner)) {
                  delete (ex as any).supersetWith;
                  delete (ex as any).supersetGroup;
                  delete (ex as any).supersetSlot;
                  if (ex.comment)
                    ex.comment = ex.comment
                      .replace(/\s*\[Суперсет с:[^\]]*\]/, '')
                      .replace(/Суперсет с\s*“[^”]*”\s*·?/g, '')
                      .replace(/🔗 Суперсет с[^·]*·?/g, '')
                      .trim();
                }
              }
            }
          }
        }
      }
    }
  }

  // M3 FIX: пост-проход — убрать дубли упражнений внутри сессии (в beginner-планах
  // leg-pump и feeder-проходы добавляли одно и то же, напр. «Разгибания ног в тренажёре»).
  // Survivor — PRIMARY (если есть), иначе первое вхождение; сеты остальных сливаются в
  // survivor до per-exercise капа; порядок сохраняется. Ключ = ОБА поля (exerciseName
  // может совпадать у разных движений — напр. два пуловера).
  for (const w of next.weeks) {
    for (const s of w.sessions) {
      if (!Array.isArray(s.exercises)) continue;
      const groups = new Map<string, { survivor: any; pos: number; extras: any[] }>();
      const passthrough: Array<{ ex: any; pos: number }> = [];
      let order = 0;
      for (const ex of s.exercises as any[]) {
        // Ключ = оба поля с фолбэком друг на друга: раньше отсутствие `exerciseName`
        // у одного из дублей давало ключи `name||` vs `name||name` и дубль выживал
        // (cycle-bb-m-arms-8 beginner: два «Подъём гантелей на наклонной скамье»).
        const primary = String(ex.exerciseName || ex.name || '')
          .toLowerCase()
          .trim();
        const alias = String(ex.name || ex.exerciseName || '')
          .toLowerCase()
          .trim();
        const key = `${primary}||${alias}`;
        if (key === '||') {
          passthrough.push({ ex, pos: order++ });
          continue;
        }
        const g = groups.get(key);
        if (!g) {
          groups.set(key, { survivor: ex, pos: order++, extras: [] });
          continue;
        }
        if (g.survivor.role !== 'primary' && ex.role === 'primary') {
          g.extras.push(g.survivor);
          g.survivor = ex;
        } else {
          g.extras.push(ex);
        }
      }
      for (const g of groups.values()) {
        if (!g.extras.length) continue;
        let cap = 5;
        try {
          cap = perExerciseCap(options.level, g.survivor.muscle, options.trainingYears, options.onCourse);
        } catch {
          cap = 5;
        }
        let cur = Array.isArray(g.survivor.workSets) ? g.survivor.workSets.length : Number(g.survivor.sets) || 0;
        const add: any[] = [];
        for (const extra of g.extras) {
          const ws = Array.isArray(extra.workSets) ? extra.workSets : [];
          for (const st of ws) {
            if (cur + add.length >= cap) break;
            add.push(st);
          }
          if (cur + add.length >= cap) break;
        }
        if (add.length) {
          if (!Array.isArray(g.survivor.workSets)) g.survivor.workSets = [];
          g.survivor.workSets.push(...add);
          g.survivor.sets = g.survivor.workSets.length;
        }
      }
      const entries = [...passthrough, ...[...groups.values()].map((g) => ({ ex: g.survivor, pos: g.pos }))].sort(
        (a, b) => a.pos - b.pos,
      );
      s.exercises = entries.map((e) => e.ex);
    }
  }

  // weeklyVolume нужен ДО validateBBPlan: target_volume_deficit проверяет
  // фактический объём, а не пустой/устаревший объект.
  next.weeklyVolume = Object.fromEntries(next.weeks.map((week) => [week.week, aggregateBBVolume(week.sessions)]));
  // Канон опций валидации: одни и те же числа, что финализатор применил.
  // Аудит 2026-09 (0.3) — раньше сюда не доходили maxWorkingSets/maxExercises/
  // onCourse, поэтому валидатор считал по дефолтным 24/10 и получал ложные
  // session_*_cap на планах, которым сам же финализатор назначил 36/40/44.
  const validationOptions = {
    level: options.level,
    trainingYears: options.trainingYears,
    equipment: options.equipment,
    excludedExercises: options.excludedExercises,
    excludedMuscles: options.excludedMuscles,
    avoidAxialLoad: options.avoidAxialLoad,
    checkOrder: options.checkOrder,
    methodology: options.methodology,
    specializationTargets: (options as any).priorityMuscles,
    onCourse: options.onCourse,
    trainingVolumeMode: (options as any).trainingVolumeMode,
    maxWorkingSets: options.maxWorkingSets,
    maxExercises: options.maxExercises,
  } as any;
  const validation = validateBBPlan(next, validationOptions);
  next.validation = validation;
  next.fatigueReport = next.weeks.map((week) => ({
    week: week.week,
    sessions: week.sessions.map((session) => estimateBBSessionCost(session)),
  }));
  if (options.level && next.weeks.length > 0) {
    const peak = next.weeks.reduce(
      (best, week) => {
        const total = week.sessions.reduce(
          (sum, session) => sum + session.exercises.reduce((s, exercise) => s + exercise.sets, 0),
          0,
        );
        return total > best.total ? { total, week } : best;
      },
      { total: -1, week: next.weeks[0] },
    ).week;
    const directPeak: Record<string, number> = {};
    for (const session of peak.sessions)
      for (const exercise of session.exercises) {
        directPeak[exercise.muscle] = (directPeak[exercise.muscle] || 0) + exercise.sets;
      }
    next.volumeLandmarks = computeVolumeLandmarks(directPeak, options.level, {
      labMult: options.mrvMultiplier,
      peakWeek: peak.week,
    });
  }
  // Порядок — по важности, с честным «ещё N» (аудит 2026-11, P3-7): раньше обрез
  // `slice(0, 20)` в порядке выдачи валидатора скрывал дефицит объёма до MEV.
  const warnings = validationRationaleLines(validation.issues, VALIDATION_LINE_PREFIX, { level: 'warning' });
  if (warnings.length) {
    const seen = new Set(next.rationale);
    for (const w of warnings)
      if (!seen.has(w)) {
        seen.add(w);
        next.rationale.push(w);
      }
  }
  // Пересчитываем функциональную разметку спины после всех поздних проходов
  // (rotation/dedupe/taper/fill могут клонировать упражнения без полей).
  for (const week of next.weeks)
    for (const session of week.sessions) {
      session.exercises = session.exercises.map((ex) =>
        ex.muscle === 'back'
          ? annotateBackExercise(ex)
          : ['biceps', 'triceps', 'forearms'].includes(ex.muscle)
            ? annotateArmExercise(ex)
            : ex,
      );
    }
  // День-гард малых мышц: трапеции/предплечья — только в тяговых/верхних днях
  // (Pull/Back/Upper/Shoulders/FullBody/Torso), икры — в ножных. В Push/Chest-only их НЕТ.
  // По ТЗ: трапы — в каждый день спины, икры — в каждый день ног (стоя+сидя).
  // Устраняет «шраги в день груди» (и stale-комментарии от slot-замены малой группы).
  for (const week of next.weeks) {
    for (const session of week.sessions) {
      const tag = session.sessionTag || '';
      const isUpperPull = /Pull|Back|Upper|FullBody|Torso|Shoulders|ChestBack|ShouldersArms/.test(tag);
      const isForearmsDay = isUpperPull || /Arms|Limbs/.test(tag);
      const isLegsDay = /Legs|Lower|Limbs|GlutesHams/.test(tag);
      session.exercises = session.exercises.filter((ex) => {
        if ((ex as any).warmupActivator) return true;
        if (ex.muscle === 'traps') return isUpperPull;
        if (ex.muscle === 'forearms') return isForearmsDay;
        if (ex.muscle === 'calves') return isLegsDay || /FullBody|Lower/.test(tag);
        return true;
      });
      // Убрать stale-комментарий/инструкцию, если остался от чужой мышцы (slot-замена).
      for (const ex of session.exercises) {
        if (
          ex.comment &&
          /Основное: (chest|back|quads|shoulders)/.test(ex.comment) &&
          ex.muscle !== 'chest' &&
          ex.muscle !== 'back' &&
          ex.muscle !== 'quads' &&
          ex.muscle !== 'shoulders'
        ) {
          const muscleRu = MUSCLE_LABEL_RU[ex.muscle] || ex.muscle;
          ex.comment = `⚡ ${ex.name} — вспомогательная работа (${muscleRu}). См. паттерн/хват выше.`;
          ex.executionProfile = undefined;
        }
      }
    }
  }
  // Паттерны/качество спины и рук считаются в ЕДИНОЙ точке снимков
  // (`refreshBBPlanSnapshots`) — здесь они были бы до поздних замен/удалений
  // (гарантия головок, гейт уровней, реализм сессии) и врали бы в rationale.
  // Суставной стресс пишется в ЕДИНОЙ точке снимков: здесь он был бы до
  // гарантии головок, гейта уровней и реализма сессии (замер: строка
  // расходилась во всех 23 планах).
  const errors = validationRationaleLines(validation.issues, ERROR_LINE_PREFIX, { level: 'error' });
  if (errors.length) next.rationale = [...next.rationale, ...errors];
  // Повторная гарантия головок рук ПОСЛЕ всех проходов (фит/тапер/филл могли
  // вернуть pushdown-изоляцию; замена — не добавление, лимиты не нарушаются).
  if (!options.preserveSource && (next as any).pattern?.id) {
    for (const week of next.weeks)
      for (const session of week.sessions) {
        ensureArmHeadCoverage(session, week, options);
      }
  }
  // Гейт уровней (backstop): всё добавленное выше, что выше уровня атлета,
  // меняется на регрессию той же мышцы (объём цел — только имя/вес).
  // Позиция — после повторной гарантии головок (она последняя меняет имена;
  // дальше только разминка, которую гейт пропускает). Faithful/advanced+ —
  // внутри скип. weeklyVolume/volumeTargets посчитаны по мышцам — своп имён
  // их не меняет; в rationale дописывается честная пометка о замене.
  enforceExerciseLevels(next, options);
  syncBBPlanSetShape(next);
  // Разминочное упражнение на целевую группу — в самом конце, после всех
  // проходов (budget/dedupe/taper не могут его удалить). Не входит в объём.
  // По ТЗ: разминочное — ВСЕГДА первое в дне.
  // Только для реальных генераторных планов (pattern.id задан) и не-faithful.
  if (!options.preserveSource && (next as any).pattern?.id) {
    for (const week of next.weeks)
      for (const session of week.sessions) {
        addWarmupActivator(session, options);
      }
    // Гарантия: warmupActivator — первым в дне (поверх любой сортировки).
    for (const week of next.weeks)
      for (const session of week.sessions) {
        const warmups = session.exercises.filter((e: any) => (e as any).warmupActivator);
        const rest = session.exercises.filter((e: any) => !(e as any).warmupActivator);
        if (warmups.length) session.exercises = [...warmups, ...rest];
      }
    // Пост-разминочная дедупликация: warmup не должен дублировать изолирующий паттерн
    // (3 разгибания/3 пуловера из-за одновременного наличия regular + warmup). Если
    // warmup паттерн уже есть в сессии среди рабочих — удаляем warmup (рабочий важнее).
    for (const week of next.weeks)
      for (const session of week.sessions) {
        const warmups = session.exercises.filter((e: any) => e.warmupActivator);
        for (const w of warmups) {
          // Удаляем warmup ТОЛЬКО если рабочий сет имеет ТОЧНО такое же имя (защита от
          // дубля «warmup + рабочий жим лёжа»). Раньше сравнивали по ПАТТЕРНУ — это
          // удаляло разминку всякий раз, когда день уже тренировал целевую мышцу
          // (Push-день → «Сведение» дублирует паттерн «Разводка» → разминки нет).
          const hasDup = session.exercises.some(
            (e: any) =>
              !e.warmupActivator && ((e.name || '') === (w.name || '') || (e.exerciseName || '') === (w.name || '')),
          );
          if (hasDup) {
            session.exercises = session.exercises.filter((e: any) => e !== w);
          }
        }
      }
    // Финальная дедупликация головок рук: 2 overhead в Arms-дне — ужас, один заменяется на pushdown
    // (паттерн-дубль из ensureArmHeadCoverage + selection). Держим 1 overhead + 1 pushdown.
    // Разминка (warmupActivator) не участвует — она всегда первая и не считается за головку.
    for (const week of next.weeks)
      for (const session of week.sessions) {
        const seen = new Set<string>();
        const filtered: any[] = [];
        for (const e of session.exercises) {
          if ((e as any).warmupActivator) {
            filtered.push(e);
            continue;
          }
          if (e.muscle === 'triceps' || e.muscle === 'biceps') {
            const pat = classifyArmExercise(e.name).pattern;
            const key = e.muscle + ':' + pat;
            if (seen.has(key)) {
              // дубль головки — пропускаем, но попробуем заменить на альтернативную головку
              // (bb-safety: замена уважает оборудование/осевую, иначе дроп).
              const altPred = (strict: boolean) => (x: any) => {
                if (trueMuscleOf(x) !== e.muscle) return false;
                if (
                  session.exercises.some((y: any) => y.name === x.name) ||
                  filtered.some((y: any) => y.name === x.name)
                )
                  return false;
                const ap = classifyArmExercise(x.name).pattern;
                if (ap === pat) return false;
                if (seen.has(e.muscle + ':' + ap)) return false;
                return bbLateCandidateOk(x, options, strict);
              };
              const alt = EXERCISE_CATALOG.find(altPred(true)) || EXERCISE_CATALOG.find(altPred(false));
              if (alt) {
                const rep: any = { ...e, name: alt.name, exerciseName: alt.name };
                filtered.push(rep);
                seen.add(e.muscle + ':' + classifyArmExercise(alt.name).pattern);
              }
              continue;
            }
            seen.add(key);
          }
          filtered.push(e);
        }
        session.exercises = filtered;
      }
  }
  // Финальный реализм сессий (аудит 2026-09): после всех аддитивных проходов
  // (гарантии головок рук/частоты, фидеры) приводим сессии к практическим
  // лимитам — упражнения и прямые сеты мышц. Только уменьшение объёма.
  if (!options.preserveSource && (next as any).pattern?.id) {
    // Аудит 2026-11: баланс жимы/тяги в днях с двумя ведущими мышцами верха —
    // ДО реализм-прохода (он режет лишнее, а не добавляет), чтобы обмен
    // «изоляция груди → тяга» не выбивал сессию за бюджет.
    // Аудит 2026-11: сначала реализм (режет перегруз по капам), затем добивка
    // дельт в освободившееся место, затем объём-нейтральный баланс спина/грудь.
    // Так добивка не упирается в бюджет, который реализм всё равно освободит.
    enforceSessionRealism(next, options);
    ensureDeltCoverageForUpperWeeks(next, options);
    ensureChestBackBalance(next, options);
    // Чистим dangling supersetWith после удалений реализм-прохода (партнёр
    // мог быть удалён как дубль/лишний объём).
    for (const w of next.weeks)
      for (const s of w.sessions) {
        const remaining = new Set(s.exercises.map((e) => (e as any).exerciseName || (e as any).name));
        for (const e of s.exercises as any[]) {
          if (e.supersetWith && !remaining.has(e.supersetWith)) {
            delete e.supersetWith;
            delete e.supersetGroup;
            delete e.supersetSlot;
            if (Number(e.restSeconds) === 0) e.restSeconds = 60;
            if (e.comment)
              e.comment = e.comment
                .replace(/\s*\[Суперсет с:[^\]]*\]/, '')
                .replace(/Суперсет с\s*“[^”]*”\s*·?/g, '')
                .trim();
            if (e.comment) e.comment = e.comment.replace(/🔗 Суперсет с[^·]*·?/g, '').trim();
          }
        }
        // Dangling гигант-сет: маркер ставится на тройку, но поздние проходы
        // (cap-adjust/реализм/канон задней дельты) могли удалить одного —
        // «гигант из двух» не гигант: снимаем маркер с неполной группы.
        const giants = s.exercises.filter((e: any) => /🔄 Гигант-сет/.test(String((e as any).comment || '')));
        if (giants.length > 0 && giants.length % 3 !== 0) {
          for (const e of giants as any[]) {
            e.comment = String(e.comment || '')
              .replace(/\s*·?\s*🔄 Гигант-сет[^·]*(·\s*)?/g, ' ')
              .replace(/\s{2,}/g, ' ')
              .trim();
          }
        }
      }
  }
  // Enrich: каждое упражнение — executionProfile/comment/tempo не пустые (качество подбора, вкладки)
  // FIX: авто-MEV, GVT и другие добивки получали минимальный comment — дополняем до полной инструкции
  for (const week of next.weeks)
    for (const session of week.sessions)
      for (const ex of session.exercises) {
        if (!(ex as any).executionProfile) {
          try {
            (ex as any).executionProfile = buildExerciseInstructions({
              exerciseName: ex.name,
              muscle: ex.muscle,
              role: ex.role,
              level: options.level,
              trainingFocus: (options as any).trainingFocus as any,
              tempo: (ex as any).tempoSpec,
              restSeconds: ex.restSeconds,
            } as any);
          } catch (bbErr) { console.warn('[bb-engine:bb-finalize.engine]', bbErr); }
        }
        const prof: any = (ex as any).executionProfile;
        // Дополняем comment полной инструкцией, даже если уже есть короткий feeder/GVT комментарий
        if (prof) {
          if (!ex.comment || !ex.comment.includes(prof.pattern)) {
            ex.comment = (ex.comment ? ex.comment + ' · ' : '') + `Паттерн: ${prof.pattern} · Порядок: ${prof.order}`;
          }
          if (prof.cues?.length && !ex.comment.includes('Техника:')) {
            ex.comment = ex.comment + ' · ' + `Техника: ${prof.cues.slice(0, 2).join('; ')}`;
          }
          if (prof.progression && !ex.comment.includes('Прогрессия:')) {
            ex.comment = ex.comment + ' · ' + `Прогрессия: ${prof.progression}`;
          }
        } else if (!ex.comment || ex.comment.trim().length < 10) {
          ex.comment = (ex.comment || '') + ` · ${ex.muscle} — ${ex.name}`;
        }
        if (!ex.workSets?.[0]?.tempo && !(ex as any).tempoSpec) {
          const prof2: any = (ex as any).executionProfile;
          const cleanTempo = sanitizeTempoNotation(prof2?.tempo);
          if (cleanTempo) {
            for (const ws of ex.workSets || []) if (!(ws as any).tempo) (ws as any).tempo = cleanTempo;
            (ex as any).tempoSpec = cleanTempo;
          }
        }
      }
  // Гарантия: разминка-активация всегда первая в дне — даже после GVT/ротации/добивок.
  // P2-7 (аудит 2026-11): раньше вся эта финальная сортировка+кап применялись только к
  // сессиям, где уже есть `warmupActivator` (по факту — дни спины). Остальные дни
  // (жим/ноги/руки) уходили в план в том порядке, в каком их оставили поздние
  // аддитивные проходы, и без финального капа упражнений на мышцу. Теперь проход
  // выполняется для КАЖДОЙ сессии; при наличии разминки она по-прежнему первая.
  if (options.reorder !== false && !options.preserveSource) {
    for (const week of next.weeks)
      for (const session of week.sessions) {
        const warmups: any[] = (session.exercises as any[]).filter((e: any) => (e as any).warmupActivator);
        const rest: any[] = (session.exercises as any[]).filter((e: any) => !(e as any).warmupActivator);
        // Сохраняем порядок остальных через orderSessionExercises, но warmup — вне очереди, первым
        const orderedRest = (() => {
          try {
            return tidySessionExercises(
              rest as any,
              undefined,
              (session as any).sessionTag,
              options.priorityMuscles,
              options.methodology,
              options.level === 'enhanced' && (options.trainingYears ?? 0) >= 6 ? 6 : 4,
              options.goal,
            ) as any;
          } catch {
            return rest;
          }
        })();
        (session as any).exercises = warmups.length ? [...warmups, ...orderedRest] : orderedRest;
      }
  }
  // Bodyweight-safety: последний проход, потому что поздние аддитивные пассы
  // (back balance/frequency/top-up) исторически возвращали подтягивания в
  // план без bodyweightCapability. Объём сохраняем: замена name-for-name или
  // перенос сетов на другую тягу.
  enforceBodyweightPullCapability(next, options);
  // Метаданные и роли — после всех переименований/замен: к этому моменту
  // `name` окончательный, и каталог может восстановить type/movementPattern.
  syncExerciseMetadataFromCatalog(next);
  enforceFinalEffectiveMrv(next);
  if (!options.preserveSource) {
    repairAdaptiveSafety(next, options);
    purgeExcludedMuscleExercises(next, options);
  }
  // Повторная очистка dangling superset/giant-set после capExercisesPerMuscle,
  // enforceFinalEffectiveMrv и purgeExcludedMuscleExercises.
  for (const w of next.weeks)
    for (const s of w.sessions) {
      const remaining = new Set(s.exercises.map((e) => (e as any).exerciseName || (e as any).name));
      for (const e of s.exercises as any[]) {
        if (e.supersetWith && !remaining.has(e.supersetWith)) {
          delete e.supersetWith;
          delete e.supersetGroup;
          delete e.supersetSlot;
          if (Number(e.restSeconds) === 0) e.restSeconds = 60;
          if (e.comment)
            e.comment = e.comment
              .replace(/\s*\[Суперсет с:[^\]]*\]/, '')
              .replace(/Суперсет с\s*“[^”]*”\s*·?/g, '')
              .replace(/🔗 Суперсет с[^·]*·?/g, '')
              .trim();
        }
      }
      const giants = s.exercises.filter((e: any) => /🔄 Гигант-сет/.test(String((e as any).comment || '')));
      if (giants.length > 0 && giants.length % 3 !== 0) {
        for (const e of giants as any[]) {
          e.comment = String(e.comment || '')
            .replace(/\s*·?\s*🔄 Гигант-сет[^·]*(·\s*)?/g, ' ')
            .replace(/\s{2,}/g, ' ')
            .trim();
        }
      }
    }
  normalizeIsolationRoles(next);
  finalOrderSessions(next, options);
  // ── Итерация C (D-1): правило прогрессии на каждое упражнение ──
  // Делается в финализаторе — единственном месте, через которое проходят все
  // пути сборки (сплит / цикл / программа / повторная финализация после правок).
  // Правило выводится из фактических данных (фаза/неделя/спец-мышца), а не из
  // комментария, поэтому не расходится с тем, что реально делает движок.
  assignProgressionRules(next, options);
  syncBBPlanSetShape(next);
  // G1-рампа: переустановка недельного потолка «Вход в мезоцикл».
  // Капы посчитаны билдером и приехали на неделях (week.rampCap). Без этого
  // прохода revalidate («Коррекция» → finalizeBBPlan) их терял: объем-добавляющие
  // пассы финализатора пересобирали неделю с другой базы — замер на ppl_6
  // enhanced: chest W1 29→34, то есть rampStart 0.85 после правок переставал
  // действовать. Положено ДО финального снимка (weeklyVolume / validation /
  // balanceReport / report ниже), иначе он описывает версию плана, которой
  // уже нет (тот же класс, что аудит 2026-09 (0.4)).
  // Планы без капов (cycle/program-пути, hand-made) проход не трогает.
  for (const week of next.weeks) {
    const caps = (week as any).rampCap as Record<string, number> | undefined;
    if (!caps) continue;
    const wAny = week as any;
    // Недели с назначенной кривой объёма не режем: авто-taper и prep-контур
    // уже задали свой профиль (паритет с финальным применением в билдере).
    if (
      wAny.taperApplied === true ||
      wAny.taper === true ||
      wAny.peakWeek === true ||
      wAny.contestPhase ||
      (typeof wAny.prepProtocol === 'string' && wAny.prepProtocol)
    )
      continue;
    enforceRampWeeklyCap(week.sessions, caps);
  }
  syncBBPlanSetShape(next);
  // Аудит 2026-11: одиночные сеты в рабочих неделях чинит билдер
  // (`repairSingleSetExercises` после всех режущих проходов). В финализаторе
  // этого не делаем: cycle/program-путь имеет собственные пост-проходы, и
  // ремонт здесь менял zero-state baseline (chest 13→15, hamstrings 12→10).
  // Аудит 2026-09 (0.4): ФИНАЛЬНЫЙ снимок валидации и weeklyVolume.
  // Раньше они снимались на ~4824, а после них шли ещё шесть мутирующих
  // проходов (arm-heads, enforceExerciseLevels, warmup, dedup,
  // enforceSessionRealism, reorder) — то есть plan.validation и
  // plan.weeklyVolume описывали версию плана, которой уже не существует.
  // Ранний снимок (выше) намеренно сохранён: из него собираются
  // rationale-строки о том, что финализатор починил.
  //
  // Здесь же закрыты два остатка того же класса: `fatigueReport` снимался на
  // 5690 (до рампа/доводки PPL — замер: расходился), а `expandedSummary`
  // финализатор не пересчитывал вовсе (его собирал только билдер, поэтому после
  // UI-правок «Итого: N рабочих сетов/нед» описывал до-правочную версию; замер
  // revalidate-пути: 9/12 планов). Единая точка — bb-plan-snapshot.engine.
  refreshBBPlanSnapshots(next, {
    validationOptions,
    specTargets: (options as any).priorityMuscles,
    canonicalMuscle: (m: string) => (WEAK_TO_MUSCLE as Record<string, string>)[m] || m,
    refreshFrequency: true,
    // P3-1 (аудит 2026-11): строки «⚠/🚫 Валидация» тоже пересобираются о факту.
    // Финализатор добавлял их из ПРОМЕЖУТОЧНОЙ валидации (до гардов головок рук,
    // гейта уровней, реализма сессии и пост-финального трима), а снимок в конце
    // обновлял `plan.validation`, но не rationale — в тексте оставались
    // предупреждения/ошибки, которых в итоговом плане нет. Все остальные вызовы
    // снимка (билдер, replan, два cycle-пути, UI) эту опцию уже передавали.
    refreshValidationRationale: true,
    refreshRotationRationale: true,
  });
  (next as any).buildContext = {
    ...((next as any).buildContext || {}),
    finalizeOptionsFingerprint: finalizeOptionsFp,
    finalizeSignature: `${bbFinalizeInputFingerprint(next)}|${finalizeOptionsFp}`,
  };
  return next;
}

/**
 * FIX-B3: autoAssignIntensityTechniques — автоматическое назначение
 * техник интенсивности для упражнений в памп-днях (≥intermediate).
 *
 * Проф-тренер назначает intensity techniques не всем упражнениям, а выборочно:
 *  - Cable fly / сведение → dropset (метаболический стресс)
 *  - Leg extension / разгибание ног → myo_rep (высокая эффективность изоляции)
 *  - Curl / сгибание на бицепс → rest_pause (добивка до отказа)
 *  - Triceps pushdown / разгибание на блоке → dropset
 *  - Lateral raise / махи → rest_pause
 *
 * Только для level >= intermediate. Только для accessory/памп упражнений.
 * Не более 1 техники на упражнение, не более 2-3 на сессию.
 */
export function autoAssignIntensityTechniques(
  plan: BBPlan,
  level: string,
  priorityMuscles?: string[],
  schedule?: SpecializationSchedule,
  allowFailureTechniques = true,
): void {
  // P0-1 (аудит 2026-11): у новичков принудительные дроп-сеты/отказные техники
  // по умолчанию отключены — фокус на технике и RIR ≥ 2.
  const normLvl = String(level || '').toLowerCase();
  if (normLvl === 'beginner') return;
  const allowedTechs = new Set<string>([
    ...techniquesFor('памп', normLvl).map((t) => t.technique),
    ...techniquesFor('тяж', normLvl).map((t) => t.technique),
  ]);
  /** Честная замена, если уровень не разрешает выбранную по имени технику. */
  const levelFallback: Record<string, string[]> = {
    rest_pause: ['dropset', 'mechanical_drop', 'slow_eccentric'],
    myo_rep: ['dropset', 'mechanical_drop', 'slow_eccentric'],
    twenty_ones: ['dropset'],
  };
  const whyOf = (t: string): string => {
    if (t === 'twenty_ones') return 'специализация бицепса: плотность и памп без роста осевой усталости';
    return INTENSITY_TECHNIQUES.find((x) => x.technique === t)?.whyRu || '';
  };
  for (const week of plan.weeks) {
    if (week.phase === 'deload') continue; // deload — без intensity techniques
    // P2 (качество): пик/тейпер — без отказных техник. Реализация силы идёт
    // через RIR-дрифт и топ-сеты, а дропы/rest-pause в пик-неделю — мусорная
    // усталость перед тестом. Prep-недели (contestPhase/prepProtocol/peakWeek)
    // и taper-флаг — тоже без техник (протокол пика свят).
    const w: any = week;
    if (w.phase === 'peaking' || w.taper === true || w.deload === true) continue;
    if (w.contestPhase === 'taper' || w.contestPhase === 'peak_week' || w.peakWeek === true) continue;
    if (typeof w.prepProtocol === 'string' && !String(w.prepProtocol).startsWith('Пропущена')) continue;
    const weekPriority = schedule?.active ? specResForWeekSchedule(schedule, week.week).targets : priorityMuscles || [];
    const bicepsPriority = weekPriority.some((m) => (WEAK_TO_MUSCLE[m] || m) === 'biceps');
    for (const session of week.sessions) {
      let techniquesInSession = 0;
      const maxPerSession = normLvl === 'enhanced' ? 3 : normLvl === 'advanced' ? 3 : 2;
      for (const ex of session.exercises) {
        if (techniquesInSession >= maxPerSession) break;
        // Только accessory/памп упражнения получают intensity technique
        if (ex.role !== 'accessory') continue;
        if (ex.character !== 'памп') continue;
        // Не перезаписывать если уже есть technique
        if (ex.workSets?.some((ws) => ws.technique)) continue;
        const name = (ex.exerciseName || ex.name || '').toLowerCase();
        let technique: string | undefined;
        // Cable fly / сведение → dropset
        if (/кроссовер|crossover|сведение|fly|пек.?дек|бабоч/i.test(name)) {
          technique = 'dropset';
        }
        // Leg extension → myo_rep (соло-инсулин: пропуск — rest-pause протокол)
        else if (/разгибан.*ног|leg.?extension/i.test(name)) {
          if (!allowFailureTechniques) continue;
          technique = 'myo_rep';
        }
        // Biceps curl → rest_pause (или 21s при специализации бицепса).
        // Соло-инсулин: rest_pause запрещён (отказ без базы) — пропускаем.
        else if (/сгибан.*бицепс|curl|подъём.*бицепс|подъем.*бицепс/i.test(name) && !/молот|hammer/i.test(name)) {
          if (!allowFailureTechniques) continue;
          technique = bicepsPriority ? 'twenty_ones' : 'rest_pause';
        }
        // Triceps pushdown → dropset
        else if (/разгибан.*рук|разгибан.*блок|pushdown|трицепс.*блок/i.test(name)) {
          technique = 'dropset';
        }
        // Lateral raise → rest_pause (соло-инсулин: пропуск, см. выше)
        else if (/махи|lateral.?raise|отведен.*рук/i.test(name)) {
          if (!allowFailureTechniques) continue;
          technique = 'rest_pause';
        }
        // Leg curl → dropset
        else if (/сгибан.*ног|leg.?curl/i.test(name)) {
          technique = 'dropset';
        }
        if (technique && ex.workSets && ex.workSets.length > 0) {
          // M-3: сверка с данными. twenty_ones — техника специализации бицепса из
          // другого файла, поэтому она разрешена по смыслу (не в INTENSITY_TECHNIQUES).
          let finalTech = technique;
          if (finalTech !== 'twenty_ones' && !allowedTechs.has(finalTech)) {
            finalTech = (levelFallback[finalTech] || []).find((t) => allowedTechs.has(t)) || '';
            if (!finalTech) continue; // уровень не разрешает ни технику, ни замену — честно пропускаем
          }
          // Назначить технику на последний сет
          const lastSet = ex.workSets[ex.workSets.length - 1];
          lastSet.technique = finalTech;
          techniquesInSession++;
          // Добавить комментарий — с причиной, а не только названием (M-3).
          const techNames: Record<string, string> = {
            dropset: 'Дроп-сет',
            rest_pause: 'Rest-pause',
            myo_rep: 'Myo-reps',
            twenty_ones: '21s (7-7-7)',
            mechanical_drop: 'Механический дроп',
            slow_eccentric: 'Медленный эксцентрик',
          };
          const why = whyOf(finalTech);
          ex.comment =
            (ex.comment || '') +
            ` | 💥 ${techNames[finalTech] || finalTech} на последнем подходе${why ? ` (почему: ${why})` : ''}.`;
        }
      }
    }
  }
}
