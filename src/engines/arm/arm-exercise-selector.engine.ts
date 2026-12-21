/**
 * arm-exercise-selector.engine.ts — ARM-R02: фильтр/скоринг упражнений и
 * применение ограничений выбора (avoidAxialLoad, fewerCompound, оборудование).
 *
 * Новый pure-слой; builder использует applyArmSelectionConstraintsToPlan для
 * пост-проверки (без изменения существующего pickExerciseForMuscle по умолчанию).
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { armExerciseQuality } from './arm-exercise-quality';
import type { ArmBuilderInput, ArmPlan } from './arm-types';

export interface ArmExerciseCandidateOptions {
  equipment?: string[];
  excludeIds?: string[];
  avoidAxialLoad?: boolean;
  fewerCompound?: boolean;
  style?: string;
  level?: string;
}

const AXIAL_RE =
  /squat|deadlift|good_morning|rdl|leg_press|hip_thrust|back_extension|legs_core|anchor|yoke|carry|farmer/i;
const GRIP_TOOL_RE = /grip|хват|hub|pinch|coc|axle|saxon|rolling|thumb|block|silver|excalibur|fatgripz|raptor|country/i;

export function armEquipmentMatches(required: string | undefined, equipment?: string[]): boolean {
  if (!equipment || equipment.length === 0) return true;
  const req = String(required || '').toLowerCase();
  const avail = equipment.map((x) => String(x).toLowerCase());
  if (avail.some((a) => a === req || a.includes(req) || req.includes(a))) return true;
  if (req === 'grip_tool' || req === 'grip') return avail.some((a) => GRIP_TOOL_RE.test(a));
  if (
    req === 'cable' ||
    req === 'machine' ||
    req === 'barbell' ||
    req === 'dumbbell' ||
    req === 'band' ||
    req === 'bodyweight' ||
    req === 'kettlebell'
  ) {
    return avail.includes(req);
  }
  return false;
}

export function armExerciseAllowed(
  ex: (typeof ARM_EXERCISES)[number],
  opts: ArmExerciseCandidateOptions = {},
): boolean {
  if (opts.excludeIds && opts.excludeIds.includes(ex.id)) return false;
  if (!armEquipmentMatches(ex.equipment, opts.equipment)) return false;
  if (
    opts.avoidAxialLoad &&
    AXIAL_RE.test(`${ex.id} ${ex.name} ${ex.movementPattern || ''} ${ex.substitutionGroup || ''}`)
  )
    return false;
  return true;
}

export function scoreArmExerciseCandidate(
  ex: (typeof ARM_EXERCISES)[number],
  opts: ArmExerciseCandidateOptions = {},
): number {
  if (!armExerciseAllowed(ex, opts)) return -Infinity;
  let score = 50;
  const q = armExerciseQuality(ex.id);
  if (q) score += (q.sfr - 3) * 6;
  const style = String(opts.style || '').toLowerCase();
  const text = `${ex.id} ${ex.name} ${ex.movementPattern || ''} ${ex.substitutionGroup || ''}`.toLowerCase();
  if (style === 'hook' && /hook|cup|supinat|biceps|wrist_curl|brachialis/.test(text)) score += 12;
  if (style === 'toproll' && /toproll|pronat|riser|rising|brachioradial|finger/.test(text)) score += 12;
  if (style === 'press' && /press|side|shoulder|triceps|dip/.test(text)) score += 12;
  if (opts.fewerCompound && ex.type === 'compound') score -= 18;
  if (ex.fatigueCost >= 7) score -= 4;
  return score;
}

export function rankArmExerciseCandidates(
  opts: ArmExerciseCandidateOptions = {},
): Array<{ id: string; name: string; score: number }> {
  return ARM_EXERCISES.map((ex) => ({ id: ex.id, name: ex.name, score: scoreArmExerciseCandidate(ex, opts) }))
    .filter((x) => Number.isFinite(x.score))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

const CATALOG_BY_ID = new Map(ARM_EXERCISES.map((ex) => [ex.id, ex] as const));

/**
 * Пост-применение ограничений к готовому ArmPlan:
 *  - avoidAxialLoad: удаляет осевые упражнения (с пометкой) — безопасность/поездка;
 *  - fewerCompound: снижает число сетов на 1 у compound-упражнений (мин. 1) с пометкой.
 * Детерминированно; добавляет строки в rationale. Не вызывает финализатор.
 */
export function applyArmSelectionConstraintsToPlan(plan: ArmPlan, input: ArmBuilderInput): ArmPlan {
  if (!input.avoidAxialLoad && !input.fewerCompound) return plan;
  const notes: string[] = [];
  if (input.avoidAxialLoad) {
    let removed = 0;
    for (const wk of plan.weeks) {
      for (const sess of wk.sessions) {
        const before = sess.exercises.length;
        sess.exercises = sess.exercises.filter((ex) => {
          const cat = ex.exerciseId ? CATALOG_BY_ID.get(ex.exerciseId) : undefined;
          const hay = `${ex.exerciseId || ''} ${ex.name || ''} ${cat?.movementPattern || ''} ${cat?.substitutionGroup || ''}`;
          return !AXIAL_RE.test(hay);
        });
        removed += before - sess.exercises.length;
      }
    }
    if (removed > 0)
      notes.push(`Ограничение осевой нагрузки: исключено упражнений — ${removed} (правило avoidAxialLoad).`);
  }
  if (input.fewerCompound) {
    let changed = 0;
    for (const wk of plan.weeks) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          const cat = ex.exerciseId ? CATALOG_BY_ID.get(ex.exerciseId) : undefined;
          if (cat && (cat.type === 'compound' || cat.fatigueCost >= 7) && ex.sets > 1) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, Math.max(1, ex.sets));
            ex.sets = ex.workSets.length;
            ex.comment = `${ex.comment || ''} Меньше многосуставной нагрузки: −1 сет (fewerCompound).`.trim();
            changed++;
          }
        }
      }
    }
    if (changed > 0) notes.push(`Режим «меньше многосуставных»: снижены сеты у ${changed} упражнений (эвристика).`);
  }
  if (notes.length) {
    plan.rationale = [...(plan.rationale || []), ...notes];
    plan.generationMeta = {
      ...(plan.generationMeta || {}),
      version: 2,
      appliedRules: [
        ...(plan.generationMeta?.appliedRules || []),
        ...(input.avoidAxialLoad ? ['avoidAxialLoad'] : []),
        ...(input.fewerCompound ? ['fewerCompound'] : []),
      ],
    };
  }
  return plan;
}
