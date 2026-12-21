/**
 * arm-plateau-replace.engine.ts — ARM-R16: подбор замены упражнения при плато/застое.
 * Детерминированно выбирает альтернативу из каталога (canReplace / та же группа),
 * не меняет план сам — возвращает предложение для UI/feedback.
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { armExerciseQuality } from './arm-exercise-quality';

export interface ArmPlateauReplaceInput {
  exerciseId: string;
  muscle?: string;
  equipment?: string[];
  excludedIds?: string[];
  stalledWeeks?: number;
}

export interface ArmPlateauReplaceResult {
  exerciseId: string;
  replaceWith: { id: string; name: string } | null;
  alternatives: Array<{ id: string; name: string; score: number }>;
  reason: string;
}

const BY_ID = new Map(ARM_EXERCISES.map((e) => [e.id, e] as const));

export function suggestArmPlateauReplacement(input: ArmPlateauReplaceInput): ArmPlateauReplaceResult {
  const cur = BY_ID.get(input.exerciseId);
  if (!cur) {
    return {
      exerciseId: input.exerciseId,
      replaceWith: null,
      alternatives: [],
      reason: 'Упражнение не найдено в каталоге.',
    };
  }
  const excluded = new Set(input.excludedIds || []);
  excluded.add(cur.id);
  const equipment = input.equipment && input.equipment.length ? input.equipment.map((x) => x.toLowerCase()) : null;
  const cands = ARM_EXERCISES.filter((ex) => {
    if (excluded.has(ex.id)) return false;
    const sameGroup = ex.substitutionGroup && ex.substitutionGroup === cur.substitutionGroup;
    const sameTarget = ex.targetMuscle === cur.targetMuscle;
    const sameMuscle = input.muscle ? ex.targetMuscle === input.muscle : false;
    if (!sameGroup && !sameTarget && !sameMuscle) return false;
    if (equipment && ex.equipment && !equipment.includes(String(ex.equipment).toLowerCase())) return false;
    return true;
  });
  const alternatives = cands
    .map((ex) => {
      let score = 0;
      if (cur.canReplace?.includes(ex.id)) score += 40;
      if (ex.substitutionGroup === cur.substitutionGroup) score += 30;
      if (ex.targetMuscle === cur.targetMuscle) score += 15;
      if (input.muscle && ex.targetMuscle === input.muscle) score += 10;
      const q = armExerciseQuality(ex.id);
      if (q) score += q.sfr * 3;
      if (ex.difficulty && cur.difficulty && ex.difficulty === cur.difficulty) score += 4;
      return { id: ex.id, name: ex.name, score };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const top = alternatives[0] || null;
  const reason = top
    ? `Плато/застой (${input.stalledWeeks ?? '?'} нед): предложена замена ${cur.name} → ${top.name} (та же группа/мышца, SFR-эвристика).`
    : 'Подходящей замены в каталоге нет — снизьте нагрузку/объём или смените вариант вручную.';
  return {
    exerciseId: cur.id,
    replaceWith: top ? { id: top.id, name: top.name } : null,
    alternatives: alternatives.slice(0, 5),
    reason,
  };
}
