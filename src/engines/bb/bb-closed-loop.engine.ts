/**
 * bb-closed-loop.engine.ts — Замкнутый цикл адаптации «План → Дневник → Коррекция плана».
 *
 * Анализирует последние выполненные сессии из дневника (`WorkoutSession[]`),
 * телеметрию восстановления (HRV/сон/RHR) и кросс-мезо тренд калибровки MEV.
 * Формирует конкретные рекомендации и одним вызовом применяет безопасные
 * корректировки к активному рантайм-плану (`he_pl_runtime`).
 */

import { loadSessions, type WorkoutSession } from '../workout-logger.engine';
import { readWearableDaily, wearableRecoveryFactor, type WearableDaily } from './bb-wearable.engine';
import { calibrateFromCompletedMesocycles } from './bb-mev-calibration.engine';
import { anchorForWrite, notifyPlRuntimeSaved, PL_RUNTIME_KEY, readPlRuntime } from '../../core/pl-runtime-events';
import { isIsoDate } from '../../core/local-date';

export type ClosedLoopActionKind = 'weight_up' | 'volume_down' | 'deload_trigger' | 'sfr_swap' | 'mev_recalibrate';

export interface ClosedLoopRecommendation {
  id: string;
  kind: ClosedLoopActionKind;
  priority: 'high' | 'medium' | 'info';
  title: string;
  rationale: string;
  targetExercises?: string[];
  targetMuscles?: string[];
}

export interface ClosedLoopReport {
  needsAction: boolean;
  recommendations: ClosedLoopRecommendation[];
  summary: {
    sessionsAnalyzed: number;
    avgRirDelta: number;
    overloadRatio: number;
    recoveryFactor: number;
  };
}

function roundHalfKg(kg: number): number {
  return Math.max(0, Math.round(kg * 2) / 2);
}

/**
 * Оценка необходимости замкнутой коррекции плана на базе дневника, wearable-восстановления и мезо-динамики.
 */
export function evaluateClosedLoopAdaptation(opts?: {
  sessions?: WorkoutSession[];
  runtime?: any;
  wearable?: WearableDaily | null;
  level?: string;
}): ClosedLoopReport {
  const allSessions = Array.isArray(opts?.sessions) ? opts.sessions : (() => {
    try {
      return loadSessions();
    } catch {
      return [];
    }
  })();
  const wearable = opts?.wearable !== undefined ? opts.wearable : readWearableDaily();
  const recoveryFactor = wearableRecoveryFactor(wearable);
  const level = opts?.level || 'intermediate';

  const recent = allSessions
    .filter((s) => s && Array.isArray(s.exercises) && s.exercises.length > 0)
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 6);

  const rirDeltas: number[] = [];
  let overloadedSets = 0;
  let totalRirSets = 0;
  const readyForWeightUp = new Set<string>();
  const fatiguingMuscles = new Set<string>();

  for (const sess of recent) {
    for (const ex of sess.exercises || []) {
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      if (sets.length === 0) continue;
      let exEasySets = 0;
      let exFailSets = 0;
      for (const st of sets) {
        if (st.rirMissing === true) continue;
        const actualRir = Number(st.rir);
        if (!Number.isFinite(actualRir)) continue;
        totalRirSets += 1;
        const plannedRir = Number.isFinite(Number(st.plannedRir)) ? Number(st.plannedRir) : 2;
        const delta = actualRir - plannedRir;
        rirDeltas.push(delta);
        if (actualRir <= 0.5) {
          overloadedSets += 1;
          exFailSets += 1;
        }
        if (actualRir >= plannedRir + 1.5 && Number(st.reps) > 0) {
          exEasySets += 1;
        }
      }
      if (exEasySets >= 2 && ex.exerciseName) {
        readyForWeightUp.add(ex.exerciseName);
      }
      if (exFailSets >= 2 && ex.muscleGroup) {
        fatiguingMuscles.add(String(ex.muscleGroup));
      }
    }
  }

  const avgRirDelta =
    rirDeltas.length > 0 ? Math.round((rirDeltas.reduce((a, b) => a + b, 0) / rirDeltas.length) * 100) / 100 : 0;
  const overloadRatio = totalRirSets > 0 ? Math.round((overloadedSets / totalRirSets) * 100) / 100 : 0;

  const recommendations: ClosedLoopRecommendation[] = [];

  if (recoveryFactor < 0.88 || (overloadRatio >= 0.45 && recoveryFactor < 0.94)) {
    recommendations.push({
      id: 'cl-deload-trigger',
      kind: 'deload_trigger',
      priority: 'high',
      title: 'Включить разгрузочный микро-блок (−35% сетов, −10% веса)',
      rationale: `Низкое восстановление (${Math.round(recoveryFactor * 100)}%) и высокая доля отказных подходов (${Math.round(overloadRatio * 100)}%).`,
      targetMuscles: [...fatiguingMuscles],
    });
  } else if (overloadRatio >= 0.35 || avgRirDelta <= -1.0) {
    recommendations.push({
      id: 'cl-volume-down',
      kind: 'volume_down',
      priority: 'high',
      title: 'Снизить объём на 1 подход и добавить +1 RIR',
      rationale: `Фактический RIR в среднем на ${Math.abs(avgRirDelta).toFixed(1)} ниже плана (накоплена усталость).`,
      targetMuscles: [...fatiguingMuscles],
    });
  }

  if (readyForWeightUp.size > 0 && recoveryFactor >= 0.92 && overloadRatio < 0.35) {
    const names = [...readyForWeightUp].slice(0, 4);
    recommendations.push({
      id: 'cl-weight-up',
      kind: 'weight_up',
      priority: 'medium',
      title: `Повысить рабочий вес (+2.5%) для ${names.length} упр.`,
      rationale: `Запас по повторам (факт RIR заметно выше планового): ${names.join(', ')}.`,
      targetExercises: names,
    });
  }

  if (allSessions.length >= 8) {
    const mesoCal = calibrateFromCompletedMesocycles(allSessions as any, level, { persist: false });
    if (mesoCal.mesocyclesAnalyzed >= 2) {
      recommendations.push({
        id: 'cl-mev-recal',
        kind: 'mev_recalibrate',
        priority: 'info',
        title: `Кросс-мезо калибровка MEV/MRV (${mesoCal.mesocyclesAnalyzed} мезо)`,
        rationale: mesoCal.notes[0] || 'Доступно обновление личных ориентиров объёма для следующего цикла.',
      });
    }
  }

  return {
    needsAction: recommendations.some((r) => r.priority === 'high' || r.priority === 'medium'),
    recommendations,
    summary: {
      sessionsAnalyzed: recent.length,
      avgRirDelta,
      overloadRatio,
      recoveryFactor,
    },
  };
}

/**
 * Применить рекомендации замкнутого цикла к копии рантайм-плана (`he_pl_runtime`).
 */
export function applyClosedLoopToRuntime<T extends { days?: any[] }>(
  runtime: T | null | undefined,
  recommendations: ClosedLoopRecommendation[],
): T | null {
  if (!runtime || !Array.isArray(runtime.days)) return null;
  if (!recommendations.length) return runtime;

  const hasDeload = recommendations.some((r) => r.kind === 'deload_trigger');
  const hasVolumeDown = recommendations.some((r) => r.kind === 'volume_down');
  const volumeDownTargets = new Set(
    recommendations
      .filter((r) => r.kind === 'volume_down')
      .flatMap((r) => r.targetMuscles || [])
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  const weightUpTargets = new Set(
    recommendations
      .filter((r) => r.kind === 'weight_up')
      .flatMap((r) => r.targetExercises || [])
      .map((s) => s.toLowerCase()),
  );

  const clone = JSON.parse(JSON.stringify(runtime)) as T & { days: any[]; closedLoopAppliedAt?: string };
  for (const day of clone.days) {
    if (!Array.isArray(day?.exercises)) continue;
    for (const ex of day.exercises) {
      const exName = String(ex?.name || ex?.exerciseName || '').toLowerCase();
      const exMuscle = String(ex?.muscle || ex?.muscleGroup || '').trim().toLowerCase();
      if (hasDeload) {
        if (typeof ex.sets === 'number' && ex.sets > 1) {
          ex.sets = Math.max(1, Math.round(ex.sets * 0.65));
        }
        if (typeof ex.weight === 'number' && ex.weight > 0) {
          ex.weight = roundHalfKg(ex.weight * 0.9);
        }
        if (typeof ex.rir === 'number') ex.rir = Math.min(5, ex.rir + 2);
        if (Array.isArray(ex.targetSets)) {
          ex.targetSets = ex.targetSets
            .slice(0, Math.max(1, Math.round(ex.targetSets.length * 0.65)))
            .map((st: any) => ({
              ...st,
              weight: typeof st?.weight === 'number' && st.weight > 0 ? roundHalfKg(st.weight * 0.9) : st?.weight,
              rir: typeof st?.rir === 'number' ? Math.min(5, st.rir + 2) : 4,
            }));
        }
        continue;
      }

      const appliesVolumeDown =
        hasVolumeDown && (volumeDownTargets.size === 0 || (exMuscle !== '' && volumeDownTargets.has(exMuscle)));
      if (appliesVolumeDown) {
        if (typeof ex.sets === 'number' && ex.sets > 2) ex.sets -= 1;
        if (typeof ex.rir === 'number') ex.rir = Math.min(5, ex.rir + 1);
        if (Array.isArray(ex.targetSets) && ex.targetSets.length > 2) {
          ex.targetSets = ex.targetSets.slice(0, ex.targetSets.length - 1).map((st: any) => ({
            ...st,
            rir: typeof st?.rir === 'number' ? Math.min(5, st.rir + 1) : 3,
          }));
        }
      }

      if (weightUpTargets.size > 0 && weightUpTargets.has(exName)) {
        if (typeof ex.weight === 'number' && ex.weight > 0) {
          ex.weight = roundHalfKg(ex.weight * 1.025);
        }
        if (Array.isArray(ex.targetSets)) {
          ex.targetSets = ex.targetSets.map((st: any) => ({
            ...st,
            weight: typeof st?.weight === 'number' && st.weight > 0 ? roundHalfKg(st.weight * 1.025) : st?.weight,
          }));
        }
      }
    }
  }
  clone.closedLoopAppliedAt = new Date().toISOString();
  return clone;
}

/**
 * Безопасно сохраняет обновлённый `he_pl_runtime`, сохраняя `startDate`-якорь плана
 * при неизменной структуре дней и уведомляя все экраны через `notifyPlRuntimeSaved()`.
 */
export function persistClosedLoopRuntime(nextRuntime: { days?: unknown } | null): boolean {
  if (!nextRuntime || !Array.isArray(nextRuntime.days)) return false;
  try {
    if (typeof localStorage === 'undefined') return false;
    const prev = readPlRuntime();
    const prevStart = typeof prev?.startDate === 'string' ? prev.startDate.slice(0, 10) : '';
    const startDate = isIsoDate(prevStart) ? prevStart : anchorForWrite(prev, nextRuntime.days);
    const payload = { ...nextRuntime, startDate };
    localStorage.setItem(PL_RUNTIME_KEY, JSON.stringify(payload));
    notifyPlRuntimeSaved();
    return true;
  } catch {
    return false;
  }
}
