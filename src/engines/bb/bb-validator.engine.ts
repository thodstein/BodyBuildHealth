import type { BBPlan, BBSession } from './bb-builder.engine';
import { trueMuscleOf } from '../movement-pattern';
import { normalizeEquipmentIds } from './bb-equipment';
import { ruAdjCount, ruCount, RU_ADJ_WORKING, RU_APPROACHES, RU_EXERCISES, RU_SETS } from '../ru-plural';
import { estimateBBSessionCost, estimateSessionTimeWithSupersets } from './bb-fatigue.engine';
import {
  aggregateBBVolume,
  aggregateFractionalVolume,
  PUOS_SESSION_FRACTIONAL,
  BB_MRV_TOLERANCE,
  sessionLimitsFor as centralizedSessionLimits,
} from './bb-volume.engine';
import { getVolumeLandmarks } from '../volume-landmarks.engine';
import { isAxialLoadExercise } from '../exercise-selector.engine';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { TAG_MUSCLES } from './bb-day-types';
import { isCompoundEx, type SessionMethodology } from './bb-session-order.engine';
import { MUSCLE_LABEL_RU } from '../volume-landmarks.engine';

export interface BBPlanValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  week?: number;
  session?: number;
  exercise?: string;
}

export interface BBPlanValidationResult {
  valid: boolean;
  issues: BBPlanValidationIssue[];
}

// Волна-2.6: канон допуска живёт в bb-volume.engine (один источник для
// валидатора, cap-adjust, MRV-трима и сессионных потолков) — ре-экспорт для
// существующих импортёров (тесты/финализатор).
export { BB_MRV_TOLERANCE };

export interface BBPlanValidationOptions {
  level?: string;
  mrvMultiplier?: number;
  equipment?: string[];
  excludedExercises?: string[];
  excludedMuscles?: string[];
  avoidAxialLoad?: boolean;
  checkOrder?: boolean;
  methodology?: SessionMethodology;
  /** Опыт в годах — для enhanced-лимитов сессии (40/15 вместо 24/10; на курсе 44/14 → 52–60/15–16). */
  trainingYears?: number;
  patternId?: string;
  splitId?: string;
  /**
   * Цели специализации/слабые группы (аудит 2026-09): позволяют не выдавать
   * «исправь дисбаланс» там, где перекос создан сознательным акцентом блока,
   * и не считать overflow цели дефектом.
   */
  specializationTargets?: string[];
  /**
   * Аудит 2026-09 (0.3): контекст, влияющий на капы сессии. До правки
   * валидатор вызывал `sessionLimitsFor` только с `{level, trainingYears,
   * patternId}`, из-за чего план на курсе / в высокообъёмном режиме
   * проверялся по дефолтным 24 сетам / 10 упражнениям и получал ложные
   * `session_working_set_cap` / `session_exercise_cap` там, где билдер
   * применял кап 36/40/44. Теперь вход тот же, что у
   * `bb-volume.sessionLimitsFor`.
   */
  onCourse?: boolean;
  peds?: string[];
  courseIntensity?: string;
  trainingVolumeMode?: 'standard' | 'high';
  /** Плотность дня (число групп) — второй аргумент `sessionLimitsFor`. */
  sessionGroups?: number;
  /**
   * ЯВНЫЕ капы, применённые сборщиком. Приоритетнее любых вычисленных:
   * валидатор обязан проверять план по тем же числам, по которым его
   * реально резал финализатор, иначе он гарантирует то, чего не проверял.
   * Прокидываются из BBFinalizeOptions.maxWorkingSets/maxExercises.
   */
  maxWorkingSets?: number;
  maxExercises?: number;
  /** P1-4 (2026-12-21): пользовательский бюджет времени сессии (мин). Если задан —
   *  предупреждение `session_duration` считается от него, а не от жёстких 100 мин. */
  maxSessionMinutes?: number;
}

/** Целевые эвристические лимиты сессии: natural 24/10, enhanced 40/15 (3+ лет).
 *  Фактические капы делегируются в централизованный sessionLimitsFor (bb-volume):
 *  на курсе 44/14 → 52–60/15–16, и валидатор обязан проверять по ним. 60/18 — ВНЕ
 *  доказанного диапазона (ACSM 2026, PMID 41843416: ≥10 сетов/нед — уже стимул;
 *  >24 сетов/нед — экстраполяция). */
/**
 * Резолв упражнения в каталог для equipment-проверок (единый источник:
 * валидатор + pplPushAllowed финализатора обязаны резолвить одинаково,
 * иначе гард пропустит то, что зафлагает валидатор, и наоборот).
 * Возвращает запись каталога или undefined (неизвестно).
 */
export function resolveExerciseCatalogEntry(name: string, exerciseName?: string): any {
  let catalog: any = EXERCISE_CATALOG.find((item) => item.name === name || item.id === exerciseName);
  // Попытка резолва коротких имён циклов ("Разгибания на блоке" → "Разгибания на трицепс в верхнем блоке"):
  // EXERCISE_ALIAS_MAP + нечёткий поиск по токенам, чтобы не сыпать equipment_unknown_exercise.
  if (!catalog) {
    const lower = String(name || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .trim();
    const aliasShortMap: Record<string, string> = {
      'разгибания на блоке': 'tricep_cable',
      'разгибания рук на блоке': 'tricep_cable',
      'разгибания на блоке канат': 'rope_pushdown',
      'разгибания рук на блоке (канат)': 'rope_pushdown',
      // Легаси-план/импорт с единственным числом («Разгибание рук на блоке
      // (канат)» — так писал PPL-добор до итерации N): имя есть в старых
      // сохранённых планах, поэтому резолвим его так же, как множественное.
      'разгибание рук на блоке (канат)': 'rope_pushdown',
      'сгибания на блоке': 'cable_curl',
      'сгибания рук на блоке': 'cable_curl',
      'сгибания на блоке (бицепс)': 'cable_curl',
      'сгибание рук на блоке (бицепс)': 'cable_curl',
      'тяга верхнего блока': 'pulldown',
      'тяга гантели в наклоне': 'row_db',
      'тяга штанги в наклоне': 'row_bar',
    };
    const aliasId = aliasShortMap[lower] || null;
    if (aliasId) catalog = EXERCISE_CATALOG.find((item) => item.id === aliasId);
    if (!catalog) {
      // фолбэк: подстрока по ключевым токенам (разгибан+блок → трицепс, сгибан+блок → бицепс)
      if (/разгибан/i.test(name) && /блок/i.test(name)) {
        catalog = EXERCISE_CATALOG.find((item) => item.id === 'tricep_cable');
      } else if (/сгибан/i.test(name) && /блок/i.test(name)) {
        catalog = EXERCISE_CATALOG.find((item) => item.id === 'cable_curl');
      }
    }
  }
  return catalog;
}

export function sessionLimitsFor(options: BBPlanValidationOptions): { maxExercises: number; maxWorkingSets: number } {
  // Аудит 2026-09 (0.3): явные капы сборщика — приоритетнее вычисленных.
  // Иначе валидатор проверял бы план по другим числам, чем те, по которым
  // его резал финализатор (см. BBPlanValidationOptions.maxWorkingSets).
  if (Number.isFinite(options.maxExercises) && Number.isFinite(options.maxWorkingSets)) {
    return { maxExercises: options.maxExercises as number, maxWorkingSets: options.maxWorkingSets as number };
  }
  const splitId = (options as any).patternId || (options as any).splitId || '';
  const l = centralizedSessionLimits(
    {
      level: options.level,
      trainingYears: options.trainingYears,
      onCourse: options.onCourse,
      peds: options.peds,
      courseIntensity: options.courseIntensity,
      trainingVolumeMode: options.trainingVolumeMode,
      volumeGoal: (options as any).volumeGoal,
      // patternId/splitId едем и во вход (канон читает оба варианта) и в split.
      patternId: splitId,
      splitId,
    } as any,
    { id: splitId, sessionGroups: options.sessionGroups } as any,
  );
  return {
    maxExercises: options.maxExercises ?? l.maxExercises,
    maxWorkingSets: options.maxWorkingSets ?? l.maxWorkingSets,
  };
}

/** Синхронизирует агрегированное число sets с фактическими рабочими сетами. */
export function syncBBPlanSetShape(plan: BBPlan): BBPlan {
  if (!plan || !Array.isArray((plan as any).weeks)) return plan;
  for (const week of plan.weeks) {
    if (!week || !Array.isArray((week as any).sessions)) continue;
    for (const session of week.sessions) {
      if (!session || !Array.isArray((session as any).exercises)) continue;
      for (const exercise of session.exercises) {
        if (!exercise) continue;
        // F0 guard: NaN sets → 0 (капы freeze, только защита от NaN)
        const rawSets = Number(exercise.sets);
        const rounded = Number.isFinite(rawSets) ? Math.max(0, Math.round(rawSets)) : 0;
        exercise.sets = rounded;
        const current = Array.isArray(exercise.workSets) ? exercise.workSets : [];
        if (current.length > rounded) {
          exercise.workSets = current.slice(0, rounded);
        } else if (current.length < rounded) {
          const template = current[current.length - 1] || {
            reps: exercise.repsRange?.[0] || 8,
            rir: exercise.rir ?? 2,
            weight: 0,
          };
          exercise.workSets = [
            ...current,
            ...Array.from({ length: rounded - current.length }, () => ({ ...template })),
          ];
        }
      }
    }
  }
  return plan;
}

function validateSession(
  session: BBSession,
  week: number,
  sessionIndex: number,
  options: BBPlanValidationOptions = {},
): BBPlanValidationIssue[] {
  const issues: BBPlanValidationIssue[] = [];
  if (!session || !Array.isArray((session as any).exercises)) {
    issues.push({
      level: 'error',
      code: 'malformed_session',
      message: 'Сессия без массива упражнений — план повреждён.',
      week,
      session: sessionIndex,
    });
    return issues;
  }
  // Разминочное упражнение не входит в лимит рабочих упражнений; optional-добивки
  // («при наличии сил») тоже вне капа сессии.
  const exercises = session.exercises.filter(Boolean);
  const workingCount = exercises.filter(
    (exercise) => !(exercise as any).warmupActivator && !(exercise as any).optional,
  ).length;
  const { maxExercises } = sessionLimitsFor(options);
  if (workingCount > maxExercises) {
    issues.push({
      level: 'error',
      code: 'session_exercise_cap',
      message: `Сессия содержит ${ruAdjCount(workingCount, RU_ADJ_WORKING, RU_EXERCISES)} (максимум ${maxExercises}).`,
      week,
      session: sessionIndex,
    });
  }
  const cost = estimateBBSessionCost({ ...session, exercises } as BBSession);
  const ssTime = estimateSessionTimeWithSupersets({ ...session, exercises } as BBSession);
  const effectiveTimeSec = ssTime.pairs > 0 ? ssTime.supersetSeconds : cost.timeSeconds;
  if (options.checkOrder) {
    const primaryIndex = exercises.findIndex((exercise) => exercise.role === 'primary');
    if (primaryIndex >= 0) {
      const primary = exercises[primaryIndex];
      if (options.methodology !== 'pre_exhaust' && !isCompoundEx(primary)) {
        issues.push({
          level: 'warning',
          code: 'primary_not_compound',
          message: `${primary.name}: primary упражнение не является compound.`,
          week,
          session: sessionIndex,
          exercise: primary.name,
        });
      }
      const allowAccessoryBeforePrimary =
        options.methodology === 'pre_exhaust' ||
        options.methodology === 'mountain_dog' ||
        options.methodology === 'fst7' ||
        options.methodology === 'hyperemia';
      if (
        !allowAccessoryBeforePrimary &&
        exercises
          .slice(0, primaryIndex)
          .some((exercise) => !(exercise as any).warmupActivator && exercise.role !== 'primary')
      ) {
        issues.push({
          level: 'warning',
          code: 'order_primary_after_accessory',
          message: `Primary упражнение ${primary.name} стоит после accessory в сессии.`,
          week,
          session: sessionIndex,
          exercise: primary.name,
        });
      }
    }
  }
  const durationLimitMin =
    Number.isFinite(Number(options.maxSessionMinutes)) && Number(options.maxSessionMinutes) > 0
      ? Number(options.maxSessionMinutes)
      : 100;
  if (effectiveTimeSec > durationLimitMin * 60) {
    issues.push({
      level: 'warning',
      code: 'session_duration',
      message: `Расчётная длительность сессии около ${Math.round(effectiveTimeSec / 60)} мин (лимит ${durationLimitMin} мин).`,
      week,
      session: sessionIndex,
    });
  }
  if (cost.axial > 12) {
    issues.push({
      level: 'warning',
      code: 'axial_fatigue',
      message: `Высокая осевая усталость: ${cost.axial.toFixed(1)} условных единиц.`,
      week,
      session: sessionIndex,
    });
  }
  for (const exercise of exercises) {
    const sets = exercise.workSets?.length || 0;
    if (sets !== exercise.sets) {
      issues.push({
        level: 'error',
        code: 'sets_mismatch',
        message: `${exercise.name}: sets=${exercise.sets}, workSets=${sets}.`,
        week,
        session: sessionIndex,
        exercise: exercise.name,
      });
    }
    const isIntentionalSingleSet = Boolean(
      (exercise as any).techniqueTag === 'widowmaker' ||
      (exercise as any).schemeId === 'dc_rp' ||
      /widowmaker|dc.?rp|rest.?pause|hit.?heavy.?duty/i.test(String(exercise.comment || '')),
    );
    if (sets > 0 && sets < 2 && !isIntentionalSingleSet) {
      issues.push({
        level: 'warning',
        code: 'single_work_set',
        message: `${exercise.name}: только ${sets} рабочий сет.`,
        week,
        session: sessionIndex,
        exercise: exercise.name,
      });
    }
    // Аудит 2026-11: атрибуция должна идти по ПОЛНОЙ каталожной записи (group/
    // movementPattern/targetMuscle). Раньше передавался только {name, muscle} —
    // без group `derivePattern` ловил общий regex «жим» и отдавал chest для
    // Арнольд-жима (плечи), JM-жима и отжиманий от скамьи (трицепс) →
    // ложные muscle_attribution в каждом плане.
    const attributionCat: any = resolveExerciseCatalogEntry(exercise.name, exercise.exerciseName);
    const canonical = attributionCat
      ? trueMuscleOf(attributionCat)
      : trueMuscleOf({ name: exercise.name, muscle: exercise.muscle } as any);
    // Каталог определяет «основную» мышцу compound-движения; для изоляций
    // (французский жим, махи, разгибания на блоке) target-мышца из плана
    // точнее. Не выдаём false-positive предупреждения для изоляций.
    const name = (exercise.name || '').toLowerCase();
    const isIsolation =
      /сгибан|разгибан|мах|raise|fly|развод|француз|french|curl|extension|kickback|шраг|кроссовер|pushdown|скручив|crunch|подъём|подъем|сведен/i.test(
        name,
      );
    if (
      canonical &&
      canonical !== exercise.muscle &&
      !(canonical === 'shoulders' && /^delt_/.test(exercise.muscle)) &&
      !isIsolation
    ) {
      issues.push({
        level: 'warning',
        code: 'muscle_attribution',
        message: `${exercise.name}: muscle=${exercise.muscle}, каталог определяет ${canonical}.`,
        week,
        session: sessionIndex,
        exercise: exercise.name,
      });
    }
    if (
      Array.isArray(exercise.workSets) &&
      exercise.workSets.some(
        (ws) =>
          !ws ||
          !Number.isFinite(ws.weight) ||
          !Number.isFinite(ws.reps) ||
          !Number.isFinite(ws.rir) ||
          ws.weight < 0 ||
          ws.reps <= 0 ||
          ws.rir < 0 ||
          ws.rir > 5,
      )
    ) {
      issues.push({
        level: 'error',
        code: 'invalid_work_set',
        message: `${exercise.name}: некорректные weight/reps/RIR.`,
        week,
        session: sessionIndex,
        exercise: exercise.name,
      });
    }
    const catForChecks: any = resolveExerciseCatalogEntry(exercise.name, exercise.exerciseName);
    if (
      options.excludedExercises?.includes(exercise.name) ||
      options.excludedExercises?.includes(exercise.exerciseName || '') ||
      (catForChecks?.id && options.excludedExercises?.includes(catForChecks.id))
    ) {
      issues.push({
        level: 'error',
        code: 'excluded_exercise_present',
        message: `${exercise.name}: упражнение находится в excludedExercises.`,
        week,
        session: sessionIndex,
        exercise: exercise.name,
      });
    }
    const rawExcl = (options.excludedMuscles || []).map((x) => String(x || '').toLowerCase());
    const exMKey = String(exercise.muscle || '').toLowerCase();
    const isSessionMuscleExcluded =
      rawExcl.includes(exMKey) ||
      (/^delt_|^traps$/.test(exMKey) && rawExcl.includes('shoulders')) ||
      (['quads', 'hamstrings', 'glutes', 'calves'].includes(exMKey) &&
        (rawExcl.includes('legs') || rawExcl.includes('lower'))) ||
      (['biceps', 'triceps', 'forearms'].includes(exMKey) && rawExcl.includes('arms'));
    if (isSessionMuscleExcluded) {
      issues.push({
        level: 'error',
        code: 'excluded_muscle_present',
        message: `${exercise.name}: мышца ${exercise.muscle} исключена ограничениями.`,
        week,
        session: sessionIndex,
        exercise: exercise.name,
      });
    }
    if (
      options.avoidAxialLoad &&
      isAxialLoadExercise({ name: exercise.name, id: catForChecks?.id || exercise.exerciseName } as any)
    ) {
      issues.push({
        level: 'error',
        code: 'axial_restriction_violation',
        message: `${exercise.name}: осевая нагрузка запрещена.`,
        week,
        session: sessionIndex,
        exercise: exercise.name,
      });
    }
    if (options.equipment?.length) {
      // Резолв через общий хелпер (паритет с pplPushAllowed в финализаторе).
      const catalog: any = catForChecks;
      const rawEquipment = catalog?.equipment;
      const equipment = Array.isArray(rawEquipment)
        ? rawEquipment.map(String)
        : rawEquipment
          ? [String(rawEquipment)]
          : [];
      const syntheticMuscleName = new Set([
        'chest',
        'back',
        'shoulders',
        'quads',
        'hamstrings',
        'glutes',
        'calves',
        'biceps',
        'triceps',
        'forearms',
        'abs',
        'traps',
        'arms',
        'legs',
        'core',
        'lower_back',
      ]).has(exercise.name.toLowerCase());
      const normOptEq = normalizeEquipmentIds(options.equipment!);
      if (!catalog && !syntheticMuscleName) {
        issues.push({
          level: 'error',
          code: 'equipment_unknown_exercise',
          message: `${exercise.name}: упражнение отсутствует в каталоге, оборудование невозможно подтвердить.`,
          week,
          session: sessionIndex,
          exercise: exercise.name,
        });
      } else if (
        catalog &&
        equipment.length > 0 &&
        !equipment.includes('bodyweight') &&
        !equipment.some((item) => normOptEq.includes(item))
      ) {
        issues.push({
          level: 'error',
          code: 'equipment_restriction_violation',
          message: `${exercise.name}: оборудование не входит в доступный список.`,
          week,
          session: sessionIndex,
          exercise: exercise.name,
        });
      }
    }
  }
  return issues;
}

export function validateBBPlan(plan: BBPlan, options: BBPlanValidationOptions = {}): BBPlanValidationResult {
  // Malformed/imported plans must produce an issue, not a TypeError
  // (`reading 'length' / 'some' of undefined` in UI revalidate).
  if (!plan || !Array.isArray((plan as any).weeks)) {
    return {
      valid: false,
      issues: [{ level: 'error', code: 'empty_plan', message: 'План не содержит массива недель.' }],
    };
  }
  const resolvedOptions = {
    ...options,
    patternId: (options as any).patternId || (options as any).splitId || (plan as any).pattern?.id,
    volumeGoal: (options as any).volumeGoal ?? (plan as any)?.volumeGoal ?? (plan as any)?.inputSnapshot?.volumeGoal,
    maxSessionMinutes:
      (options as any).maxSessionMinutes ??
      (plan as any)?.maxSessionMinutes ??
      (plan as any)?.inputSnapshot?.maxSessionMinutes,
  } as BBPlanValidationOptions;
  const issues: BBPlanValidationIssue[] = [];
  if (!plan.weeks.length) issues.push({ level: 'error', code: 'empty_plan', message: 'План не содержит недель.' });
  // P1-1 (аудит 2026-11): повреждённые/импортированные недели и сессии не должны
  // давать TypeError — валидатор обязан вернуть issue (как `malformed_session`),
  // а не уронивший UI revalidate. Раньше `s.exercises.flatMap` в deload-ветке
  // падал на сессии без `exercises`.
  const sessionsOf = (w: any): any[] => (Array.isArray(w?.sessions) ? w.sessions.filter(Boolean) : []);
  const exercisesOf = (s: any): any[] => (Array.isArray(s?.exercises) ? s.exercises.filter(Boolean) : []);
  // P1-3 (аудит 2026-11): план без единого рабочего подхода — дефект генерации
  // (пул опустел после ограничений) или импорт «скелета», а не идеальный план.
  // Раньше такой план получал `valid: true` и 95/100 «🟢 Профессионально».
  // Агрегат `weeklyVolume` учитываем отдельно: план-производная (например,
  // собранная из другой структуры) может описывать объём сводкой без сессий.
  if (plan.weeks.length > 0) {
    const totalWorkingSets = plan.weeks.reduce(
      (sum, week: any) =>
        sum +
        sessionsOf(week).reduce(
          (sessionSum, session: any) =>
            sessionSum +
            exercisesOf(session)
              .filter((e: any) => !e.warmupActivator && !e.optional)
              .reduce((a: number, e: any) => a + (Number(e.sets) || 0), 0),
          0,
        ),
      0,
    );
    const weeklyVolumeSets = Object.values(
      ((plan as any).weeklyVolume || {}) as Record<string, Record<string, any>>,
    ).reduce(
      (sum: number, byMuscle: any) =>
        sum +
        Object.values(byMuscle || {}).reduce(
          (a: number, v: any) => a + Math.max(Number(v?.directSets) || 0, Number(v?.effectiveSets) || 0),
          0,
        ),
      0,
    );
    if (totalWorkingSets === 0 && weeklyVolumeSets === 0) {
      issues.push({
        level: 'error',
        code: 'no_working_sets',
        message:
          'План не содержит ни одного рабочего подхода — проверьте ограничения (оборудование, травмы, уровень) и пересоберите план.',
      });
    }
  }
  plan.weeks.forEach((week, wi) => {
    if (!week || !Array.isArray((week as any).sessions)) return;
    week.sessions.forEach((session, si) => {
      const sessionIssues = validateSession(session, week.week || wi + 1, si + 1, resolvedOptions);
      issues.push(...sessionIssues);
      if (sessionIssues.some((i) => i.code === 'malformed_session')) return;
      const exercises = session.exercises.filter(Boolean);
      const allowedMuscles = TAG_MUSCLES[session.sessionTag || ''];
      if (allowedMuscles?.length)
        for (const exercise of exercises) {
          const catEntry = resolveExerciseCatalogEntry(exercise.name, exercise.exerciseName);
          const canonical =
            (catEntry
              ? trueMuscleOf(catEntry)
              : trueMuscleOf({ name: exercise.name, muscle: exercise.muscle } as any)) || exercise.muscle;
          const allowed =
            allowedMuscles.includes(canonical) ||
            (canonical === 'shoulders' && allowedMuscles.some((muscle) => /^delt_/.test(muscle))) ||
            // Ф1.1 (CYCLE-SYSTEM-FULL-AUDIT): малые мышцы-финишёры (пресс/икры/
            // предплечья/трапы) легитимны в ЛЮБОЙ день (добивка конца сессии) —
            // иначе «планка на Legs», «запястья на Pull», «молотки на FullBody»
            // давали ×1000 шума session_muscle_leak на cycle-матрице.
            ['abs', 'calves', 'forearms', 'traps'].includes(canonical) ||
            // Композитные ключи: arms (biceps+triceps), legs (все мышцы ног).
            (['biceps', 'triceps'].includes(canonical) && allowedMuscles.includes('arms')) ||
            (['quads', 'hamstrings', 'glutes', 'calves'].includes(canonical) && allowedMuscles.includes('legs'));
          // coverageFill: ноги/quads, добавленные гарантией покрытия в сплит без
          // соответствующего дня (glute-сплиты, push/pull без ног), — намеренная
          // добивка, а не случайная «утечка мышцы» (аудит 2026-11).
          if (!allowed && !(exercise as any).coverageFill)
            issues.push({
              level: 'warning',
              code: 'session_muscle_leak',
              message: `${exercise.name}: мышца ${canonical} не соответствует тегу дня ${session.sessionTag}.`,
              week: week.week || wi + 1,
              session: si + 1,
              exercise: exercise.name,
            });
        }
      const sessionSets = exercises
        .filter((exercise) => !(exercise as any).warmupActivator && !(exercise as any).optional)
        .reduce((sum, exercise) => sum + (Number.isFinite(Number(exercise.sets)) ? Number(exercise.sets) : 0), 0);
      const { maxWorkingSets } = sessionLimitsFor(resolvedOptions);
      if (sessionSets > maxWorkingSets) {
        // Волна-2.9 (симметрия валидатора): перебор сетов — hard для новичка
        // (натуральный кап 24/10 — это гарантия присутствия и восстановления),
        // warning для intermediate+ (там кап — ориентир, а не обрыв).
        const severe = (resolvedOptions.level || '').toLowerCase() === 'beginner';
        issues.push({
          level: severe ? 'error' : 'warning',
          code: 'session_working_set_cap',
          message: `Сессия содержит ${ruAdjCount(sessionSets, RU_ADJ_WORKING, RU_SETS)}; target/session cap равен ${maxWorkingSets}.`,
          week: week.week || wi + 1,
          session: si + 1,
        });
      }
      // Волна-2.8 (PUOS, Remmert 2025): fractional-объём на мышцу за сессию > 11 —
      // точка неотличимости по гипертрофии; не error — предупреждение о diminishing
      // returns и рекомендация распределить на 2+ сессии (только при известном уровне).
      if (resolvedOptions.level) {
        const frac = aggregateFractionalVolume([{ ...session, exercises } as BBSession]);
        for (const [muscle, fractional] of Object.entries(frac)) {
          if (fractional > PUOS_SESSION_FRACTIONAL + 0.001) {
            const label = MUSCLE_LABEL_RU[muscle] || muscle;
            issues.push({
              level: 'warning',
              code: 'session_volume_puos',
              message: `${label}: ${Math.round(fractional * 10) / 10} fractional сетов за сессию > ${PUOS_SESSION_FRACTIONAL} — diminishing returns (Remmert 2025); распределите на 2+ сессии.`,
              week: week.week || wi + 1,
              session: si + 1,
            });
          }
        }
      }
    });
  });
  for (let index = 1; index < plan.weeks.length; index++) {
    const week = plan.weeks[index] as any;
    const previous = plan.weeks[index - 1] as any;
    if (!week || !previous) continue;
    const phase = String(week.phase || '').toLowerCase();
    if (phase !== 'deload' && phase !== 'transition' && !week.deload) continue;
    const setsOf = (sessions: any[]) =>
      (Array.isArray(sessions) ? sessions : []).reduce(
        (sum: number, s: any) => sum + exercisesOf(s).reduce((a: number, e: any) => a + (Number(e?.sets) || 0), 0),
        0,
      );
    const currentSets = setsOf(week.sessions);
    const previousSets = setsOf(previous.sessions);
    // Ф1.1 (CYCLE-SYSTEM-FULL-AUDIT): pump-семантика делода — сеты сохраняются,
    // но вес ×0.55 и RIR 4 (DELOAD_PROTOCOLS.pump). Делод, снизивший НАГРУЗКУ
    // (средний вес рабочих ≤ 0.8× предыдущей недели при RIR ≥ 3), валиден и
    // без срезки объёма — срезка была только один из двух каналов разгрузки.
    const meanWeightOf = (w: any): number => {
      const ws = sessionsOf(w)
        .flatMap((s: any) =>
          exercisesOf(s).flatMap((e: any) =>
            (Array.isArray(e?.workSets) ? e.workSets : []).map((x: any) => Number(x?.weight) || 0),
          ),
        )
        .filter((x: number) => x > 0);
      return ws.length ? ws.reduce((a: number, b: number) => a + b, 0) / ws.length : 0;
    };
    const minRirOf = (w: any): number => {
      const rirs = sessionsOf(w)
        .flatMap((s: any) => exercisesOf(s).map((e: any) => e?.rir))
        .filter((x: any) => Number.isFinite(x));
      return rirs.length ? Math.min(...rirs) : 99;
    };
    const effortDeload =
      previousSets > 0 &&
      meanWeightOf(week) > 0 &&
      meanWeightOf(week) <= meanWeightOf(previous) * 0.8 &&
      minRirOf(week) >= 3;
    if (currentSets > Math.ceil(previousSets * 0.75) && !effortDeload) {
      issues.push({
        level: 'warning',
        code: 'deload_volume_not_reduced',
        message: `Неделя ${week.week}: deload объём ${currentSets} не снижен относительно ${previousSets}.`,
      });
    }
    const rirValues = sessionsOf(week).flatMap((session: any) =>
      exercisesOf(session)
        .filter((exercise: any) => !(exercise as any).warmupActivator)
        .map((exercise: any) => Number(exercise?.rir))
        .filter((r: number) => Number.isFinite(r)),
    );
    if (rirValues.length > 0 && Math.min(...rirValues) < 3) {
      issues.push({
        level: 'warning',
        code: 'deload_rir_too_low',
        message: `Неделя ${week.week}: deload содержит RIR ниже 3.`,
      });
    }
  }
  // Тейпер: объём должен не расти ВНУТРИ серии тейпера. Аудит 2026-09 (0.6):
  // старая проверка сравнивала каждую неделю тейпера только с НЕПОСРЕДСТВЕННО
  // предыдущей, а перед первой неделей тейпера почти всегда стоит делод — он
  // заведомо самая лёгкая неделя мезоцикла, поэтому «тейпер вырос»
  // срабатывало в 192/192 планах, хотя сам тейпер был строго монотонно
  // убывающим (проверено пробой: 186→172→166 при делоде 92 перед ним).
  // Теперь база — последняя рабочая неделя ДО начала серии тейпера (делоды
  // пропускаются: тейпер по построению стартует выше делода), а внутри серии
  // каждая неделя сравнивается с предыдущей (монотонность серии).
  const taperFlags = plan.weeks.map((week: any) => {
    const phase = String(week?.phase || '').toLowerCase();
    return Boolean(week?.taper) || /taper|тапер/i.test(String(week?.rationale || '')) || phase === 'peaking';
  });
  const deloadFlags = plan.weeks.map((week: any) => {
    const phase = String(week?.phase || '').toLowerCase();
    return phase === 'deload' || phase === 'transition' || Boolean((week as any)?.deload);
  });
  if (plan.weeks.length > 4) {
    // Ф1.1: короткие embed-блоки (2-4 недели, спец-вливания) — их «peak» это
    // бласт-неделя, объём в ней растёт по построению; правило тапера
    // (снижение к старту) относится к полным мезоциклам.
    const setsOfWeek = plan.weeks.map((week: any) =>
      sessionsOf(week).reduce(
        (sum: number, session: any) =>
          sum + exercisesOf(session).reduce((s: number, exercise: any) => s + (Number(exercise.sets) || 0), 0),
        0,
      ),
    );
    for (let index = 1; index < plan.weeks.length; index++) {
      if (!taperFlags[index]) continue;
      const previousInRun = taperFlags[index - 1];
      let baselineIndex = index - 1;
      if (!previousInRun) {
        // Начало серии: идём назад до последней РАБОЧЕЙ недели (минуя делоды).
        baselineIndex = index - 1;
        while (baselineIndex >= 0 && (taperFlags[baselineIndex] || deloadFlags[baselineIndex])) baselineIndex--;
        if (baselineIndex < 0) continue; // весь план — тейпер/делод, сравнивать не с чем
      }
      const currentSets = setsOfWeek[index];
      const baselineSets = setsOfWeek[baselineIndex];
      if (currentSets > baselineSets) {
        const what = previousInRun
          ? `предыдущей неделей тейпера ${plan.weeks[baselineIndex].week}`
          : `базой тейпера (неделя ${plan.weeks[baselineIndex].week})`;
        issues.push({
          level: 'warning',
          code: 'taper_volume_increased',
          message: `Неделя ${plan.weeks[index].week}: taper/peak объём ${currentSets} выше ${what} ${baselineSets}.`,
        });
      }
    }
  }
  if (options.level && plan.weeks.length > 0) {
    const specTargets = new Set((options.specializationTargets || []).map((t) => String(t || '').toLowerCase()));
    for (const week of plan.weeks) {
      const volume = aggregateBBVolume(sessionsOf(week));
      for (const [muscle, values] of Object.entries(volume)) {
        // Фактический per-muscle MRV-кап после всех множителей (PED/recovery/
        // lab/стаж) имеет приоритет над landmarks.mrv — иначе enhanced-планы
        // получают ложные overflow (landmarks.mrv не учитывает стажевые бусты).
        // Допуск ×1.15 (паритет с plan-validator error-порогом): MRV — мягкий
        // ориентир, пограничные ±15% не флагаются (ложные «на грани» у natural).
        const isSpecTarget = specTargets.has(muscle) || (/^delt_/.test(muscle) && specTargets.has('shoulders'));
        const actualCap = plan.mrvByMuscle?.[muscle];
        const lm = getVolumeLandmarks(options.level, muscle);
        const cap = actualCap ?? (lm ? Math.round(lm.mrv * (options.mrvMultiplier ?? 1)) : 0);
        // Цель специализации: перебор к ней — не дефект (акцент блока), но
        // при >1.2× от капа всё равно предупреждаем честно.
        const tol = isSpecTarget ? 1.2 : BB_MRV_TOLERANCE;
        if (cap > 0 && values.effectiveSets > cap * tol) {
          const label = MUSCLE_LABEL_RU[muscle] || muscle;
          const suffix = isSpecTarget ? ' (цель акцента — проверьте восстановление)' : '';
          issues.push({
            level: 'warning',
            code: 'effective_mrv_overflow',
            message: `Неделя ${week.week}: ${label}: эффективных ${Math.round(values.effectiveSets * 10) / 10} > MRV ${cap}${suffix}.`,
            week: week.week,
            exercise: muscle,
          });
        }
      }
    }
  }
  // P1-1: частота <2×/нед для основных групп — предупреждение, но не приговор:
  // при равном объёме 1× допустим (Schoenfeld 2019, PMID 30558493); 2× — удобный дефолт.
  // P1-9 (план BB-FEMALE-POSTERIOR): частота 0×/нед major-мышцы — ERROR (мышца
  // вообще не тренируется: leg-гейт финализатора молчал — quads 0×/нед
  // выдавали «valid»). Исключённые травмой мышцы — не ошибка (так и задумано).
  const MAJOR_FOR_FREQ = new Set(['chest', 'back', 'quads', 'hamstrings', 'shoulders', 'glutes', 'biceps', 'triceps']);
  const excludedSet = new Set((options.excludedMuscles || []).map((m) => String(m || '').toLowerCase()));
  // Push/Pull-сплиты без ножных дней (push_pull_2) легитимно дают 0×/нед
  // на мышцах ног — ошибкой не считается (дизайн сплита, не дыра).
  const hasLegDay = (plan.weeks || []).some((w) =>
    (w.sessions || []).some((s) => /legs|lower|fullbody|ног/i.test(String((s as any).sessionTag || ''))),
  );
  const isExcluded = (muscle: string): boolean => {
    const key = String(muscle || '').toLowerCase();
    if (excludedSet.has(key)) return true;
    // Каноническое collapsing: delt_* → shoulders; композиты раскрываются
    // (legs → quads/hamstrings/glutes/calves, arms → biceps/triceps).
    if (/^delt_/.test(key) && excludedSet.has('shoulders')) return true;
    if (
      ['quads', 'hamstrings', 'glutes', 'calves'].includes(key) &&
      (excludedSet.has('legs') || excludedSet.has('lower'))
    )
      return true;
    if (['biceps', 'triceps', 'forearms'].includes(key) && excludedSet.has('arms')) return true;
    if (key === 'traps' && excludedSet.has('shoulders')) return true;
    return false;
  };
  const isLegMuscle = (key: string): boolean => ['quads', 'hamstrings', 'glutes', 'calves'].includes(key);
  if (plan.volumeTargets) {
    for (const [muscle, target] of Object.entries(plan.volumeTargets)) {
      if (isExcluded(muscle)) continue;
      if (isLegMuscle(muscle) && !hasLegDay) continue;
      if (MAJOR_FOR_FREQ.has(muscle) && target.frequency === 0) {
        issues.push({
          level: 'error',
          code: 'low_training_frequency',
          message: `${MUSCLE_LABEL_RU[muscle] || muscle}: частота 0×/нед — мышца не тренируется вовсе. Проверьте пул/оборудование/травмы.`,
          exercise: muscle,
        });
      } else if (MAJOR_FOR_FREQ.has(muscle) && target.frequency === 1) {
        issues.push({
          level: 'warning',
          code: 'low_training_frequency',
          message: `${MUSCLE_LABEL_RU[muscle] || muscle}: частота 1×/нед — допустимо при объёме ≤ MAV, но 2× удобнее распределяет объём (Schoenfeld 2019, PMID 30558493). Рассмотрите сплит с 2× частотой.`,
          exercise: muscle,
        });
      }
    }
  } else if (plan.muscleFrequency) {
    for (const [muscle, freq] of Object.entries(plan.muscleFrequency)) {
      if (isExcluded(muscle)) continue;
      if (isLegMuscle(muscle) && !hasLegDay) continue;
      if (MAJOR_FOR_FREQ.has(muscle) && freq === 0) {
        issues.push({
          level: 'error',
          code: 'low_training_frequency',
          message: `${muscle}: частота 0×/нед — мышца не тренируется вовсе.`,
          exercise: muscle,
        });
      } else if (MAJOR_FOR_FREQ.has(muscle) && freq === 1) {
        issues.push({
          level: 'warning',
          code: 'low_training_frequency',
          message: `${muscle}: частота 1×/нед — допустимо при объёме ≤ MAV; 2× удобнее распределяет объём (Schoenfeld 2019, PMID 30558493).`,
          exercise: muscle,
        });
      }
    }
  }
  // goal↔focus связка: strength_mass требует strength фокуса (иначе reps 10-15 вместо 6-10/3-6)
  const planGoal = (plan as any).goal as string | undefined;
  const planFocus = (plan as any).trainingFocus as string | undefined;
  if (planGoal === 'strength_mass' && planFocus && planFocus !== 'strength') {
    issues.push({
      level: 'warning',
      code: 'goal_focus_mismatch',
      message: `Цель strength_mass + фокус ${planFocus}: для силы нужны низкие повторы (6-10/3-6), смените фокус на «сила».`,
      exercise: 'trainingFocus',
    });
  }
  if (planGoal === 'cut' && planFocus === 'strength' && plan.weeks.length > 6) {
    issues.push({
      level: 'warning',
      code: 'goal_focus_mismatch',
      message: `Сушка + силовой фокус (низкие повторы) на ${plan.weeks.length} нед — риск потери мышц, предпочтителен hypertrophy фокус при дефиците.`,
      exercise: 'trainingFocus',
    });
  }
  if (plan.volumeTargets) {
    const computedWeeklyVolumeRows =
      !plan.weeklyVolume || Object.keys(plan.weeklyVolume).length === 0
        ? plan.weeks.map((w) => aggregateBBVolume(w.sessions || []))
        : Object.values(plan.weeklyVolume);
    for (const [muscle, target] of Object.entries(plan.volumeTargets)) {
      const weeklyVolumeRows = computedWeeklyVolumeRows;
      const peakVolume = weeklyVolumeRows.length
        ? Math.max(
            ...weeklyVolumeRows.map((week: any) => {
              if (muscle === 'shoulders') {
                return (
                  (week?.shoulders?.effectiveSets || 0) +
                  (week?.delt_front?.effectiveSets || 0) +
                  (week?.delt_mid?.effectiveSets || 0) +
                  (week?.delt_rear?.effectiveSets || 0)
                );
              }
              return week?.[muscle]?.effectiveSets || 0;
            }),
          )
        : 0;
      // Порог 70% MEV: дефициты 70-100% — пограничная точность распределения
      // (шум в rationale для лимитированных natural-сплитов); значимые <70%.
      // P1-9 (план BB-FEMALE-POSTERIOR): факт 0 при ненулевом таргете — ERROR
      // ТОЛЬКО для канонических major-мышц (валидатор пропускал «quads
      // target 8, факт 0» как warning). PRO/гранулярные ключи (delt_mid,
      // forearms, traps) легитимно живут с нулевым объёмом в минимальных
      // планах — факт 0 у них остаётся warning'ом.
      if (
        peakVolume <= 0 &&
        target.mev > 0 &&
        MAJOR_FOR_FREQ.has(muscle) &&
        !isExcluded(muscle) &&
        !(isLegMuscle(muscle) && !hasLegDay)
      ) {
        issues.push({
          level: 'error',
          code: 'target_volume_deficit',
          message: `${MUSCLE_LABEL_RU[muscle] || muscle}: эффективного объёма 0 при целевой MEV ${target.mev} — мышца не получает прямой/косвенной работы.`,
          exercise: muscle,
        });
      } else if (peakVolume < target.mev * 0.7 && !isExcluded(muscle) && !(isLegMuscle(muscle) && !hasLegDay)) {
        issues.push({
          level: 'warning',
          code: 'target_volume_deficit',
          message: `${MUSCLE_LABEL_RU[muscle] || muscle}: эффективных сетов ${Math.round(peakVolume * 10) / 10} ниже минимума MEV ${target.mev} (${Math.round((peakVolume / target.mev) * 100)}%); проверьте feeder/session cap или ограничения оборудования.`,
          exercise: muscle,
        });
      }
    }
  }
  return { valid: issues.every((issue) => issue.level !== 'error'), issues };
}

/**
 * PRO: конвертировать validation issues в actionable рекомендации.
 * Вместо "chest: volume 5 ниже MEV 8" → "Добавьте 3 сета на chest: жим гантелей лёжа в день 2".
 */
export function generateActionableRecommendations(
  plan: BBPlan,
  issues: BBPlanValidationIssue[],
): { priority: 'high' | 'medium' | 'low'; action: string; code: string }[] {
  const recs: { priority: 'high' | 'medium' | 'low'; action: string; code: string }[] = [];

  for (const issue of issues) {
    switch (issue.code) {
      case 'target_volume_deficit': {
        // 26.09.2026 (аудит): мышца берётся из issue.exercise (канон), а не из regex по
        // сообщению — прежний regex `([\w_]+):.*volume` ждал ASCII-ключ и англ. «volume»,
        // а прод-сообщение на русском («эффективных сетов 5.5 ниже минимума MEV 8»),
        // поэтому match всегда падал → рекомендаций не было → ниже срабатывал ложный
        // «✅ План сбалансирован». Числа извлекаются языко-независимо.
        const muscle = issue.exercise || (issue.message.match(/^([A-Za-z_]+):/)?.[1] ?? '');
        const ru = MUSCLE_LABEL_RU[muscle] || muscle || 'мышца';
        const mevM = issue.message.match(/MEV\s+([\d.]+)/);
        const nums = issue.message.match(/\d+(?:[.,]\d+)?/g) || [];
        const current = nums.length ? parseFloat((nums[0] || '0').replace(',', '.')) : 0;
        const mev = mevM ? parseFloat(mevM[1]) : 0;
        const deficit = Math.max(1, Math.ceil((mev > 0 ? mev : current + 1) - current));
        recs.push({
          priority: 'high',
          action: `Добавьте ${ruCount(deficit, RU_APPROACHES)} на «${ru}»: текущие эффективные ${current} < минимума MEV ${mev}. Включите фидер-сет (2-3 сета изоляции) или добавьте упражнение в ближайшую тренировку этой мышцы.`,
          code: issue.code,
        });
        break;
      }
      case 'effective_mrv_overflow': {
        const muscle = issue.exercise || (issue.message.match(/^([A-Za-z_]+):/)?.[1] ?? '');
        const ru = MUSCLE_LABEL_RU[muscle] || muscle || 'мышца';
        // Прод-сообщение: «Неделя 3: Спина: эффективных: 25 > MRV 20 …» — берём X и cap
        // из связки «X > MRV cap» (языко-независимо).
        const m = issue.message.match(/([\d.]+)\s*>\s*MRV\s+([\d.]+)/);
        const current = m ? parseFloat(m[1]) : 0;
        const mrv = m ? parseFloat(m[2]) : 0;
        const excess = Math.max(1, Math.ceil(current - mrv));
        if (m) {
          recs.push({
            priority: 'high',
            // 26.09.2026 было→стало: раньше здесь стояло «выше верхней границы MRV» + «риск
            // невосстановления», то есть MRV подавался как физический потолок. Это не так: РКИ
            // Camargo 2026 (PMID 42461790, +120 % объёма за 8 недель) не показало ухудшения
            // адаптации, а делод по Pancar 2026 (PMID 41730991) тоже не мешал. MRV — верх
            // РАБОЧЕГО ДИАПАЗОНА ОРИЕНТИРОВОЧНОЙ модели, выход за него = выход за модель,
            // а не доказанный вред.
            action:
              `Вне рабочего диапазона модели на «${ru}»: эффективные ${current} против верхней границы MRV ${mrv} (+${excess}). ` +
              `Это НЕ «потолок организма»: по РКИ (Camargo 2026, PMID 42461790) даже +120 % объёма не ухудшили адаптацию, ` +
              `поэтому решение ваше — снизить объём, если вы не довольны восстановлением, либо оставить. ` +
              `Если снижаете: уберите одно изолирующее или уменьшите сеты базы в неделе ${issue.week || ''}.`,
            code: issue.code,
          });
        }
        break;
      }
      case 'deload_volume_not_reduced': {
        recs.push({
          priority: 'medium',
          action: `Deload-неделя: снизьте объём на 25-40% (уберите 1-2 сета на упражнение, оставьте вес).`,
          code: issue.code,
        });
        break;
      }
      case 'deload_rir_too_low': {
        recs.push({
          priority: 'medium',
          action: `Deload-неделя: повысьте RIR до 3-4 (снижение интенсивности для восстановления).`,
          code: issue.code,
        });
        break;
      }
      case 'taper_volume_increased': {
        recs.push({
          priority: 'high',
          action: `Taper/peak: объём не должен расти. Уберите accessory, оставьте только primary compounds с низким объёмом.`,
          code: issue.code,
        });
        break;
      }
      case 'session_working_set_cap': {
        const capMatch = issue.message.match(/cap равен (\d+)/i);
        const capLabel = capMatch ? capMatch[1] : 'рекомендуемый потолок';
        recs.push({
          priority: 'medium',
          action: `Сессия превышает потолок рабочих сетов (${capLabel}): уберите 1-2 accessory упражнения или уменьшите сеты на изоляции.`,
          code: issue.code,
        });
        break;
      }
      case 'session_muscle_leak': {
        const ru = issue.exercise ? MUSCLE_LABEL_RU[issue.exercise] || issue.exercise : 'Упражнение';
        recs.push({
          priority: 'low',
          action: `«${ru}» не соответствует дню тренировки — упражнение поставлено в чужой день (утечка). Замените на движение целевой группы дня.`,
          code: issue.code,
        });
        break;
      }
      case 'low_training_frequency': {
        const ru = issue.exercise ? MUSCLE_LABEL_RU[issue.exercise] || issue.exercise : 'Мышца';
        const isZero = issue.level === 'error' || issue.message.includes('0×/нед');
        recs.push({
          priority: isZero ? 'high' : 'medium',
          action: isZero
            ? `«${ru}» имеет частоту 0×/нед — мышца не получает нагрузку. Проверьте ограничения оборудования/травмы или смените сплит.`
            : `«${ru}» тренируется 1× в неделю — мало для гипертрофии (Schoenfeld: 2× даёт +63% роста). Смените сплит на FullBody / Upper-Lower / PPL 4-6×, чтобы дать ≥2 стимула в неделю.`,
          code: issue.code,
        });
        break;
      }
      case 'goal_focus_mismatch': {
        recs.push({
          priority: 'medium',
          action: issue.message.toLowerCase().includes('сушка')
            ? 'Сушка + сила: смените фокус на hypertrophy/endurance для сохранения мышц в дефиците.'
            : 'strength_mass требует фокус «сила» (низкие повторы) — смените trainingFocus.',
          code: issue.code,
        });
        break;
      }
      default: {
        // 26.09.2026 (аудит): любой не разобранный warning/error даёт хотя бы общую
        // рекомендацию — иначе план с предупреждениями (sets_mismatch, equipment_*,
        // single_work_set и др.) получал ложный «✅ План сбалансирован».
        recs.push({
          priority: issue.level === 'error' ? 'high' : 'medium',
          action: issue.message || 'Проверьте план по этому замечанию.',
          code: issue.code,
        });
        break;
      }
    }
  }

  if (recs.length === 0 && !issues.some((issue) => issue.level === 'error')) {
    recs.push({
      priority: 'low',
      action: '✅ План сбалансирован: объём в пределах MEV-MRV, делод и taper корректны.',
      code: 'all_clear',
    });
  }

  return recs.sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return order[a.priority] - order[b.priority];
  });
}
