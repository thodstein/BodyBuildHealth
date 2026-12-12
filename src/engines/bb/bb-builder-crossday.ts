/**
 * bb-builder-crossday.ts — Cross-day weakPoints compensation для генератора ББ-плана.
 * Вынесено из `bb-builder.engine.ts` без изменения логики.
 */
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { getVolumeLandmarks, normLevel } from '../volume-landmarks.engine';
import { derivePattern, trueMuscleOf } from '../movement-pattern';
import { DEFAULT_WORKMAX } from './bb-builder-tables';
import type { DayCharacter } from './bb-day-types';
import { normalizeEquipmentIds } from './bb-equipment';
import { isCandidateAllowed } from './bb-exercise-levels.engine';
import { isInappropriateBB } from './bb-exercise-tier.engine';
import { tempoFor } from './bb-tempo-rest';
import type { BBPhase } from './bb-types';
import type { BBPlan } from './bb-builder.engine';

/** Карта: слабая мышца → подходящие теги дней, куда можно вставить feeder. */
export const WEAKPOINT_DAY_TAGS: Record<string, string[]> = {
  chest: ['Push', 'Upper', 'FullBody', 'Chest'],
  back: ['Pull', 'Upper', 'FullBody', 'Back'],
  shoulders: ['Push', 'Pull', 'Upper', 'FullBody', 'Shoulders'],
  delt_front: ['Push', 'Upper', 'FullBody', 'Shoulders'],
  delt_mid: ['Push', 'Upper', 'FullBody', 'Shoulders'],
  delt_rear: ['Pull', 'Upper', 'FullBody', 'Shoulders'],
  biceps: ['Pull', 'Upper', 'FullBody', 'Arms'],
  triceps: ['Push', 'Upper', 'FullBody', 'Arms'],
  forearms: ['Pull', 'Upper', 'FullBody', 'Arms'],
  traps: ['Pull', 'Upper', 'FullBody', 'Back'],
  quads: ['Legs', 'Lower', 'FullBody'],
  hamstrings: ['Legs', 'Lower', 'FullBody'],
  glutes: ['Legs', 'Lower', 'FullBody'],
  calves: ['Legs', 'Lower', 'FullBody'],
  abs: ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'FullBody', 'Core'],
  core: ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'FullBody', 'Core'],
};

export interface CrossDayWeakPointDeps {
  collapseKey: (muscle: string) => string;
  expandExcludedMusclesSet: (raw: Iterable<string>) => Set<string>;
  isBBJunk: (ex: any) => boolean;
  isPoolPolicyBlocked: (
    ex: any,
    ctx: { level: string; allowStrengthLifts?: boolean; bannedPatterns?: string[] },
  ) => boolean;
  isBodyweightCapable: (ex: any, bwCap?: any) => boolean;
  isRearDeltExercise: (name: string) => boolean;
}

/** Cross-day компенсация: если слабая мышца получает < MEV за неделю, добавляет feeder в ближайший релевантный день. */
export function compensateCrossDayWeakPoints(
  plan: BBPlan,
  weakPoints: string[],
  level: string,
  workMax: Record<string, number>,
  equipment: string[],
  pedMrvMult: number,
  avAxial: boolean = false,
  phaseByWeek?: Map<number, BBPhase>,
  excludeIds: string[] = [],
  mobilityRestrictions?: string[],
  globalExcludedMuscles?: Set<string>,
  bodyweightCapability?: any,
  allowStrengthLifts?: boolean,
  bannedPatterns?: string[],
  deps?: CrossDayWeakPointDeps,
): BBPlan {
  if (!plan.weeks || plan.weeks.length === 0 || !deps) return plan;
  const {
    collapseKey,
    expandExcludedMusclesSet,
    isBBJunk,
    isPoolPolicyBlocked,
    isBodyweightCapable,
    isRearDeltExercise,
  } = deps;
  const weeks = plan.weeks.map((w) => ({
    ...w,
    week: w.week,
    sessions: w.sessions.map((s) => ({ ...s, exercises: [...s.exercises] })),
  }));
  const normLvl = normLevel(level);
  const usedAcrossWeeks = new Set<string>();

  for (const wpRaw of weakPoints) {
    const wp = collapseKey(wpRaw);
    if (globalExcludedMuscles?.has(wp)) continue;
    const lm = getVolumeLandmarks(normLvl, wp);
    if (!lm) continue;
    const targetMEV = Math.round(lm.mev * (pedMrvMult || 1));
    const allowedTags = WEAKPOINT_DAY_TAGS[wp] ?? ['Upper', 'FullBody'];

    for (let wi = 0; wi < weeks.length; wi++) {
      const wkFlags = weeks[wi] as any;
      if (wkFlags.deload || wkFlags.phase === 'deload' || wkFlags.taper || wkFlags.taperApplied || wkFlags.isDeloadLike)
        continue;
      const wkExclCp = expandExcludedMusclesSet(wkFlags.excludedMuscles || []);
      if (wkExclCp.has(wp)) continue;
      let weekSets = 0;
      for (const s of weeks[wi].sessions) {
        for (const ex of s.exercises) {
          if (collapseKey(ex.muscle) === wp) weekSets += ex.workSets?.length || ex.sets || 0;
        }
      }
      if (weekSets >= targetMEV) continue;

      let bestSlot: { weekIdx: number; sessionIdx: number; session: any } | null = null;
      let bestScore = -Infinity;
      for (let si = 0; si < weeks[wi].sessions.length; si++) {
        const sess = weeks[wi].sessions[si];
        const tag = (sess.sessionTag || '').toLowerCase();
        if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
        const hasMuscle = sess.exercises.some((e: any) => collapseKey(e.muscle) === wp);
        if (!hasMuscle) continue;
        const key = `${wi}|${si}|${wp}`;
        if (usedAcrossWeeks.has(key)) continue;
        const score = sess.exercises.length * 10 + (si === weeks[wi].sessions.length - 1 ? 5 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestSlot = { weekIdx: wi, sessionIdx: si, session: sess };
        }
      }
      if (!bestSlot) {
        bestScore = -Infinity;
        for (let si = 0; si < weeks[wi].sessions.length; si++) {
          const sess = weeks[wi].sessions[si];
          const tag = (sess.sessionTag || '').toLowerCase();
          if (!allowedTags.some((at) => tag.includes(at.toLowerCase()))) continue;
          if (sess.exercises.some((e: any) => collapseKey(e.muscle) === wp)) continue;
          const key = `${wi}|${si}|${wp}`;
          if (usedAcrossWeeks.has(key)) continue;
          const score = sess.exercises.length * 10 + (si === weeks[wi].sessions.length - 1 ? 5 : 0);
          if (score > bestScore) {
            bestScore = score;
            bestSlot = { weekIdx: wi, sessionIdx: si, session: sess };
          }
        }
      }
      if (!bestSlot) continue;

      const normEqFeeder = normalizeEquipmentIds(equipment || []);
      const feederPred = (strict: boolean) => (e: any) => {
        const raw = e.group;
        const mg = collapseKey(trueMuscleOf(e) || raw);
        if (raw !== wp && mg !== wp) return false;
        if (e.exerciseType !== 'isolation' && e.type !== 'isolation') return false;
        if (isBBJunk(e) || isInappropriateBB(e)) return false;
        if (isPoolPolicyBlocked(e, { level: normLvl, allowStrengthLifts, bannedPatterns })) return false;
        if (!isBodyweightCapable(e, bodyweightCapability)) return false;
        if (isRearDeltExercise(e.name) && (bestSlot.session.sessionTag || '').toLowerCase().includes('push'))
          return false;
        return isCandidateAllowed(e, {
          level,
          strictLevel: strict,
          equipment: normEqFeeder,
          excludedExercises: excludeIds,
          avoidAxialLoad: avAxial,
          mobilityRestrictions,
          maxTier: level === 'advanced' || level === 'enhanced' ? 3 : 2,
        });
      };
      let feederPool = (EXERCISE_CATALOG as any[]).filter(feederPred(true));
      if (!feederPool.length) feederPool = (EXERCISE_CATALOG as any[]).filter(feederPred(false));
      if (!feederPool.length) continue;

      const slotAvoid: string[] = (bestSlot.session as any)?.abAvoidPatterns || [];
      feederPool.sort((a, b) => {
        const lenDiff = (a.name?.length || 0) - (b.name?.length || 0);
        if (!slotAvoid.length) return lenDiff;
        let pa = 0,
          pb = 0;
        try {
          if (slotAvoid.includes(derivePattern(a))) pa -= 1000;
          if (slotAvoid.includes(derivePattern(b))) pb -= 1000;
        } catch {
          /* single exercise must not break week */
        }
        return pb - pa || lenDiff;
      });
      const fData = feederPool[0];
      const fName = fData.name || fData.id;
      const fBase = (workMax as any)[wp] || DEFAULT_WORKMAX[wp] || 50;
      const feederWeight = Math.max(5, Math.round(fBase * 0.3 * 10) / 10);
      const fTempo = tempoFor('памп', undefined, phaseByWeek?.get(weeks[bestSlot.weekIdx].week) || 'accumulation');
      const feederSetCount = 2;
      bestSlot.session.exercises.push({
        muscle: wp,
        name: fName,
        role: 'accessory' as const,
        character: 'памп' as DayCharacter,
        sets: feederSetCount,
        repsRange: [15, 20] as [number, number],
        rir: 3,
        workSets: Array.from({ length: feederSetCount }, () => ({
          reps: 18,
          rir: 3,
          weight: feederWeight,
          tempo: fTempo.notation,
          restSeconds: 30,
        })),
        exerciseName: fName,
        tempoSpec: fTempo.notation,
        restSeconds: 30,
        comment: `Cross-day weak-point feeder для ${wp}: 2×15-20 RIR 3 @${feederWeight}кг, добивочный памп-сет в ближайшем релевантном дне (недельный объём < MEV ${targetMEV}).`,
        warmupSets: [],
        rationale: 'Weak-point coverage: вставка feeder-сетов, чтобы достичь MEV.',
      });
      usedAcrossWeeks.add(`${bestSlot.weekIdx}|${bestSlot.sessionIdx}|${wp}`);
    }
  }
  return { ...plan, weeks };
}
