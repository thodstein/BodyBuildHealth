/**
 * arm-exercise-quality.ts — эвристический профиль качества упражнений ARM
 * (SFR-подобная оценка 1–5, суставы, техническая требовательность, перенос на стол).
 *
 * ВАЖНО (честность):
 *  - это НЕ медицинская норма и НЕ доказательные числа;
 *  - все значения детерминированно выводятся из полей каталога ARM
 *    (`ARM_EXERCISES`: peakContraction / stretchPhase / pauseSeconds /
 *    fatigueCost / type / difficulty / jointStress / substitutionGroup /
 *    movementPattern) по правилам ниже;
 *  - форма записи вдохновлена BB SFR DB (sFR 1–5), но ARM-оценки не копируют
 *    BB-числа: это внутренняя эвристика «стимул / усталость».
 *
 * Чистый детерминированный модуль: без системного времени, случайности, storage и UI.
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';

export type ArmExerciseTier = 'S' | 'A' | 'B' | 'C';
export type ArmJointStress = 'low' | 'medium' | 'high';
export type ArmTechnicalDemand = 'low' | 'medium' | 'high';
export type ArmTableTransfer = 'direct' | 'partial' | 'general';

export interface ArmExerciseQuality {
  id: string;
  name: string;
  muscle: string;
  tier: ArmExerciseTier;
  /** SFR-подобная эвристика 1–5: 5 = максимум стимула на минимум усталости (не медицинская норма). */
  sfr: number;
  jointStress: ArmJointStress;
  technicalDemand: ArmTechnicalDemand;
  tableTransfer: ArmTableTransfer;
  equipment: string;
  rationale: string;
  source: string;
}

export const ARM_EXERCISE_QUALITY_SOURCE = 'каталог ARM + практика/эвристика (не медицинская норма)';

const JOINT_RU: Record<ArmJointStress, string> = {
  low: 'низкий',
  medium: 'средний',
  high: 'высокий',
};

const TECH_RU: Record<ArmTechnicalDemand, string> = {
  low: 'низкая',
  medium: 'средняя',
  high: 'высокая',
};

const TRANSFER_RU: Record<ArmTableTransfer, string> = {
  direct: 'прямое',
  partial: 'частичное',
  general: 'общее',
};

/** Table-специфичные семьи (cup/pron/sup/rising/side/back/hook drag) → прямой перенос. */
const DIRECT_GROUPS = new Set(['cup_iso', 'pronation', 'supination', 'rising', 'side_press', 'back_drag', 'hook_drag']);
const DIRECT_PATTERNS = new Set(['cupping', 'pronation', 'supination', 'rising', 'side_press', 'back_drag']);

/** Смежные семьи (сгибатели локтя, кистевые девиации/экстензоры, ротаторы, pinch/crush) → частичный перенос. */
const PARTIAL_GROUPS = new Set([
  'wrist_ext',
  'wrist_roll',
  'ulnar_iso',
  'radial_iso',
  'hammer',
  'reverse_curl',
  'bicep_curl',
  'bicep_curl_long',
  'bicep_curl_short',
  'shoulder_int',
  'shoulder_ext',
  'core_anti',
  'thumb_iso',
  'grip_pinch',
  'grip_crush',
  'pron_sup',
]);
const PARTIAL_PATTERNS = new Set([
  'wrist_extension',
  'ulnar_deviation',
  'radial_deviation',
  'hammer_curl',
  'shoulder_internal',
  'core_anchor',
  'grip_pinch',
  'grip_crush',
]);

const FALLBACK_QUALITY: Omit<ArmExerciseQuality, 'id' | 'name' | 'muscle' | 'equipment'> = {
  tier: 'B',
  sfr: 3,
  jointStress: 'medium',
  technicalDemand: 'medium',
  tableTransfer: 'general',
  rationale: 'базовая оценка по каталогу — нет специфичных флагов',
  source: ARM_EXERCISE_QUALITY_SOURCE,
};

function mapTableTransfer(cat: Partial<Exercise>): { value: ArmTableTransfer; basis: string } {
  const group = typeof cat.substitutionGroup === 'string' ? cat.substitutionGroup.trim() : '';
  const pattern = typeof cat.movementPattern === 'string' ? String(cat.movementPattern).trim() : '';
  if (group && DIRECT_GROUPS.has(group)) return { value: 'direct', basis: `семья ${group}` };
  if (pattern && DIRECT_PATTERNS.has(pattern)) return { value: 'direct', basis: `движение ${pattern}` };
  if (group && PARTIAL_GROUPS.has(group)) return { value: 'partial', basis: `семья ${group}` };
  if (pattern && PARTIAL_PATTERNS.has(pattern)) return { value: 'partial', basis: `движение ${pattern}` };
  return { value: 'general', basis: group ? `семья ${group} — общая` : 'нет table-семьи' };
}

function mapTechnicalDemand(difficulty: string): { value: ArmTechnicalDemand; basis: string } {
  if (difficulty === 'advanced') return { value: 'high', basis: 'difficulty advanced' };
  if (difficulty === 'intermediate') return { value: 'medium', basis: 'difficulty intermediate' };
  if (difficulty === 'beginner') return { value: 'low', basis: 'difficulty beginner' };
  return { value: 'medium', basis: 'сложность не указана' };
}

function mapJointStress(
  rawJoint: string,
  difficulty: string,
  fatigue: number | null,
): { value: ArmJointStress; basis: string } {
  if (rawJoint === 'high') return { value: 'high', basis: 'jointStress high' };
  if (rawJoint === 'med' || rawJoint === 'medium') {
    if (fatigue != null && fatigue >= 8) {
      return { value: 'high', basis: 'jointStress med + fatigueCost ≥ 8 → high' };
    }
    return { value: 'medium', basis: 'jointStress med' };
  }
  if (rawJoint === 'low') {
    if (difficulty === 'advanced' && fatigue != null && fatigue >= 7) {
      return { value: 'medium', basis: 'low + advanced + fatigueCost ≥ 7 → medium' };
    }
    return { value: 'low', basis: 'jointStress low' };
  }
  return { value: 'medium', basis: 'нет поля jointStress → medium' };
}

/**
 * Детерминированный вывод профиля из строки каталога.
 * null — только если нет id; для строки без распознаваемых полей возвращает fallback-строку.
 */
export function deriveArmExerciseQuality(cat: Partial<Exercise> | null | undefined): ArmExerciseQuality | null {
  if (!cat || typeof cat !== 'object') return null;
  const id = typeof cat.id === 'string' ? cat.id.trim() : '';
  if (!id) return null;
  const name = typeof cat.name === 'string' && cat.name.trim() ? cat.name.trim() : 'не указано';
  const muscle =
    typeof cat.targetMuscle === 'string' && cat.targetMuscle.trim() ? cat.targetMuscle.trim() : 'не указано';
  const equipment = typeof cat.equipment === 'string' && cat.equipment.trim() ? cat.equipment.trim() : 'не указано';

  const rawJoint = typeof cat.jointStress === 'string' ? cat.jointStress.trim().toLowerCase() : '';
  const knownJoint = rawJoint === 'low' || rawJoint === 'med' || rawJoint === 'medium' || rawJoint === 'high';
  const fatigueNum = Number(cat.fatigueCost);
  const fatigue = Number.isFinite(fatigueNum) && fatigueNum > 0 ? fatigueNum : null;
  const type = typeof cat.type === 'string' ? cat.type.trim().toLowerCase() : '';
  const knownType = type === 'compound' || type === 'isolation';
  const difficulty = typeof cat.difficulty === 'string' ? cat.difficulty.trim().toLowerCase() : '';
  const knownDifficulty = difficulty === 'beginner' || difficulty === 'intermediate' || difficulty === 'advanced';
  const peak = cat.peakContraction === true;
  const stretch = cat.stretchPhase === true;
  const pauseRaw = Number(cat.pauseSeconds);
  const pause = Number.isFinite(pauseRaw) && pauseRaw > 0 ? pauseRaw : 0;

  const transfer = mapTableTransfer(cat);
  const hasSignal =
    knownJoint ||
    fatigue != null ||
    knownType ||
    knownDifficulty ||
    peak ||
    stretch ||
    pause > 0 ||
    transfer.value !== 'general';
  if (!hasSignal) {
    return { ...FALLBACK_QUALITY, id, name, muscle, equipment };
  }

  const tech = mapTechnicalDemand(difficulty);
  const joint = mapJointStress(rawJoint, difficulty, fatigue);

  // SFR-эвристика 1–5: база 2, плюсы за флаги/паузу/низкую усталость, минусы за тяжёлую нагрузку.
  let sfr = 2;
  const sfrNotes: string[] = [];
  if (peak) {
    sfr += 1;
    sfrNotes.push('пик +1');
  }
  if (stretch) {
    sfr += 1;
    sfrNotes.push('растянутая фаза +1');
  }
  if (pause >= 2) {
    sfr += 1;
    sfrNotes.push(`пауза ${pause}с +1`);
  }
  if (fatigue != null) {
    if (fatigue <= 3) {
      sfr += 1;
      sfrNotes.push(`низкая усталость ${fatigue} +1`);
    } else if (fatigue >= 7) {
      sfr -= 1;
      sfrNotes.push(`высокая усталость ${fatigue} −1`);
    }
  }
  if (rawJoint === 'high') {
    sfr -= 1;
    sfrNotes.push('jointStress high −1');
  }
  sfr = Math.max(1, Math.min(5, Math.round(sfr)));

  const bonusS = sfr >= 4 && sfr < 5 && peak && stretch && transfer.value === 'direct' && joint.value === 'low';
  const tier: ArmExerciseTier = sfr >= 5 ? 'S' : bonusS ? 'S' : sfr >= 4 ? 'A' : sfr === 3 ? 'B' : 'C';

  const sfrText = sfrNotes.length > 0 ? `${sfrNotes.join(', ')} → ${sfr}/5` : 'базовые 2/5 — флагов нет';
  const rationale =
    `Эвристика каталога ARM: SFR ${sfrText}; tier ${tier}` +
    `${bonusS ? ' (SFR 4/5 + пик и растянутая фаза + прямое семейство + низкие суставы)' : ''}; ` +
    `перенос на стол: ${TRANSFER_RU[transfer.value]} (${transfer.basis}); ` +
    `техника: ${TECH_RU[tech.value]} (${tech.basis}); ` +
    `суставы: ${JOINT_RU[joint.value]} (${joint.basis}).`;

  return {
    id,
    name,
    muscle,
    tier,
    sfr,
    jointStress: joint.value,
    technicalDemand: tech.value,
    tableTransfer: transfer.value,
    equipment,
    rationale,
    source: ARM_EXERCISE_QUALITY_SOURCE,
  };
}

/** Профиль качества для каждого упражнения каталога ARM (все id, fallback для пустых строк). */
export const ARM_EXERCISE_QUALITY: Record<string, ArmExerciseQuality> = Object.fromEntries(
  ARM_EXERCISES.map((ex) => {
    const q = deriveArmExerciseQuality(ex) ?? {
      ...FALLBACK_QUALITY,
      id: ex.id,
      name: ex.name || 'не указано',
      muscle: ex.targetMuscle || 'не указано',
      equipment: ex.equipment || 'не указано',
    };
    return [ex.id, q] as const;
  }),
);

/** Профиль по id; null — если id неизвестен (без шаблонных значений). */
export function armExerciseQuality(id: string): ArmExerciseQuality | null {
  if (typeof id !== 'string' || !id) return null;
  return Object.prototype.hasOwnProperty.call(ARM_EXERCISE_QUALITY, id) ? ARM_EXERCISE_QUALITY[id] : null;
}

/** Короткая строка для UI: «SFR 4/5 · Tier A · суставы: средний · техника: средняя · стол: прямое · эвристика». */
export function armExerciseQualityLine(q: ArmExerciseQuality | null | undefined): string {
  if (!q || typeof q !== 'object') return '';
  const joint = JOINT_RU[q.jointStress] || String(q.jointStress ?? '');
  const tech = TECH_RU[q.technicalDemand] || String(q.technicalDemand ?? '');
  const transfer = TRANSFER_RU[q.tableTransfer] || String(q.tableTransfer ?? '');
  return `SFR ${q.sfr}/5 · Tier ${q.tier} · суставы: ${joint} · техника: ${tech} · стол: ${transfer} · эвристика`;
}
