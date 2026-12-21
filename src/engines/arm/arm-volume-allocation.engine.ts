/**
 * arm-volume-allocation.engine.ts — ARM-R02: распределение объёма и множители
 * (volumeGoal / volumeRamp / volumeWave / soreness010 / deloadType).
 *
 * Все коэффициенты — детерминированные правила/эвристики проекта; существующие
 * константы движка не меняются, новые множители применяются только при явных
 * новых полях входа. Числа помечены как эвристика/практика в объяснениях.
 */
import type { ArmBuilderInput, ArmDeloadType, ArmVolumeGoal, ArmVolumeRamp } from './arm-types';

export type ArmVolumeStatus = 'below_mev' | 'mev' | 'mav' | 'mrv' | 'over_mrv';

export interface ArmVolumeAllocation {
  goal: ArmVolumeGoal;
  goalMult: number;
  ramp: ArmVolumeRamp;
  wave: boolean;
  soreness: number;
  deloadType?: ArmDeloadType;
  appliedRules: string[];
  factors: string[];
  weekMultiplier: (week: number, phase: string, existingWeekMult?: number) => number;
  goalSet: (targetSets: number, mrv: number) => number;
}

const GOAL_MULT: Record<ArmVolumeGoal, number> = {
  // Эвристика проекта: MEV — консервативный объём, MAV — базовый, MRV — верхняя граница.
  mev: 0.88,
  mav: 1,
  mrv: 1.08,
};

const WAVE_PROFILE = [1, 0.94, 1.04, 0.97, 1, 0.96];

export function armVolumeStatus(sets: number, mev: number, mav: number, mrv: number): ArmVolumeStatus {
  const s = Number(sets);
  if (!Number.isFinite(s)) return 'below_mev';
  if (s < mev) return 'below_mev';
  if (s >= mrv) return 'over_mrv';
  if (s >= mav + (mrv - mav) * 0.5) return 'mrv';
  if (s >= mav * 0.97) return 'mav';
  return 'mev';
}

export function armDeloadMultiplier(type?: ArmDeloadType): number {
  // База движка — 0.6 (делод); остальные типы — ARM-варианты (эвристика/практика).
  switch (type) {
    case 'full_rest':
      return 0.35;
    case 'neural':
      return 0.7;
    case 'mini':
      return 0.8;
    case 'volume':
    default:
      return 0.6;
  }
}

export function computeArmVolumeAllocation(input: ArmBuilderInput): ArmVolumeAllocation {
  const goal: ArmVolumeGoal = input.volumeGoal === 'mev' || input.volumeGoal === 'mrv' ? input.volumeGoal : 'mav';
  const goalMult = GOAL_MULT[goal];
  const ramp: ArmVolumeRamp =
    input.volumeRamp === 'preloaded' || input.volumeRamp === 'flat' ? input.volumeRamp : 'standard';
  const wave = input.volumeWave === true;
  const soreness = Number.isFinite(Number(input.soreness010)) ? Number(input.soreness010) : 0;
  const deloadType = input.deloadType;
  const appliedRules: string[] = [];
  const factors: string[] = [];
  if (input.volumeGoal) {
    appliedRules.push(`volumeGoal:${goal}`);
    factors.push(`volumeGoal=${goal} (×${goalMult} к целевым сетам, эвристика)`);
  }
  if (input.volumeRamp && ramp !== 'standard') {
    appliedRules.push(`volumeRamp:${ramp}`);
    factors.push(ramp === 'preloaded' ? 'preloaded вход: недели 1–2 +6%/+3% (эвристика)' : 'flat вход: ровный объём');
  }
  if (wave) {
    appliedRules.push('volumeWave');
    factors.push('volumeWave: недельная волна [1, 0.94, 1.04, 0.97] (эвристика)');
  }
  if (soreness >= 7) {
    appliedRules.push('soreness010:high');
    factors.push(`soreness010=${soreness}/10: неделя 1 ×0.8, RIR +1 (практика)`);
  }
  if (input.deloadType) {
    appliedRules.push(`deloadType:${deloadType}`);
    factors.push(`deloadType=${deloadType}: множитель делода ${armDeloadMultiplier(deloadType)} (эвристика)`);
  }
  if (input.autoDeload) {
    appliedRules.push('autoDeload');
  }

  const weekMultiplier = (week: number, phase: string, existingWeekMult?: number): number => {
    const base = Number.isFinite(Number(existingWeekMult)) ? Number(existingWeekMult) : 1;
    const p = String(phase || '').toLowerCase();
    if (p === 'deload') {
      // Если пользователь задал deloadType и базовый множитель не переопределён явно — используем тип.
      if (input.deloadType) return Math.min(base, armDeloadMultiplier(input.deloadType));
      return base;
    }
    let mult = base;
    if (ramp === 'preloaded' && p === 'accumulation') {
      if (week === 1) mult *= 1.06;
      else if (week === 2) mult *= 1.03;
    }
    if (wave && (p === 'accumulation' || p === 'intensification')) {
      const idx = Math.max(0, (Math.max(1, week) - 1) % WAVE_PROFILE.length);
      mult *= WAVE_PROFILE[idx];
    }
    if (soreness >= 7 && week === 1) mult *= 0.8;
    return mult;
  };

  const goalSet = (targetSets: number, mrv: number): number => {
    const raw = Math.round(Number(targetSets) * goalMult);
    return Math.max(1, Math.min(Math.max(1, Math.round(Number(mrv) || raw)), raw));
  };

  return {
    goal,
    goalMult,
    ramp,
    wave,
    soreness,
    deloadType,
    appliedRules,
    factors,
    weekMultiplier,
    goalSet,
  };
}

/**
 * Авто-делоад-триггер (opt-in `autoDeload`): ACWR ≥ 1.3, readiness red или
 * болезненность ≥7. Возвращает причину или null. Порог ACWR 1.3 — существующая
 * практика движка/BB, не новая медицинская норма.
 */
export function armAutoDeloadReason(input: ArmBuilderInput): string | null {
  if (!input.autoDeload) return null;
  if (input.readinessStatus === 'red') return 'readiness red';
  if (Number.isFinite(Number(input.acwrRatio)) && Number(input.acwrRatio) >= 1.3) return 'ACWR ≥ 1.3';
  if (Number.isFinite(Number(input.soreness010)) && Number(input.soreness010) >= 7) return 'soreness ≥ 7/10';
  return null;
}
