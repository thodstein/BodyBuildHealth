import {
  armBodyRegionsForExercise,
  armBodyRegionsForValue,
  normalizeArmBodyRegion,
  type ArmBodyRegion,
} from './arm-body-region.engine';
import { ARM_MUSCLE_RU } from './arm-types';
import { canonicalizeArmMuscle } from './arm-tendon-sets.engine';
import { armTendonBudgetFor } from './arm-tendon-budget.engine';
import { tendonWeeklyLimit } from './arm-volume-landmarks.engine';

/**
 * arm-injury-guard.engine.ts — травмо-гейты для арм-плана (как bb-joint-guard).
 * Wrist / humerus / elbow / shoulder.
 */

export function isWristStressExercise(ex: {
  muscle?: string;
  substitutionGroup?: string;
  movementPattern?: string;
  name?: string;
}): boolean {
  const m = (ex.muscle || '').toLowerCase();
  const sg = (ex.substitutionGroup || '').toLowerCase();
  const mp = ((ex.movementPattern as any) || '').toString().toLowerCase();
  const n = (ex.name || '').toLowerCase();
  return (
    m.includes('wrist') ||
    m.includes('pronator') ||
    m.includes('supinator') ||
    sg.includes('pronation') ||
    sg.includes('supination') ||
    sg === 'cup_iso' ||
    mp.includes('pronation') ||
    n.includes('пронация') ||
    n.includes('супинация')
  );
}

export function isSidePressureExercise(ex: { muscle?: string; substitutionGroup?: string; name?: string }): boolean {
  const m = (ex.muscle || '').toLowerCase();
  const sg = (ex.substitutionGroup || '').toLowerCase();
  const n = (ex.name || '').toLowerCase();
  return m === 'side_pressure' || sg === 'side_press' || n.includes('боковое') || n.includes('side press');
}

export function isHumerusRiskExercise(ex: { muscle?: string; substitutionGroup?: string; name?: string }): boolean {
  return isSidePressureExercise(ex);
}

function normalizeArmInjuryKey(value: string): string {
  const raw = String(value || '')
    .trim()
    .toLowerCase();
  return normalizeArmBodyRegion(value) || canonicalizeArmMuscle(value) || raw;
}

function armInjuryMatches(injuryMuscle: string, targetMuscle: string): boolean {
  const injury = normalizeArmInjuryKey(injuryMuscle);
  const target = normalizeArmInjuryKey(targetMuscle);
  if (injury === target) return true;
  const injuryRegions = new Set(armBodyRegionsForValue(injuryMuscle));
  const targetRegions = new Set(armBodyRegionsForValue(targetMuscle));
  return [...injuryRegions].some((region) => targetRegions.has(region));
}

export function findArmInjury(
  injuries:
    Array<{ muscle: string; volumePct?: number; weightPct?: number; repsCap?: number; exclude?: boolean }> | undefined,
  muscle: string,
): { muscle: string; volumePct?: number; weightPct?: number; repsCap?: number; exclude?: boolean } | undefined {
  const matches = (injuries || []).filter((i) => armInjuryMatches(i.muscle, muscle));
  if (matches.length === 0) return undefined;
  if (matches.length === 1) return matches[0];
  // Агрегация: самая строгая мера (exclude > наименьший volumePct / weightPct / repsCap).
  const excluded = matches.find((m) => m.exclude);
  if (excluded) return { ...excluded, exclude: true };
  let volumePct: number | undefined;
  let weightPct: number | undefined;
  let repsCap: number | undefined;
  for (const m of matches) {
    if (m.volumePct != null && Number.isFinite(Number(m.volumePct))) {
      volumePct = volumePct == null ? Number(m.volumePct) : Math.min(volumePct, Number(m.volumePct));
    }
    if (m.weightPct != null && Number.isFinite(Number(m.weightPct))) {
      weightPct = weightPct == null ? Number(m.weightPct) : Math.min(weightPct, Number(m.weightPct));
    }
    if (m.repsCap != null && Number.isFinite(Number(m.repsCap)) && Number(m.repsCap) > 0) {
      repsCap = repsCap == null ? Number(m.repsCap) : Math.min(repsCap, Number(m.repsCap));
    }
  }
  return {
    muscle: matches[0].muscle,
    ...(volumePct != null ? { volumePct } : {}),
    ...(weightPct != null ? { weightPct } : {}),
    ...(repsCap != null ? { repsCap } : {}),
  };
}

export function armInjuryVolumeFactor(
  injuries: Array<{ muscle: string; volumePct?: number; exclude?: boolean }> | undefined,
  muscle: string,
): number {
  const inj = findArmInjury(injuries, muscle);
  if (!inj) return 1;
  if (inj.exclude) return 0;
  if (inj.volumePct != null) return Math.max(0, Math.min(1, Number(inj.volumePct) / 100));
  return 0.5;
}

export function armInjuryWeightFactor(
  injuries: Array<{ muscle: string; weightPct?: number; exclude?: boolean }> | undefined,
  muscle: string,
): number {
  const inj = findArmInjury(injuries, muscle);
  if (!inj || inj.exclude || inj.weightPct == null) return 1;
  const value = Number(inj.weightPct);
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value / 100)) : 1;
}

export function armInjuryRepsCap(
  injuries: Array<{ muscle: string; repsCap?: number; exclude?: boolean }> | undefined,
  muscle: string,
): number | null {
  const inj = findArmInjury(injuries, muscle);
  if (!inj || inj.exclude || inj.repsCap == null) return null;
  const value = Number(inj.repsCap);
  return Number.isFinite(value) && value > 0 ? Math.max(1, Math.round(value)) : null;
}

export function mobilityBlockReason(
  ex: { muscle?: string; substitutionGroup?: string; movementPattern?: string; name?: string },
  restrictions: string[] | undefined,
): string | null {
  const keys = new Set((restrictions || []).map((x) => normalizeArmInjuryKey(String(x))).filter(Boolean));
  const regions = new Set(armBodyRegionsForExercise(ex));
  const priority: ArmBodyRegion[] = ['wrist', 'forearm', 'elbow', 'shoulder', 'hand'];
  for (const region of priority) {
    if (keys.has(region) && regions.has(region)) return region;
  }
  return null;
}

function sideSetsOf(wk: any): number {
  let s = 0;
  for (const sess of wk?.sessions || [])
    for (const ex of sess?.exercises || []) if (ex.muscle === 'side_pressure') s += Number(ex.sets) || 0;
  return s;
}

/** Целевой (не промодулированный недельным множителем) объём side: sets / weekMult. */
function sideTargetOf(wk: any): number {
  const raw = sideSetsOf(wk);
  const mult = Number(wk?.weekMult);
  if (Number.isFinite(mult) && mult > 0.2 && mult <= 1.5) return raw / mult;
  return raw;
}

export function checkHumerusGuard(plan: {
  weeks: Array<{ week: number; sessions: Array<{ exercises: Array<{ muscle: string; sets: number }> }> }>;
}): string[] {
  const warnings: string[] = [];
  for (const wk of plan.weeks) {
    const sideSets = sideSetsOf(wk);
    if (wk.week <= 4 && sideSets > 6)
      warnings.push(
        `Н${wk.week}: side_pressure ${sideSets} сетов >6 первые 4 нед — humerus risk (≤3/нед рекомендовано)`,
      );
    if (sideSets > 9) warnings.push(`Н${wk.week}: side_pressure ${sideSets} сетов — превышен cap 9`);
  }
  // прогрессия ≤10%/нед между ЦЕЛЕВЫМИ объёмами (с нормализацией микро-цикла).
  // Аудит 2026-10 было→стало: сравнивались сырые сеты недель, а билдер масштабирует их
  // weekMult (moderate 1.0 / heavy 0.85 / stress 0.55 / deload 0.6 / peaking 0.45) —
  // возврат со stress на moderate давал «+82% >10%/нед» в плане, где ничего не выросло.
  for (let i = 1; i < plan.weeks.length; i++) {
    const prev = sideTargetOf(plan.weeks[i - 1]);
    const cur = sideTargetOf(plan.weeks[i]);
    if (prev > 0 && cur > prev * 1.11)
      warnings.push(
        `Н${plan.weeks[i].week}: ${ARM_MUSCLE_RU.side_pressure || 'боковое давление'} прогрессия ${((cur / prev) * 100 - 100).toFixed(0)}% >10%/нед`,
      );
  }
  return warnings;
}

export function checkWristBalance(plan: {
  weeks: Array<{ sessions: Array<{ exercises: Array<{ muscle: string; sets: number }> }> }>;
}): string[] {
  const warnings: string[] = [];
  for (const wk of (plan as any).weeks) {
    let pron = 0,
      sup = 0,
      flex = 0,
      ext = 0,
      ulnar = 0,
      radial = 0;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'pronators') pron += ex.sets;
        if (ex.muscle === 'supinators') sup += ex.sets;
        if (ex.muscle === 'wrist_flexors') flex += ex.sets;
        if (ex.muscle === 'wrist_extensors') ext += ex.sets;
        if (ex.muscle === 'ulnar_deviators') ulnar += ex.sets;
        if (ex.muscle === 'radial_deviators') radial += ex.sets;
      }
    if (pron > 0 && sup > 0 && Math.max(pron, sup) / Math.max(1, Math.min(pron, sup)) > 1.5)
      warnings.push(`Н${wk.week}: pron/sup ${pron}/${sup} >1.5× — добавить антагонист`);
    if (flex > 0 && ext > 0 && Math.max(flex, ext) / Math.max(1, Math.min(flex, ext)) > 1.5)
      warnings.push(`Н${wk.week}: flex/ext ${flex}/${ext} >1.5×`);
    if (ulnar > 0 && radial > 0 && Math.max(ulnar, radial) / Math.max(1, Math.min(ulnar, radial)) > 2)
      warnings.push(`Н${wk.week}: ulnar/radial ${ulnar}/${radial} >2×`);
    // новички: hook первые 3 недели запрещён (UCL)
    const level = String((plan as any).level || '');
    if ((!level || level === 'beginner') && wk.week <= 3 && pron > 0 && sup > 6)
      warnings.push(`Н${wk.week}: sup ${sup} >6 первые 3н — hook UCL риск (новичкам только toproll)`);
  }
  return warnings;
}

export function checkUCLGuard(plan: {
  weeks: Array<{
    week: number;
    sessions: Array<{ exercises: Array<{ muscle: string; sets: number; substitutionGroup?: string }> }>;
  }>;
  level?: string;
}): string[] {
  const warnings: string[] = [];
  const isBeginner = (plan as any).level === 'beginner';
  for (const wk of plan.weeks) {
    let pron = 0,
      sup = 0,
      side = 0;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'pronators') pron += ex.sets;
        if (ex.muscle === 'supinators') sup += ex.sets;
        if (ex.muscle === 'side_pressure') side += ex.sets;
      }
    if (isBeginner && wk.week <= 3 && side > 2)
      warnings.push(`Н${wk.week}: UCL — новичкам side_pressure ≤2 первые 3н (hook запрещён, только toproll)`);
    if (pron > 0 && sup === 0 && pron >= 6)
      warnings.push(`Н${wk.week}: UCL pron ${pron} без sup — добавить супинацию (GripBoard каждый сессион)`);
    if (side > 0 && pron === 0 && sup === 0)
      warnings.push(`Н${wk.week}: side_pressure без ротации — добавить pron/sup баланс`);
  }
  return warnings;
}

export function checkShoulderGuard(plan: {
  weeks: Array<{
    sessions: Array<{ exercises: Array<{ muscle: string; sets: number; repsRange?: [number, number]; rir?: number }> }>;
  }>;
}): string[] {
  const warnings: string[] = [];
  for (const wk of (plan as any).weeks) {
    let shoulder = 0,
      badRir = 0;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'shoulder_stab') {
          shoulder += ex.sets;
          if ((ex.rir ?? 3) < 2) badRir++;
          if (ex.repsRange && ex.repsRange[1] < 12)
            warnings.push(
              `Н${wk.week}: shoulder_stab ${ex.repsRange[0]}-${ex.repsRange[1]} <12 — нужно high-rep 12-20 (защита плеча)`,
            );
        }
      }
    if (shoulder > 0 && shoulder < 4)
      warnings.push(`Н${wk.week}: shoulder_stab ${shoulder} <4 — мало для защиты плеча (нужно ≥4)`);
    if (badRir > 0) warnings.push(`Н${wk.week}: shoulder_stab RIR<2 — не до отказа (high-rep, RIR≥2)`);
  }
  return warnings;
}

export function checkTendonGuard(plan: {
  weeks: Array<{ week: number; sessions: Array<{ exercises: Array<{ muscle: string; sets: number }> }> }>;
  level?: string;
}): string[] {
  // 28.11.2026: модель tendon-бюджета (§5 п.10) — лимит уровня применяется только
  // к КОНДИЦИОНИРОВАНИЮ (изометрия/холды/HSR), а спортивная работа (стол, тяжёлые
  // пронации/кисть) идёт отдельным счётчиком без выдуманного капа. Раньше сравнивалась
  // сумма всех сетов, и план выглядел перегруженным при нормальной спортивной работе.
  const level = String(plan.level || 'intermediate');
  let peakCond = 0;
  let peakSport = 0;
  let peakWeek = 0;
  let limit = tendonWeeklyLimit(level);
  for (const wk of plan.weeks) {
    const exercises = wk.sessions.flatMap((sess) => sess.exercises);
    const budget = armTendonBudgetFor(exercises as any, level);
    if (budget.conditioningSets > peakCond) {
      peakCond = budget.conditioningSets;
      peakSport = budget.sportSets;
      peakWeek = wk.week;
      limit = budget.limit;
    }
  }
  const warnings: string[] = [];
  if (peakCond > limit)
    warnings.push(
      `Н${peakWeek}: кондиционирование сухожилий ${peakCond} > лимита ${limit} (внутренняя эвристика, не медицинский порог); спортивная работа ${peakSport} — без валидированного капа.`,
    );
  return warnings;
}
