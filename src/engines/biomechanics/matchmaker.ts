/**
 * matchmaker.ts — Biomechanical Matchmaker (ТЗ 7.10): ранжирует упражнения каталога
 * под целевой мышечный пучок и антропометрию атлета с учётом Safe Zone / Rehab,
 * рассчитывая SFR (Stimulus-to-Fatigue) и SMH-индекс по реальной модели.
 */
import { computeSmhIndex } from './disciplines';
import { listExercises } from './exercises';
import { getBundleDef, geometryMultiplier } from './muscles';
import { evaluateSafeZoneFrames } from './safe-zone';
import { simulateExerciseCurve } from './simulator';
import { sfrIndex } from './vbt';
import type {
  Anthropometry,
  DisciplineProfile,
  ExerciseBiomechanicsConfig,
  MobilityLimits,
  RehabRestrictions,
} from './types';

export interface MatchmakerResultItem {
  exercise: ExerciseBiomechanicsConfig;
  score: number;
  targetPeakActivationPct: number;
  targetMeanActivationPct: number;
  smhIndex: number;
  sfr: number;
  peakL4l5ShearN: number;
  peakL4l5CompressionN: number;
  peakKneeMomentNm: number;
  safe: boolean;
  safetyFlags: string[];
  preset: {
    heelElevationCm?: number;
    benchInclineDeg?: number;
    stanceWidth?: string;
    gripWidthCm?: number;
    machineSeatHint?: string;
    note: string;
  };
}

export interface MatchmakerResult {
  targetBundleId: string;
  targetNameRu: string;
  results: MatchmakerResultItem[];
  safeCount: number;
  note: string;
}

export function estimatedWorkingLoadKg(exercise: ExerciseBiomechanicsConfig, bodyWeightKg: number): number {
  const bw = Math.max(35, bodyWeightKg || 80);
  const s = exercise.slug;
  if (exercise.category === 'bodyweight') return Math.round(bw * 0.9);
  if (/deadlift|clean|snatch|pull/.test(s)) return Math.round(bw * 1.2);
  if (/squat/.test(s)) return Math.round(bw * 0.9);
  if (/bench|press|dip/.test(s)) return Math.round(bw * 0.6);
  if (exercise.category === 'cable' || exercise.category === 'machine' || exercise.category === 'isolation')
    return Math.round(bw * 0.25);
  return Math.round(bw * 0.35);
}

export function buildExerciseSafetyForTarget(
  targetBundleId: string,
  restrictions?: RehabRestrictions | null,
): (exercise: ExerciseBiomechanicsConfig) => string[] {
  const zones = new Set(restrictions?.zones ?? []);
  const def = getBundleDef(targetBundleId);
  const targetJoints = new Set(def?.joints ?? []);
  return (exercise) => {
    const flags: string[] = [];
    const s = exercise.slug;
    if (zones.has('L4_L5') || zones.has('L5_S1')) {
      if (exercise.kinematic_model.pattern === 'hinge' || /deadlift|good_morning|row/.test(s))
        flags.push('Осевая/сдвиговая нагрузка на поясницу');
      if (/squat/.test(s) && exercise.kinematic_model.barAttach !== 'CLAVICLES')
        flags.push('Компрессия L4–L5 в приседе');
    }
    if (zones.has('PATELLOFEMORAL') || zones.has('KNEE')) {
      if (/squat|leg_extension|lunge|dip/.test(s) && (targetJoints.has('KNEE') || targetJoints.has('HIP')))
        flags.push('Высокая нагрузка на надколенник/колено');
      if (exercise.kinematic_model.pattern === 'squat') flags.push('Глубокая флексия колена ограничена Safe Zone');
    }
    if (zones.has('SHOULDER_IMPINGEMENT')) {
      if (/overhead|press|bench|dip|pulldown|pull_up|lateral/.test(s) && targetJoints.has('SHOULDER'))
        flags.push('Плечевой импинджмент: ограничить вынос/отведение');
    }
    if (zones.has('ELBOW_LIGAMENTS')) {
      if (/curl|pushdown|row|pull_up|bench|press/.test(s) && targetJoints.has('ELBOW'))
        flags.push('Нагрузка на связки локтя');
    }
    return flags;
  };
}

/** Ранжирование упражнений под целевой пучок. */
export function rankExercisesForTarget(input: {
  targetBundleId: string;
  anthropometry: Anthropometry;
  restrictions?: RehabRestrictions | null;
  mobility?: MobilityLimits;
  discipline?: DisciplineProfile;
  /** Верхний предел результатов в выдаче (топ-N после глобальной сортировки). */
  limit?: number;
}): MatchmakerResult {
  const target = input.targetBundleId;
  const def = getBundleDef(target);
  const all = listExercises().filter((e) => e.muscle_bundles.some((b) => b.bundle_id === target));
  const safetyCheck = buildExerciseSafetyForTarget(target, input.restrictions);
  const rehabActive = !!input.restrictions?.active;

  const items: MatchmakerResultItem[] = [];
  for (const ex of all) {
    const entry = ex.muscle_bundles.find((b) => b.bundle_id === target);
    if (!entry) continue;
    const loadKg = estimatedWorkingLoadKg(ex, input.anthropometry.bodyWeightKg);
    const curve = simulateExerciseCurve({
      exercise: ex,
      anthropometry: input.anthropometry,
      loadKg,
      discipline: input.discipline,
      equipment: {},
      mobility: input.mobility,
      stepPct: 12.5,
      targetBundleIds: [target],
    });
    const peak = curve.muscleSummaries[target]?.peakActivation ?? 0;
    const mean = curve.muscleSummaries[target]?.meanActivation ?? 0;
    const smhSamples = curve.frames
      .map((f) => {
        const b = f.activations.bundles[target];
        if (!b) return null;
        return {
          phasePct: f.phasePct,
          timestampMs: f.tSec * 1000,
          activation: b.activation,
          normLength: b.normLength,
          momentNm: b.contributionNm,
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    const smh = computeSmhIndex(smhSamples, ex.bb_profile.smh_fiber_length_threshold);
    const safeZone = evaluateSafeZoneFrames(ex, curve.frames, input.restrictions);
    const presetFlags = safetyCheck(ex);
    const safe = safeZone.passed && presetFlags.length === 0;
    const fatigueLoad = Math.max(1, curve.peakCompressionN + curve.peakL4l5ShearN);
    const sfr = sfrIndex(peak * 100, fatigueLoad);
    // Композитный рейтинг: активация целевого пучка, растяжение (SMH), SFR, штраф за флаги.
    let score = peak * 55 + (smh.smhIndex / 100) * 25 + Math.min(1, sfr / 2) * 20;
    if (rehabActive && !safe) score -= 45;
    else if (!safe) score -= 8;
    score -= presetFlags.length * 6;
    // Бонус за геометрические модификаторы под целевой пучок (ширина/угол/ротация).
    const geomBonus = geometryMultiplier(target, ex.geometry_modifiers, {
      stanceWidth: /sumo|squat/.test(ex.slug) ? 'WIDE' : 'SHOULDER_WIDTH',
      benchInclineDeg: /incline/.test(ex.slug) ? 30 : 0,
      forearmRotation: /curl/.test(ex.slug) ? 'SUPINATED' : /row|pull/.test(ex.slug) ? 'PRONATED' : 'NEUTRAL',
    });
    if (Number.isFinite(geomBonus)) score += (Math.max(0.5, Math.min(1.5, geomBonus)) - 1) * 10;

    const preset: MatchmakerResultItem['preset'] = {
      heelElevationCm: /squat/.test(ex.slug) ? 2.0 : undefined,
      benchInclineDeg: /incline/.test(ex.slug) ? 30 : /bench|board/.test(ex.slug) ? 0 : undefined,
      stanceWidth: /sumo|squat/.test(ex.slug)
        ? target === 'adductor_magnus' || target === 'gluteus_maximus_inferior'
          ? 'WIDE'
          : 'SHOULDER_WIDTH'
        : undefined,
      gripWidthCm: /bench|row/.test(ex.slug) ? 72 : /curl/.test(ex.slug) ? 30 : undefined,
      machineSeatHint:
        ex.category === 'machine' || ex.category === 'cable'
          ? 'Ось вращения рычага совместить с суставом; ролик на уровне целевого пучка'
          : undefined,
      note:
        ex.kinematic_model.pattern === 'hinge'
          ? 'Тяговый паттерн: сохраняй нейтральную спину, акцент на растяжение целевого пучка'
          : ex.kinematic_model.pattern === 'squat'
            ? 'Присед: контролируй глубину и каблук; при Safe Zone ограничь флексию колена'
            : 'Контролируй темп и амплитуду в целевой зоне растяжения',
    };
    items.push({
      exercise: ex,
      score: Math.round(score * 10) / 10,
      targetPeakActivationPct: Math.round(peak * 1000) / 10,
      targetMeanActivationPct: Math.round(mean * 1000) / 10,
      smhIndex: smh.smhIndex,
      sfr,
      peakL4l5ShearN: Math.round(curve.peakL4l5ShearN),
      peakL4l5CompressionN: Math.round(curve.peakCompressionN),
      peakKneeMomentNm: Math.round(curve.peakKneeMomentNm),
      safe,
      safetyFlags: Array.from(new Set([...presetFlags, ...safeZone.flags.slice(0, 1).map((f) => f.message)])),
      preset,
    });
  }
  items.sort((a, b) => b.score - a.score);
  const results = input.limit && input.limit > 0 ? items.slice(0, input.limit) : items;
  const safeCount = results.filter((i) => i.safe).length;
  return {
    targetBundleId: target,
    targetNameRu: def?.nameRu ?? target,
    results,
    safeCount,
    note:
      results.length === 0
        ? 'В каталоге нет упражнений с этим пучком'
        : rehabActive
          ? `Safe Zone активен: ${safeCount} из ${results.length} упражнений полностью безопасны; небезопасные опущены в рейтинге.`
          : 'Безопасность оценена по общим порогам; при патологиях включите Safe Zone.',
  };
}
