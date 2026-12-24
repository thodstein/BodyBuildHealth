/**
 * cycle-to-plan-volume.ts — объёмные таргеты, выбор схемы и пост-расширение объёма
 * для циклового конвертера `cycle-to-plan.ts`.
 */
import type { BBPlan } from './bb-builder.engine';
import { reconcileVolumeTargets } from './bb-finalize.engine';
import type { VolumeRegime } from './bb-ped-profile';
import {
  aggregateBBVolume,
  buildBBVolumeTarget,
  computeMrvMult,
  exerciseVolumeContributions,
  perExerciseCap,
  perSessionMuscleCap,
  weeklyCapFor,
  type BBVolumeTarget,
} from './bb-volume.engine';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { trueMuscleOf } from '../movement-pattern';
import { isMobilityRestricted, resolveInjurySyndromeFilters } from './bb-mobility.engine';
import { isAxialLoadExercise } from '../exercise-selector.engine';
import { buildExerciseInstructions, formatExerciseInstructions } from './bb-exercise-instructions.engine';

export const COMPOSITE_TARGET_KEYS: ReadonlySet<string> = new Set(['shoulders', 'arms', 'legs', 'core', 'delts']);

const AUTO_BACKFILL_LEG_MUSCLES = new Set(['quads', 'hamstrings', 'glutes', 'calves', 'legs']);

/** Сессия, в которую уместно автодобать пропущенную мышцу (не леги в Chest/Arms/Back и т.п.). */
function autoBackfillSessionAllows(tag: string, muscle: string): boolean {
  const t = String(tag || '');
  const m = String(muscle || '').toLowerCase();
  if (m === 'abs' || m === 'core') return true;
  if (t === '' || /FullBody|Torso|Limbs/i.test(t)) return true;
  const isLegDay = /Legs|Lower|Glute/i.test(t);
  if (AUTO_BACKFILL_LEG_MUSCLES.has(m)) return isLegDay;
  if (isLegDay) return false;
  if (/Arms/i.test(t)) {
    if (/ShouldersArms/i.test(t)) return ['shoulders', 'biceps', 'triceps', 'forearms', 'traps'].includes(m);
    return ['biceps', 'triceps', 'forearms'].includes(m);
  }
  if (/Push/i.test(t) && !/Pull|Back|Upper|ChestBack/i.test(t)) {
    return ['chest', 'shoulders', 'triceps', 'forearms', 'traps'].includes(m);
  }
  if (/Pull/i.test(t) && !/Push|Chest|Upper|ChestBack/i.test(t)) {
    return ['back', 'biceps', 'forearms', 'traps', 'shoulders'].includes(m);
  }
  if (/Shoulders/i.test(t) && !/Chest|Back|Upper|ChestBack/i.test(t)) {
    return ['shoulders', 'traps', 'triceps', 'forearms'].includes(m);
  }
  return /Upper|Chest|Back|ChestBack|ShouldersArms|Torso/i.test(t);
}

/** Прямой вклад упражнения в мышцу (с учётом разбиения плеч по головкам). */
export function isDirectContributor(e: any, muscle: string): boolean {
  try {
    return exerciseVolumeContributions(e).some((c: any) => c.source === 'direct' && c.muscle === muscle);
  } catch {
    return e.muscle === muscle;
  }
}

/**
 * Единый gate объёмных схем (FST-7 / GVT 10×10 / Gironda 8×8) для cycle/program
 * путей в полном паритете с `buildBBPlan`.
 */
export function resolveCycleVolumeScheme(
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

export function buildCycleVolumeTargets(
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
    doseAwareMrv?: number;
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
    if (COMPOSITE_TARGET_KEYS.has(String(m).toLowerCase())) continue;
    const freq = Math.max(1, Math.round(opts.muscleFrequency?.[m] || 1));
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
    const base = goal === 'mev' ? lm.mev : goal === 'mrv' ? lm.mrv : lm.mav;
    const naturalBase = Math.round(base * goalMult);
    if (v < naturalBase) v = naturalBase;
    v = Math.round(v * (opts.labMrvMultiplier ?? 1));
    v = Math.round(v * highBoost);
    const nrMult = opts.nutritionRecoveryMult ?? 1;
    if (Math.abs(nrMult - 1) > 1e-4) {
      v = Math.max(2, Math.round(v * nrMult));
    }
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
 */
export function expandPlanToTargets(
  plan: BBPlan,
  targets: Record<string, BBVolumeTarget>,
  opts: {
    level?: string;
    trainingYears?: number;
    onCourse?: boolean;
    maxWorkingSets?: number;
    maxExercises?: number;
    workMax?: Record<string, number>;
    caps?: Record<string, number>;
    equipment?: string[];
    mobilityRestrictions?: string[];
    injuries?: any[];
    excludedExercises?: string[];
    avoidAxialLoad?: boolean;
  },
): void {
  const yrs = opts.trainingYears ?? 0;
  const onCourse = !!opts.onCourse;
  const caps = opts.caps || {};
  const snap: any = (plan as any).inputSnapshot || {};
  const baseMob: string[] = Array.isArray(opts.mobilityRestrictions)
    ? opts.mobilityRestrictions
    : Array.isArray(snap.mobilityRestrictions)
      ? snap.mobilityRestrictions
      : [];
  const rawInjuries: any[] = Array.isArray(opts.injuries)
    ? opts.injuries
    : Array.isArray(snap.injuries)
      ? snap.injuries
      : [];
  const baseDate = String((plan as any).planStartWeek || snap.planStartWeek || '2026-01-01').slice(0, 10);
  const synFilters = resolveInjurySyndromeFilters(rawInjuries, baseDate, baseMob);
  const effMob = synFilters.mobilityRestrictions;
  const bannedNeedles = synFilters.syndromeBannedNeedles.map((s) => s.toLowerCase());
  const effAvoidAxial = Boolean(opts.avoidAxialLoad ?? snap.avoidAxialLoad ?? synFilters.avoidAxialLoad) || synFilters.avoidAxialLoad;
  const exclIds = new Set<string>(
    [
      ...(Array.isArray(opts.excludedExercises) ? opts.excludedExercises : []),
      ...(Array.isArray(snap.excludedExercises) ? snap.excludedExercises : []),
    ].map((x) => String(x || '').trim().toLowerCase()),
  );
  const exclMuscles = new Set<string>(
    rawInjuries
      .filter((inj: any) => inj && inj.exclude !== false && (!inj.to || String(inj.to) >= baseDate))
      .map((inj: any) => String(inj.muscle || '').trim().toLowerCase()),
  );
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
      if (!exs.length) {
        // Автодобор пропущенной мышцы (если в исходной программе не было ни одного слота для неё).
        if (!COMPOSITE_TARGET_KEYS.has(muscle) && !exclMuscles.has(muscle) && week.sessions.length > 0) {
          const eqFilter = Array.isArray(opts.equipment) ? opts.equipment.map((x: any) => String(x).toLowerCase()) : [];
          const pick = (EXERCISE_CATALOG as any[]).find((c) => {
            if (!c || !c.name) return false;
            const tm = String(trueMuscleOf(c) || c.group || '').toLowerCase();
            if (tm !== muscle && String(c.group || '').toLowerCase() !== muscle) return false;
            if (String(c.jointStress || '') === 'high') return false;
            const cId = String(c.id || '').trim().toLowerCase();
            const cNameLow = String(c.name || '').trim().toLowerCase();
            if ((cId && exclIds.has(cId)) || (cNameLow && exclIds.has(cNameLow))) return false;
            if (effAvoidAxial && isAxialLoadExercise(c)) return false;
            if (effMob.length > 0 && isMobilityRestricted(c, effMob)) return false;
            if (bannedNeedles.length > 0 && bannedNeedles.some((needle) => cNameLow.includes(needle))) return false;
            if (eqFilter.length > 0) {
              const cEq = Array.isArray(c.equipment) ? c.equipment : [String(c.equipment || '')];
              const ok = cEq.some((q: string) => q === 'bodyweight' || eqFilter.includes(String(q).toLowerCase()));
              if (!ok) return false;
            }
            return true;
          });
          const backfillSets = Math.max(1, Math.min(3, Math.round(t)));
          const maxExBackfill = opts.maxExercises ?? 10;
          const maxSetsBackfill = opts.maxWorkingSets;
          const workingCountOf = (sess: any) =>
            (sess.exercises || []).filter((e: any) => !e.warmupActivator && !e.optional).length;
          const workingSetsOf = (sess: any) =>
            (sess.exercises || [])
              .filter((e: any) => !e.warmupActivator && !e.optional)
              .reduce((a: number, e: any) => a + (e.sets || 0), 0);
          const targetSess = [...week.sessions]
            .filter((sess: any) => autoBackfillSessionAllows(sess.sessionTag || '', muscle))
            .filter((sess: any) => workingCountOf(sess) < maxExBackfill)
            .filter((sess: any) => maxSetsBackfill == null || workingSetsOf(sess) + backfillSets <= maxSetsBackfill)
            .sort(
              (a: any, b: any) =>
                (a.exercises?.length || 0) - (b.exercises?.length || 0) || (a.day || 0) - (b.day || 0),
            )[0];
          if (pick && targetSess) {
            const wm = opts.workMax?.[muscle] || 40;
            const isCompoundPick = String((pick as any).type || '') === 'compound';
            const w = Math.max(5, Math.round(wm * (isCompoundPick ? 0.5 : 0.3) * 10) / 10);
            const backfillRest = 75;
            const workSets = Array.from({ length: backfillSets }, () => ({
              reps: 12,
              rir: 2,
              weight: w,
              tempo: '3-1-1-0',
              restSeconds: backfillRest,
            }));
            const instrInput = {
              exerciseName: pick.name,
              muscle,
              role: 'accessory' as const,
              restSeconds: backfillRest,
            };
            targetSess.exercises.push({
              muscle,
              name: pick.name,
              exerciseName: pick.name,
              movementPattern: (pick as any).movementPattern,
              role: 'accessory',
              character: 'памп',
              sets: backfillSets,
              repsRange: [10, 15],
              rir: 2,
              tempoSpec: '3-1-1-0',
              restSeconds: backfillRest,
              warmupSets: [],
              workSets,
              comment: `Auto-backfill: закрытие пропущенной мышцы · ${formatExerciseInstructions(instrInput)}`,
              executionProfile: buildExerciseInstructions(instrInput),
              rationale: `Автодобор пропущенной мышцы «${muscle}»: недельный объём ниже цели · позиция в сессии: добивка (#${targetSess.exercises.length + 1})`,
            } as any);
            recompute();
          }
        }
        continue;
      }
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
        let contribMuscles: string[] = [muscle];
        try {
          const cs = exerciseVolumeContributions(cand as any) as any[];
          if (cs.length) contribMuscles = cs.map((c: any) => c.muscle);
        } catch {
          /* fallback */
        }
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
  const trained = new Set<string>();
  for (const w of plan.weeks)
    for (const s of w.sessions) for (const e of s.exercises) if (!(e as any).warmupActivator) trained.add(e.muscle);
  const vt: any = (plan as any).volumeTargets;
  if (vt) for (const m of Object.keys(vt)) if (!trained.has(m)) delete vt[m];
  if (vt) reconcileVolumeTargets(plan, { maxWorkingSets: opts.maxWorkingSets });
}

/** Канон владельца для спины: недельный кап не ниже weeklyCapFor (60/нед на курсе). */
export function raiseBackCapToOwnerCanon(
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
