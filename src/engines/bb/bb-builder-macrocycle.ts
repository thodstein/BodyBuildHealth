/**
 * bb-builder-macrocycle.ts — наложение PL-макроцикла (5 фаз) и BB-макроцикла
 * на сгенерированный BBPlan (вынесено из `bb-builder.engine.ts`).
 */

import { getPhaseVolumeMult, type BBPhase } from '../periodization';
import type { Macrocycle, MacroPhase, BBMacrocycle } from '../lms/macrocycle.engine';
import { refreshBBPlanSnapshots } from './bb-plan-snapshot.engine';
import type { BBPlan, BBExercise } from './bb-builder.engine';

/**
 * Применить фазы макроцикла (5 фаз: endurance/strength/peak/competition/transition)
 * или BB-макроцикла к существующему BBPlan (immutable).
 */
export function applyMacrocycleToBBPlan(plan: BBPlan, macro: Macrocycle | BBMacrocycle): BBPlan {
  if (!macro?.blocks || macro.blocks.length === 0 || plan.weeks.length === 0) return plan;

  const isBbMacro = 'trainingFocus' in macro;
  if (isBbMacro) {
    return applyBbMacroToBBPlan(plan, macro as BBMacrocycle);
  }

  const findBlockForWeek = (weekNum: number) => {
    for (const block of macro.blocks) {
      if (weekNum >= block.weekOffset && weekNum < block.weekOffset + block.weeks) return block;
    }
    return null;
  };

  const macroPhaseToBBPhase: Record<MacroPhase, BBPhase> = {
    endurance: 'accumulation',
    strength: 'intensification',
    peak: 'peaking',
    competition: 'peaking',
    transition: 'deload',
  };

  const newWeeks = plan.weeks.map((wk, wi) => {
    const weekNum = wi + 1;
    const block = findBlockForWeek(weekNum);
    if (!block) return wk;
    const bbPhase: BBPhase = macroPhaseToBBPhase[block.phase] ?? 'accumulation';
    const volMult = getPhaseVolumeMult(bbPhase);
    const isDeload = bbPhase === 'deload';
    const blockWeek = weekNum - block.weekOffset + 1;
    const periodicDeload =
      !isDeload && (block.phase === 'endurance' || block.phase === 'strength') && blockWeek % 4 === 0;
    const rirShift = bbPhase === 'peaking' ? -2 : bbPhase === 'deload' ? +3 : 0;
    const sessions = wk.sessions.map((ses) => {
      const exs = ses.exercises
        .map((ex) => {
          if ((ex as any).warmupActivator) return ex;
          const origSets = Math.max(1, Number(ex.sets) || 1);
          const effectiveVolMult = periodicDeload ? volMult * 0.6 : volMult;
          const effectiveRirShift = periodicDeload ? Math.max(rirShift, 2) : rirShift;
          const rawTargetSets = Math.round((ex.sets || 0) * effectiveVolMult);
          const targetSets = origSets <= 1 ? Math.max(1, rawTargetSets) : Math.max(2, rawTargetSets);
          const newRir =
            isDeload || periodicDeload
              ? Math.max(3, Math.min(5, (ex.rir ?? 2) + effectiveRirShift))
              : Math.max(0, Math.min(5, (ex.rir ?? 2) + effectiveRirShift));
          const weightScale = periodicDeload ? 0.8 : 1;
          const workSets = Array.from({ length: targetSets }, (_, i) => {
            const src = ex.workSets[i];
            if (src) {
              return {
                ...src,
                ...(weightScale !== 1 && Number(src.weight) > 0
                  ? { weight: Math.round(src.weight * weightScale * 10) / 10 }
                  : {}),
                rir:
                  isDeload || periodicDeload
                    ? Math.max(3, Math.min(5, (src.rir ?? 2) + effectiveRirShift))
                    : Math.max(0, Math.min(5, (src.rir ?? 2) + effectiveRirShift)),
              };
            }
            const tpl = ex.workSets[0] ?? { reps: 8, rir: 2, weight: 0, restSeconds: 90 };
            return {
              ...tpl,
              ...(weightScale !== 1 && Number(tpl.weight) > 0
                ? { weight: Math.round(tpl.weight * weightScale * 10) / 10 }
                : {}),
              rir:
                isDeload || periodicDeload
                  ? Math.max(3, Math.min(5, (tpl.rir ?? 2) + effectiveRirShift))
                  : Math.max(0, Math.min(5, (tpl.rir ?? 2) + effectiveRirShift)),
            };
          });
          return {
            ...ex,
            sets: targetSets,
            rir: newRir,
            workSets,
          };
        })
        .filter((ex) => !(block.phase === 'competition' && !(ex as any).warmupActivator && ex.role !== 'primary'));
      const keptNames = new Set(exs.map((e: any) => e.exerciseName || e.name));
      const cleanExs = exs.map((e: any) => {
        if (e.supersetWith && !keptNames.has(e.supersetWith)) {
          const { supersetWith: _w, supersetGroup: _g, supersetSlot: _s, ...rest } = e;
          return Number(rest.restSeconds) === 0 ? { ...rest, restSeconds: 60 } : rest;
        }
        return e;
      });
      return { ...ses, exercises: cleanExs };
    });
    return {
      ...wk,
      phase: bbPhase,
      deload: isDeload || periodicDeload,
      ...(isDeload || periodicDeload ? { isDeloadLike: true } : {}),
      sessions,
    };
  });

  const phaseList = macro.blocks.map((b) => `${b.phase}×${b.weeks}`).join(' → ');
  const newRationale = [
    ...(plan.rationale ?? []),
    `Макроцикл применён: ${phaseList} (фазы маппированы, объём × ${getPhaseVolumeMult('accumulation')}/${getPhaseVolumeMult('intensification')}/${getPhaseVolumeMult('peaking')}/${getPhaseVolumeMult('deload')})`,
  ];

  const out: BBPlan = { ...plan, weeks: newWeeks, rationale: newRationale };
  refreshBBPlanSnapshots(out, {
    refreshFrequency: true,
    refreshValidationRationale: true,
    refreshRotationRationale: false,
  });
  return out;
}

/** BB-макроцикл → BBPlan. Применяет BB-специфичные volume mult и RIR. */
export function applyBbMacroToBBPlan(plan: BBPlan, macro: BBMacrocycle): BBPlan {
  const BB_VOLUME = {
    hypertrophy: { compound: 1.0, accessory: 1.0 },
    strength: { compound: 0.85, accessory: 0.8 },
    contest_prep: { compound: 0.5, accessory: 0.3 },
    transition: { compound: 0.5, accessory: 0.3 },
  };
  const BB_RIR = {
    hypertrophy: { compound: [2, 3] as [number, number], accessory: [3, 4] as [number, number] },
    strength: { compound: [1, 2] as [number, number], accessory: [2, 3] as [number, number] },
    contest_prep: { compound: [0, 1] as [number, number], accessory: [1, 2] as [number, number] },
    transition: { compound: [3, 4] as [number, number], accessory: [4, 5] as [number, number] },
  };
  const BB_BLOCK_TO_WEEK_PHASE: Record<string, BBPhase> = {
    hypertrophy: 'accumulation',
    strength: 'intensification',
    contest_prep: 'peaking',
    transition: 'deload',
  };

  const findBlockForWeek = (weekNum: number) => {
    for (const block of macro.blocks) {
      if (weekNum >= block.weekOffset && weekNum < block.weekOffset + block.weeks) return block;
    }
    return null;
  };

  const newWeeks = plan.weeks.map((wk, wi) => {
    const weekNum = wi + 1;
    const block = findBlockForWeek(weekNum);
    if (!block) return wk;

    const phaseVol = (BB_VOLUME as any)[block.phase] ?? BB_VOLUME.hypertrophy;
    const phaseRir = (BB_RIR as any)[block.phase] ?? BB_RIR.hypertrophy;
    const volC = phaseVol.compound;
    const volA = phaseVol.accessory;

    const isDeload = block.phase === 'transition';
    const blockWeek = weekNum - block.weekOffset + 1;
    const periodicDeload =
      !isDeload && (block.phase === 'hypertrophy' || block.phase === 'strength') && blockWeek % 4 === 0;

    const rirInRange = (range: [number, number]): number => {
      const [min, max] = range;
      const lastBlockWeek = Math.max(1, block.weeks);
      const t = lastBlockWeek > 1 ? Math.min(1, (blockWeek - 1) / (lastBlockWeek - 1)) : 1;
      const v = Math.round(max - (max - min) * t) + (periodicDeload ? 1 : 0);
      return Math.max(0, Math.min(5, v));
    };

    const sessions = wk.sessions.map((ses) => {
      const exs = ses.exercises
        .map((ex) => {
          if ((ex as any).warmupActivator) return ex;
          if (block.phase === 'contest_prep' && ex.role !== 'primary') return null;
          const isCompound = ex.role === 'primary';
          const origSets = Math.max(1, Number(ex.sets) || 1);
          const effectiveVol = periodicDeload ? (isCompound ? volC * 0.6 : volA * 0.6) : isCompound ? volC : volA;

          const rawTarget = Math.round((ex.sets || 0) * effectiveVol);
          const targetSets = origSets <= 1 ? Math.max(1, rawTarget) : Math.max(2, rawTarget);
          const baseRir = rirInRange(isCompound ? phaseRir.compound : phaseRir.accessory);
          const targetRir = isDeload || periodicDeload ? Math.max(3, Math.min(5, baseRir)) : baseRir;
          const weightScale = periodicDeload ? 0.8 : 1;

          const workSets = Array.from({ length: targetSets }, (_, i) => {
            const src = ex.workSets[i];
            if (src) {
              return {
                ...src,
                ...(weightScale !== 1 && Number(src.weight) > 0
                  ? { weight: Math.round(src.weight * weightScale * 10) / 10 }
                  : {}),
                rir: targetRir,
              };
            }
            const tpl = ex.workSets[0] ?? { reps: 8, rir: 2, weight: 0, restSeconds: 90 };
            return {
              ...tpl,
              ...(weightScale !== 1 && Number(tpl.weight) > 0
                ? { weight: Math.round(tpl.weight * weightScale * 10) / 10 }
                : {}),
              rir: targetRir,
            };
          });

          return {
            ...ex,
            sets: targetSets,
            rir: targetRir,
            workSets,
          };
        })
        .filter((ex): ex is BBExercise => ex !== null);
      const keptNames = new Set(exs.map((e: any) => e.exerciseName || e.name));
      const cleanExs = exs.map((e: any) => {
        if (e.supersetWith && !keptNames.has(e.supersetWith)) {
          const { supersetWith: _w, supersetGroup: _g, supersetSlot: _s, ...rest } = e;
          return Number(rest.restSeconds) === 0 ? { ...rest, restSeconds: 60 } : rest;
        }
        return e;
      });
      return { ...ses, exercises: cleanExs };
    });

    return {
      ...wk,
      phase: BB_BLOCK_TO_WEEK_PHASE[block.phase] ?? wk.phase,
      deload: isDeload || periodicDeload,
      ...(isDeload || periodicDeload ? { isDeloadLike: true } : {}),
      sessions,
    };
  });

  const phaseList = macro.blocks.map((b) => `${b.phase}×${b.weeks}`).join(' → ');
  const newRationale = [
    ...(plan.rationale ?? []),
    `BB-макроцикл применён: ${phaseList} (BB-фазы, объём × ${BB_VOLUME.hypertrophy.compound}/${BB_VOLUME.strength.compound}/${BB_VOLUME.contest_prep.compound}/${BB_VOLUME.transition.compound})`,
  ];

  const out: BBPlan = { ...plan, weeks: newWeeks, rationale: newRationale };
  refreshBBPlanSnapshots(out, {
    refreshFrequency: true,
    refreshValidationRationale: true,
    refreshRotationRationale: false,
  });
  return out;
}
