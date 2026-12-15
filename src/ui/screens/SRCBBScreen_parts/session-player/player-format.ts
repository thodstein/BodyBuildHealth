/**
 * player-format.ts — подписи плеера: раскладка блинов и темп подхода.
 *
 * Чистые форматтеры без React и состояния (вынесено из SessionPlayer.tsx).
 */

import { calculatePlates } from '../../../../engines/gym-competition.engine';
import { formatTempo, type TempoPhase } from '../../../../engines/rep-tempo.engine';

export function isDumbbellExercise(name?: string): boolean {
  const n = (name || '').toLowerCase();
  return n.includes('гантел') || n.includes('dumbbell');
}

export function isKettlebellExercise(name?: string): boolean {
  const n = (name || '').toLowerCase();
  return n.includes('гир');
}

export function formatPlates(targetW: number, exerciseName?: string): string {
  if (targetW <= 0) return '';
  const isDB = isDumbbellExercise(exerciseName);
  const isKB = isKettlebellExercise(exerciseName);
  if (isKB) return `гиря ${targetW} кг`;
  if (isDB) {
    // вес гантели — за одну гантель; разборная рукоять ~2 кг
    const handle = 2;
    if (targetW <= handle) return `гантель ${targetW} кг`;
    const perSide = (targetW - handle) / 2;
    const r = calculatePlates(targetW, handle);
    if (r.platesPerSide.length === 0) return `2×${targetW} кг гантели`;
    const platesStr = r.platesPerSide.map((p) => `${p.count}×${p.plate}`).join(' + ');
    return `2×${targetW} кг → ${platesStr} на гантель ${handle}кг (по ${perSide.toFixed(1)}кг/сторона)`;
  }
  const r = calculatePlates(targetW);
  if (r.platesPerSide.length > 0) {
    return r.platesPerSide.map((p) => `${p.count * 2}x${p.plate}`).join(' + ') + ` на гриф ${r.barWeight} кг`;
  }
  return `гриф ${r.barWeight} кг`;
}

/** Подпись темпа подхода: строка как есть, фаза — через общий форматтер. */
export const tempoText = (tempo?: string | TempoPhase): string | undefined =>
  tempo ? (typeof tempo === 'string' ? tempo : formatTempo(tempo)) : undefined;
