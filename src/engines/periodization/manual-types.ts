/**
 * manual-types.ts — чистые типы/константы ручного конструктора, нужные движку
 * фазовой периодизации (перенесено из UI-слоя 2026-12-21, чтобы periodization
 * не импортировал UI).
 */
export { PCT_FOR_RIR } from '../rir-table';

export interface ManualDay {
  day: number;
  groups: string[];
  exercises: ManualExercise[];
  sRPE?: { rpe: number; label: string };
  estimatedMin?: number;
}

export interface ManualExercise {
  name: string;
  sets: number;
  reps: string;
  rir: number;
  rest: number;
  group: string;
  weight: number;
  weightNote?: string;
  role?: 'main' | 'secondary' | 'accessory';
  pattern?: string;
  loadMode?: 'weight' | 'velocity';
  targetVelocity?: number;
  note?: string;
  tempo?: string;
  warmupSets?: number;
  backoffSets?: number;
  equipment?: string;
  substitutionGroup?: string;
  jointStress?: string;
  fatigueCost?: number;
  rationale?: string;
  substitutions?: string[];
  warmupScheme?: { pct: number; reps: number; weight: number }[];
  backoffWeight?: number;
  restSeconds?: number;
  character?: 'тяж' | 'памп' | 'лёг';
  muscleTarget?: string;
  technique?: string;
}

export const RIR_WAVE_PATTERNS: Record<
  string,
  { label: string; desc: string; rirByQuarter: [number, number, number, number] }
> = {
  standard: { label: 'Стандартная волна', desc: '3→2→1→2 RIR по четвертям мезоцикла', rirByQuarter: [3, 2, 1, 2] },
  aggressive: {
    label: 'Агрессивная волна',
    desc: '2→1→0→1 RIR — для опытных, быстрый прогресс',
    rirByQuarter: [2, 1, 0, 1],
  },
  conservative: {
    label: 'Консервативная волна',
    desc: '4→3→2→3 RIR — для новичков, запас восстановления',
    rirByQuarter: [4, 3, 2, 3],
  },
};
