/**
 * combat-exercise-links.ts — P1-4/P2-3: связь библиотеки упражнений с планом,
 * контекст допустимости (инвентарь/травмы/исключения) и выбор спорта для
 * существующей «Видео-лаборатории» (без выдуманных боевых видео-метрик).
 */
import type { CombatPlan } from './combat.types';
import type { CombatExerciseLibraryEntry } from './combat-exercise-library';

export interface CombatExerciseUsage {
  week: number;
  day: number;
  sets: number;
}

/** Где упражнение (по id) встречается в плане: недели/дни/подходы. Пусто — не используется. */
export function combatExerciseUsage(plan: CombatPlan | null | undefined, exerciseId: string): CombatExerciseUsage[] {
  const id = String(exerciseId || '');
  if (!plan || !id || !Array.isArray(plan.weeksData)) return [];
  const out: CombatExerciseUsage[] = [];
  for (const wk of plan.weeksData) {
    const wkNum = Math.trunc(Number(wk?.week)) || 0;
    if (!wkNum) continue;
    for (const sess of Array.isArray(wk?.sessions) ? wk.sessions : []) {
      const sets = (Array.isArray(sess?.exercises) ? sess.exercises : [])
        .filter((e: any) => String(e?.id || '') === id)
        .reduce((a: number, e: any) => a + (Array.isArray(e?.workSets) ? e.workSets.length : Number(e?.sets) || 0), 0);
      if (sets > 0) out.push({ week: wkNum, day: Math.trunc(Number(sess?.day)) || 0, sets });
    }
  }
  return out;
}

/** Контекст ограничений плана для `admitCombatExercise` (инвентарь/травмы/возраст/исключения). */
export function combatAdmitContextFromPlan(plan: CombatPlan | null | undefined): {
  excludedExercises?: string[];
  age?: number;
  injuries?: any[];
  mobilityRestrictions?: any[];
  avoidAxialLoad?: boolean;
  equipment?: string[];
  lowImpactMode?: boolean;
} {
  const snap: any = plan?.inputSnapshot || {};
  return {
    excludedExercises: Array.isArray(snap.excludedExercises) ? snap.excludedExercises : undefined,
    age: typeof snap.age === 'number' ? snap.age : undefined,
    injuries: Array.isArray(snap.injuries) ? snap.injuries : undefined,
    mobilityRestrictions: Array.isArray(snap.mobilityRestrictions) ? snap.mobilityRestrictions : undefined,
    avoidAxialLoad: snap.avoidAxialLoad === true,
    equipment: Array.isArray(snap.equipment) && snap.equipment.length ? snap.equipment : undefined,
    lowImpactMode: snap.lowImpactMode === true,
  };
}

/** Какой спорт выбрать в существующей Видео-лаборатории для техники упражнения. */
export function combatExerciseVideoSport(
  entry: Pick<CombatExerciseLibraryEntry, 'pattern'> | null | undefined,
): 'pl' | 'bb' {
  const p = String(entry?.pattern || '');
  return p === 'squat' || p === 'hinge' || p === 'oly' || p === 'lunge' ? 'pl' : 'bb';
}
