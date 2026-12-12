/**
 * bb-cycle.engine.ts — P1: женский цикл во вне-соревновательный период.
 *
 * Colenso-Semple et al. (2023/2025) показало, что при отсутствии выраженных
 * симптомов производительность и гипертрофический ответ не снижаются жёстко
 * по фазам цикла. Модуляция объёма ориентируется на симптомы (`symptoms`):
 *  - 'none' (без симптомов): ×1.00 во все фазы;
 *  - 'mild' / не указано (консервативный дефолт в лютеин/менструальную): ×0.95;
 *  - 'moderate': ×0.90 в лютеиновую/менструальную;
 *  - 'severe': ×0.85 в лютеиновую/менструальную.
 */

/** Фазы цикла (по дню цикла, длина по умолчанию 28). */
export type CyclePhase = 'menstrual' | 'follicular' | 'ovulatory' | 'luteal';
export type CycleSymptomLevel = 'none' | 'mild' | 'moderate' | 'severe';

export function cyclePhaseForDay(cycleDay: number, cycleLength = 28): CyclePhase {
  const len = cycleLength > 0 ? Math.round(cycleLength) : 28;
  const d = ((Math.max(1, Math.round(cycleDay)) - 1) % len) + 1;
  if (d <= Math.round(len * 0.15)) return 'menstrual'; // ~дни 1-4
  if (d <= Math.round(len * 0.4)) return 'follicular';
  if (d <= Math.round(len * 0.55)) return 'ovulatory';
  return 'luteal';
}

/** Множитель объёма с учётом симптоматики (Colenso-Semple 2023/2025). */
export function cycleVolumeFactor(
  cycleDay: number | undefined,
  cycleLength = 28,
  sex: string = 'male',
  symptoms?: CycleSymptomLevel,
): number {
  if (sex !== 'female' || !Number.isFinite(cycleDay)) return 1.0;
  if (symptoms === 'none') return 1.0;
  const phase = cyclePhaseForDay(cycleDay as number, cycleLength);
  if (symptoms === 'severe' && (phase === 'luteal' || phase === 'menstrual')) return 0.85;
  if (symptoms === 'moderate' && (phase === 'luteal' || phase === 'menstrual')) return 0.90;
  if (symptoms === 'mild' && (phase === 'luteal' || phase === 'menstrual')) return 0.95;
  return phase === 'luteal' ? 0.95 : 1.0;
}

/** RU-подпись фазы для UI/рационала. */
export function cyclePhaseLabel(phase: CyclePhase): string {
  return { menstrual: 'Менструальная', follicular: 'Фолликулярная', ovulatory: 'Овуляторная', luteal: 'Лютеиновая' }[phase];
}
