/**
 * cycle-to-plan-helpers.ts — чистые утилиты конвертации циклов/программ в BBPlan,
 * вынесенные из `cycle-to-plan.ts`.
 */

import { localIsoDate } from '../../core/local-date';
import { loadSRPESessions } from '../pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../pro/training-load.engine';
import {
  loadMEVCalibration,
  isMEVCalibrationComplete,
  personalLandmarksFor,
} from './bb-mev-calibration.engine';

export function computeAcwrCyclePlan(): {
  ratio: number;
  zone: 'undertrained' | 'optimal' | 'caution' | 'dangerous';
} {
  try {
    const sessions = loadSRPESessions();
    if (!sessions || sessions.length < 2) return { ratio: 1, zone: 'optimal' };
    const daily = toDailyLoads(sessions as any);
    const r = acuteChronicRatio(daily);
    if (!r || !isFinite(r.ratio) || (r as any).lowBase) return { ratio: 1, zone: 'optimal' };
    const zone = r.ratio < 0.8 ? 'undertrained' : r.ratio <= 1.3 ? 'optimal' : r.ratio <= 1.5 ? 'caution' : 'dangerous';
    return { ratio: r.ratio, zone };
  } catch {
    return { ratio: 1, zone: 'optimal' };
  }
}

export function addDaysISO(from: string, days: number): string {
  const d = new Date(from + 'T00:00:00');
  if (isNaN(d.getTime())) return localIsoDate();
  d.setDate(d.getDate() + days);
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0')
  );
}

export function withMEVCalibration<T extends { mev: number; mav: number; mrv: number }>(
  level: string,
  base: Record<string, T>,
): Record<string, T> {
  try {
    const cal = loadMEVCalibration();
    if (!isMEVCalibrationComplete(cal)) return base;
    return Object.fromEntries(
      Object.entries(base).map(([m, v]) => [m, (personalLandmarksFor(level, m, 7, cal) ?? v) as T]),
    );
  } catch {
    return base;
  }
}

export function isPrimaryByLoad(load: string | undefined): boolean {
  return load === 'Тяжелая' || !load;
}

export function inferCycleRirProgression(meta: { period?: string; level?: string; weeks?: number }): {
  start: number;
  end: number;
} {
  const base: Record<string, [number, number]> = {
    mass: [3, 1],
    cutting: [3, 1],
    mixed: [3, 1],
    strength: [2, 0],
    peak: [1, 0],
    endurance: [3, 2],
  };
  let [start, end] = base[String(meta.period || 'mass')] || [3, 1];
  if (meta.level === 'novice' || meta.level === 'beginner') start = Math.min(4, start + 1);
  if ((meta.weeks || 0) <= 4) {
    start = Math.max(1, start - 1);
    end = Math.max(0, end);
    if (end > start) end = start;
  }
  return { start, end };
}

export function inferCycleDeloadWeeks(weeks: number): number[] {
  if (weeks < 8) return [];
  const out: number[] = [];
  for (let w = 6; w < weeks; w += 6) out.push(w);
  if (out[out.length - 1] !== weeks) out.push(weeks);
  return out;
}

export function exGroupForPLMap(muscle: string): string {
  const m = (muscle || '').toLowerCase();
  if (m === 'chest') return 'Грудь';
  if (m === 'back') return 'Спина';
  if (m === 'shoulders') return 'Плечи';
  if (['quads', 'hamstrings', 'glutes', 'calves'].includes(m)) return 'Ноги';
  if (['biceps', 'triceps', 'forearms', 'arms'].includes(m)) return 'Руки';
  if (['abs', 'core'].includes(m)) return 'Кор';
  return 'Кор';
}

export function classifySessionTag(muscles: string[]): string {
  const s = new Set(muscles);
  const hasChest = s.has('chest'),
    hasBack = s.has('back'),
    hasShoulders = s.has('shoulders');
  const hasQuads = s.has('quads'),
    hasHams = s.has('hamstrings'),
    hasGlutes = s.has('glutes');
  const hasLegs = s.has('legs') || s.has('calves');
  const isLegs = hasQuads || hasHams || hasGlutes || hasLegs;
  const hasBi = s.has('biceps'),
    hasTri = s.has('triceps');
  if (hasChest && hasBack && !isLegs) return 'ChestBack';
  if (hasChest && hasTri && !hasBack && !isLegs) return 'Push';
  if (hasBack && hasBi && !hasChest && !isLegs) return 'Pull';
  if (hasShoulders && (hasBi || hasTri) && !hasChest && !hasBack && !isLegs) return 'ShouldersArms';
  if (hasChest && !hasBack && !isLegs) return 'Chest';
  if (hasBack && !hasChest && !isLegs) return 'Back';
  if (hasShoulders && !hasChest && !hasBack && !isLegs) return 'Shoulders';
  if ((hasBi || hasTri) && !hasChest && !hasBack && !isLegs && !hasShoulders) return 'Arms';
  if (isLegs && !hasChest && !hasBack) return 'Legs';
  if (hasChest && hasBack && isLegs) return 'FullBody';
  return 'FullBody';
}

export function classifyAngle(exName: string): string {
  const n = (exName || '').toLowerCase();
  if (/жим.*(лёжа|лежа|гориз)|bench.*press/i.test(n) && !/наклон|incline|decline/i.test(n)) return 'hor_press';
  if (/жим.*(наклон|incline|верх)/i.test(n) || /incline.*press/i.test(n)) return 'inc_press';
  if (/развод|fly|crossover|кроссов/i.test(n)) return 'fly';
  if (/подтяг|pull.?up|тяга.*верх|lat.?pull|пуллдаун/i.test(n)) return 'vert_pull';
  if (/тяга.*(наклон|блок|гантел|штанг|к пояс)/i.test(n) && !/верх/i.test(n)) return 'hor_row';
  if (/присед.*штанг|squat/i.test(n) && !/гантел|фронт|гоблет|болгар/i.test(n)) return 'bb_squat';
  if (/жим.*ног|leg.?press|хак/i.test(n)) return 'leg_press';
  if (/сгибан.*ног|leg.?curl/i.test(n)) return 'leg_curl';
  if (/ягодичн.*мост|hip.?thrust/i.test(n)) return 'hip_thrust';
  if (/жим.*(стоя|сидя|армей)/i.test(n)) return 'ohp';
  if (/мах|подъём.*стороны|lateral|raise/i.test(n)) return 'lateral';
  if (/наклон.*дельт|rear|лиц.*тяга|face.?pull/i.test(n)) return 'rear_delt';
  if (/сгибан.*штанг|barbell.*curl/i.test(n)) return 'bb_curl';
  if (/сгибан.*гантел|dumbbell.*curl/i.test(n) && !/молот/i.test(n)) return 'db_curl';
  if (/молот|hammer/i.test(n)) return 'hammer';
  if (/разгибан.*блок|pushdown/i.test(n)) return 'pushdown';
  if (/француз|french|overhead.*triceps/i.test(n)) return 'french';
  return 'other';
}
