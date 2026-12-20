/**
 * player-format.ts — подписи плеера: раскладка блинов и темп подхода.
 *
 * Чистые форматтеры без React и состояния (вынесено из SessionPlayer.tsx).
 */

import { calculatePlates } from '../../../../engines/gym-competition.engine';
import { formatTempo, type TempoPhase } from '../../../../engines/rep-tempo.engine';
import { weightNumber, weightUnitLabel, type ProfileUnits } from '../../../../core/profile-units';

export function isDumbbellExercise(name?: string): boolean {
  const n = (name || '').toLowerCase();
  return n.includes('гантел') || n.includes('dumbbell');
}

export function isKettlebellExercise(name?: string): boolean {
  const n = (name || '').toLowerCase();
  return n.includes('гир');
}

function formatPlatesImperial(targetW: number, isDB: boolean, isKB: boolean): string {
  const w = (kg: number) => weightNumber(kg, 'imperial');
  const unit = weightUnitLabel('imperial');
  if (isKB) return `гиря ${w(targetW)} ${unit}`;
  if (isDB) {
    // вес гантели — за одну гантель; разборная рукоять ~2 кг
    const handle = 2;
    if (targetW <= handle) return `гантель ${w(targetW)} ${unit}`;
    const perSide = (targetW - handle) / 2;
    const r = calculatePlates(targetW, handle);
    if (r.platesPerSide.length === 0) return `2×${w(targetW)} ${unit} гантели`;
    const platesStr = r.platesPerSide.map((p) => `${p.count}×${w(p.plate)}`).join(' + ');
    return `2×${w(targetW)} ${unit} → ${platesStr} на гантель ${w(handle)} ${unit} (по ${w(perSide)} ${unit}/сторона)`;
  }
  const r = calculatePlates(targetW);
  if (r.platesPerSide.length > 0) {
    return (
      r.platesPerSide.map((p) => `${p.count * 2}x${w(p.plate)}`).join(' + ') + ` на гриф ${w(r.barWeight)} ${unit}`
    );
  }
  return `гриф ${w(r.barWeight)} ${unit}`;
}

export function formatPlates(targetW: number, exerciseName?: string, units: ProfileUnits = 'metric'): string {
  if (targetW <= 0) return '';
  const isDB = isDumbbellExercise(exerciseName);
  const isKB = isKettlebellExercise(exerciseName);
  if (units === 'imperial') return formatPlatesImperial(targetW, isDB, isKB);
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
