/**
 * manual-phase.engine.ts — применение фазовой периодизации к неделям UserProgram.
 * F4.2: вынесено из manual-constructor.engine.ts.
 * Фаза 1 PRO: trainingFocus-aware RIR drift, phaseRepShift, per-exercise tempo override, warmup пирамида.
 */
import type { UserWeek } from '../user-program/user-program.types';
import { distributePhases, PHASE_CONFIGS, getRirForWeek, getDupReps } from '../periodization';
import { exerciseTempoOverride } from '../bb/bb-tempo-rest';
import { rirDriftForPhaseWeek, phaseRepShift, warmupPyramidFor } from './manual-volume.engine';

export function applyPhaseModulation(
  weeks: UserWeek[],
  opts: {
    goal: string;
    level: string;
    deloadFreq?: number;
    weeksTotal: number;
    trainingFocus?: 'strength' | 'hypertrophy' | 'endurance';
  },
): UserWeek[] {
  const { goal, deloadFreq, weeksTotal, trainingFocus } = opts;
  const actualWeeks = Math.max(1, weeksTotal);
  const deloadEvery = deloadFreq ?? (actualWeeks >= 8 ? 4 : actualWeeks >= 6 ? 3 : 0);
  const dist = distributePhases(actualWeeks, deloadEvery, goal);
  const phaseWeekMap: Record<string, number> = {};
  const phaseTotals: Record<string, number> = { accumulation: 0, intensification: 0, deload: 0, peaking: 0 };
  for (const pd of dist) {
    phaseTotals[pd.phase] = (phaseTotals[pd.phase] || 0) + (pd.weeks?.length || 0);
  }

  return weeks.map((w) => {
    const weekNum = w.week;
    const pd = dist.find((d) => d.weeks && d.weeks.includes(weekNum));
    if (!pd) return w;
    phaseWeekMap[pd.phase] = (phaseWeekMap[pd.phase] || 0) + 1;
    const phaseWeek = phaseWeekMap[pd.phase];
    const cfg = PHASE_CONFIGS[pd.phase];
    if (!cfg) return w;
    // trainingFocus-aware RIR (strength/hypertrophy/endurance) + drift каждые 2 недели
    const focus = trainingFocus || 'hypertrophy';
    const baseRir = getRirForWeek(weekNum, actualWeeks, focus as any, pd.phase, phaseWeek);
    const drift = rirDriftForPhaseWeek(phaseWeek);
    const rir = Math.max(0, baseRir - (pd.phase === 'deload' ? 0 : drift));
    const rawReps = getDupReps(cfg, phaseWeek, phaseTotals[pd.phase] || 1);
    const shift = phaseRepShift(pd.phase as any, phaseWeek, pd.phase === 'deload');
    // rawReps может быть "8-12" или число — применяем shift
    const repsWithShift = (() => {
      if (typeof rawReps === 'string' && rawReps.includes('-')) {
        const [a, b] = rawReps.split('-').map((n) => parseInt(n, 10));
        const na = Math.max(1, a + shift);
        const nb = Math.max(na, b + shift);
        return `${na}-${nb}`;
      }
      if (typeof rawReps === 'number') return Math.max(1, rawReps + shift);
      return rawReps;
    })();
    const baseTempo = cfg.tempo;
    const deloadFlag = pd.phase === 'deload';
    // Протокол делода (объём −30%, RIR +2) применяем один раз: если неделя уже
    // помечена deloadApplied, повторный вызов «Фазы» не режет подходы снова.
    const deloadAlreadyApplied = deloadFlag && w.deloadApplied === true;
    const DELOAD_VOLUME_FACTOR = 0.7;

    const sessions = (w.sessions ?? []).map((s) => {
      // session phaseOverride (DUP внутри недели) — если задано, переопределяет rir/tempo для этой сессии
      const sessPhase = (s as any).phaseOverride || pd.phase;
      const sessCfg = sessPhase !== pd.phase ? (PHASE_CONFIGS as any)[sessPhase] || cfg : cfg;
      const sessTempoBase = sessCfg.tempo || baseTempo;
      const blocks = (s.blocks ?? []).map((b) => {
        const isCompound = b.type === 'compound';
        // Фазовый темп — только fallback: явный темп блока/сета пользователь задал сам,
        // и применение фазы не должно его перезаписывать.
        const phaseTempo = exerciseTempoOverride(b.exerciseName) || sessTempoBase || baseTempo;
        const rirAdj = Math.max(
          0,
          Math.min(
            5,
            sessPhase !== pd.phase
              ? getRirForWeek(weekNum, actualWeeks, focus as any, sessPhase as any, phaseWeek)
              : rir,
          ),
        );
        // Делод-протокол (RIR +2) — только при первом применении; если неделя уже
        // помечена deloadApplied (билдер/повторный вызов «Фазы»), RIR сетов сохраняем.
        const deloadProtocolRir = deloadFlag && !deloadAlreadyApplied ? Math.min(5, rirAdj + 2) : rirAdj;
        // per-exercise tempo override (из bb-tempo-rest) / существующий tempoSpec блока.
        const blockTempo = typeof b.tempoSpec === 'string' && b.tempoSpec.trim() ? b.tempoSpec : phaseTempo;
        // warmup пирамида для compound тяж
        const warmupSets =
          isCompound && b.character === 'тяж' && b.sets?.[0]?.weight
            ? warmupPyramidFor(b.sets[0].weight as number)
            : b.warmupSets;
        const sets = (b.sets ?? []).map((st) => {
          const useNumericReps = typeof st.reps === 'number' && st.reps > 0;
          // reps с учётом shift (если статический numeric — не трогаем, если из фазы — берём repsWithShift)
          const nextReps = useNumericReps ? st.reps : repsWithShift;
          const setTempo = typeof st.tempo === 'string' && st.tempo.trim() ? st.tempo : blockTempo;
          // Раньше `Math.max(90, st.restSec ?? …)` поднимал явные 60/0 до 90 и затирал
          // пользовательский отдых. Пол 90с оставляем только для сгенерированного
          // дефолта компаунда; явный числовой restSec сохраняем как задан.
          const explicitRest = typeof st.restSec === 'number' && Number.isFinite(st.restSec) ? st.restSec : undefined;
          const compoundDefaultRest = b.character === 'тяж' ? 180 : b.character === 'памп' ? 60 : 120;
          const restSec = explicitRest ?? (isCompound ? Math.max(90, compoundDefaultRest) : 90);
          const preservedDeloadRir =
            deloadFlag && deloadAlreadyApplied && typeof st.rir === 'number' ? st.rir : deloadProtocolRir;
          return {
            ...st,
            rir: preservedDeloadRir,
            tempo: setTempo,
            reps: nextReps,
            restSec,
          };
        });
        let finalSets = sets;
        if (deloadFlag && !deloadAlreadyApplied && sets.length > 0) {
          const keep = Math.max(1, Math.round(sets.length * DELOAD_VOLUME_FACTOR));
          finalSets = sets.slice(0, keep);
        }
        const firstReps = finalSets[0]?.reps;
        const repsRange: [number, number] =
          typeof firstReps === 'number' && firstReps > 0
            ? [firstReps, firstReps]
            : typeof firstReps === 'string' && (firstReps as string).includes('-')
              ? [
                  parseInt((firstReps as string).split('-')[0]) || 8,
                  parseInt((firstReps as string).split('-')[1] || (firstReps as string).split('-')[0]) || 12,
                ]
              : [
                  parseInt(String(repsWithShift).split('-')[0]) || 8,
                  parseInt(String(repsWithShift).split('-')[1] || String(repsWithShift).split('-')[0]) || 12,
                ];
        return {
          ...b,
          repsRange,
          tempoSpec: blockTempo,
          warmupSets,
          sets: finalSets,
        };
      });
      return { ...s, blocks };
    });

    // `deloadApplied` — «протокол делода уже применялся к этой неделе», а не «неделя сейчас
    // делод»: при выходе из делода маркер сохраняется (как в редакторе при выключении
    // тумблера), иначе цикл deload → accumulation → deload резал бы подходы каждый раз.
    return {
      ...w,
      phase: pd.phase as 'accumulation' | 'intensification' | 'deload' | 'peaking',
      deload: deloadFlag,
      ...(deloadFlag || w.deloadApplied === true ? { deloadApplied: true } : {}),
      sessions,
    };
  });
}
