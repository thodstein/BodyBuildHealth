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
import { ARM_EXERCISES_EN, armExerciseLocale, type ArmLocale } from './arm-exercises-en';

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
/** EN-подпись источника; префикс «каталог ARM» сохранён для совместимости с EN-тестом библиотеки. */
export const ARM_EXERCISE_QUALITY_SOURCE_EN = 'каталог ARM + practice/heuristic (not a medical norm)';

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

const JOINT_EN: Record<ArmJointStress, string> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
};

const TECH_EN: Record<ArmTechnicalDemand, string> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
};

const TRANSFER_EN: Record<ArmTableTransfer, string> = {
  direct: 'direct',
  partial: 'partial',
  general: 'general',
};

const EQUIPMENT_EN: Record<string, string> = {
  dumbbell: 'dumbbell',
  cable: 'cable',
  barbell: 'barbell',
  band: 'resistance band',
  grip_tool: 'grip tool',
  bodyweight: 'bodyweight',
  kettlebell: 'kettlebell',
  machine: 'machine',
};

const GROUP_EN: Record<string, string> = {
  cup_iso: 'cupping',
  pronation: 'pronation',
  supination: 'supination',
  rising: 'rising',
  side_press: 'side pressure',
  back_drag: 'back pressure',
  hook_drag: 'hook drag',
  wrist_ext: 'wrist extension',
  wrist_roll: 'wrist roll',
  ulnar_iso: 'ulnar deviation',
  radial_iso: 'radial deviation',
  hammer: 'hammer',
  reverse_curl: 'reverse curl',
  bicep_curl: 'biceps curl',
  bicep_curl_long: 'biceps curl (long head)',
  bicep_curl_short: 'biceps curl (short head)',
  shoulder_int: 'shoulder internal rotation',
  shoulder_ext: 'shoulder external rotation',
  core_anti: 'core anti-rotation',
  legs_anchor: 'legs anchor',
  grip_support: 'support grip',
  grip_pinch: 'pinch grip',
  grip_crush: 'crush grip',
  thumb_iso: 'thumb',
  pron_sup: 'pronation/supination',
};

const PATTERN_EN: Record<string, string> = {
  cupping: 'cupping',
  pronation: 'pronation',
  supination: 'supination',
  rising: 'rising',
  side_press: 'side pressure',
  back_drag: 'back pressure',
  hook_drag: 'hook drag',
  wrist_extension: 'wrist extension',
  wrist_roll: 'wrist roll',
  ulnar_deviation: 'ulnar deviation',
  radial_deviation: 'radial deviation',
  hammer_curl: 'hammer curl',
  reverse_curl: 'reverse curl',
  bicep_curl: 'biceps curl',
  shoulder_internal: 'shoulder internal rotation',
  shoulder_external: 'shoulder external rotation',
  core_anchor: 'core anti-rotation',
  legs_anchor: 'legs anchor',
  grip_pinch: 'pinch grip',
  grip_crush: 'crush grip',
};

function humanizeEn(map: Record<string, string>, token: string): string {
  return map[token] || token.replace(/[_-]+/g, ' ').trim() || 'general';
}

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

const FALLBACK_QUALITY_EN: Omit<ArmExerciseQuality, 'id' | 'name' | 'muscle' | 'equipment'> = {
  tier: 'B',
  sfr: 3,
  jointStress: 'medium',
  technicalDemand: 'medium',
  tableTransfer: 'general',
  rationale: 'basic catalog estimate — no specific flags',
  source: ARM_EXERCISE_QUALITY_SOURCE_EN,
};

function mapTableTransfer(
  cat: Partial<Exercise>,
  locale: ArmLocale = 'ru',
): { value: ArmTableTransfer; basis: string } {
  const en = locale === 'en';
  const group = typeof cat.substitutionGroup === 'string' ? cat.substitutionGroup.trim() : '';
  const pattern = typeof cat.movementPattern === 'string' ? String(cat.movementPattern).trim() : '';
  if (group && DIRECT_GROUPS.has(group)) {
    return { value: 'direct', basis: en ? `family ${humanizeEn(GROUP_EN, group)}` : `семья ${group}` };
  }
  if (pattern && DIRECT_PATTERNS.has(pattern)) {
    return { value: 'direct', basis: en ? `movement ${humanizeEn(PATTERN_EN, pattern)}` : `движение ${pattern}` };
  }
  if (group && PARTIAL_GROUPS.has(group)) {
    return { value: 'partial', basis: en ? `family ${humanizeEn(GROUP_EN, group)}` : `семья ${group}` };
  }
  if (pattern && PARTIAL_PATTERNS.has(pattern)) {
    return { value: 'partial', basis: en ? `movement ${humanizeEn(PATTERN_EN, pattern)}` : `движение ${pattern}` };
  }
  if (en) {
    return {
      value: 'general',
      basis: group ? `family ${humanizeEn(GROUP_EN, group)} — general` : 'no table family',
    };
  }
  return { value: 'general', basis: group ? `семья ${group} — общая` : 'нет table-семьи' };
}

function mapTechnicalDemand(
  difficulty: string,
  locale: ArmLocale = 'ru',
): { value: ArmTechnicalDemand; basis: string } {
  const en = locale === 'en';
  if (difficulty === 'advanced') {
    return { value: 'high', basis: en ? 'advanced difficulty' : 'difficulty advanced' };
  }
  if (difficulty === 'intermediate') {
    return { value: 'medium', basis: en ? 'intermediate difficulty' : 'difficulty intermediate' };
  }
  if (difficulty === 'beginner') {
    return { value: 'low', basis: en ? 'beginner difficulty' : 'difficulty beginner' };
  }
  return { value: 'medium', basis: en ? 'difficulty not specified' : 'сложность не указана' };
}

function mapJointStress(
  rawJoint: string,
  difficulty: string,
  fatigue: number | null,
  locale: ArmLocale = 'ru',
): { value: ArmJointStress; basis: string } {
  const en = locale === 'en';
  if (rawJoint === 'high') return { value: 'high', basis: en ? 'high joint stress' : 'jointStress high' };
  if (rawJoint === 'med' || rawJoint === 'medium') {
    if (fatigue != null && fatigue >= 8) {
      return {
        value: 'high',
        basis: en ? 'medium joint stress + fatigue ≥ 8 → high' : 'jointStress med + fatigueCost ≥ 8 → high',
      };
    }
    return { value: 'medium', basis: en ? 'medium joint stress' : 'jointStress med' };
  }
  if (rawJoint === 'low') {
    if (difficulty === 'advanced' && fatigue != null && fatigue >= 7) {
      return {
        value: 'medium',
        basis: en ? 'low joint stress + advanced + fatigue ≥ 7 → medium' : 'low + advanced + fatigueCost ≥ 7 → medium',
      };
    }
    return { value: 'low', basis: en ? 'low joint stress' : 'jointStress low' };
  }
  return { value: 'medium', basis: en ? 'no joint stress field → medium' : 'нет поля jointStress → medium' };
}

/**
 * Детерминированный вывод профиля из строки каталога.
 * null — только если нет id; для строки без распознаваемых полей возвращает fallback-строку.
 */
export function deriveArmExerciseQuality(
  cat: Partial<Exercise> | null | undefined,
  locale?: ArmLocale,
): ArmExerciseQuality | null {
  if (!cat || typeof cat !== 'object') return null;
  const loc = armExerciseLocale(locale);
  const en = loc === 'en';
  const id = typeof cat.id === 'string' ? cat.id.trim() : '';
  if (!id) return null;
  const enRow = en ? ARM_EXERCISES_EN[id] : undefined;
  const name = en
    ? enRow?.name || (typeof cat.name === 'string' && cat.name.trim() ? cat.name.trim() : 'not specified')
    : typeof cat.name === 'string' && cat.name.trim()
      ? cat.name.trim()
      : 'не указано';
  const muscle = en
    ? enRow?.targetMuscle ||
      (typeof cat.targetMuscle === 'string' && cat.targetMuscle.trim() ? cat.targetMuscle.trim() : 'not specified')
    : typeof cat.targetMuscle === 'string' && cat.targetMuscle.trim()
      ? cat.targetMuscle.trim()
      : 'не указано';
  const rawEquipment = typeof cat.equipment === 'string' ? cat.equipment.trim() : '';
  const equipment = en
    ? rawEquipment
      ? EQUIPMENT_EN[rawEquipment] || rawEquipment.replace(/_/g, ' ')
      : 'not specified'
    : rawEquipment || 'не указано';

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

  const transfer = mapTableTransfer(cat, loc);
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
    return en
      ? { ...FALLBACK_QUALITY_EN, id, name, muscle, equipment }
      : { ...FALLBACK_QUALITY, id, name, muscle, equipment };
  }

  const tech = mapTechnicalDemand(difficulty, loc);
  const joint = mapJointStress(rawJoint, difficulty, fatigue, loc);

  // SFR-эвристика 1–5: база 2, плюсы за флаги/паузу/низкую усталость, минусы за тяжёлую нагрузку.
  let sfr = 2;
  const sfrNotes: string[] = [];
  if (peak) {
    sfr += 1;
    sfrNotes.push(en ? 'peak +1' : 'пик +1');
  }
  if (stretch) {
    sfr += 1;
    sfrNotes.push(en ? 'stretched phase +1' : 'растянутая фаза +1');
  }
  if (pause >= 2) {
    sfr += 1;
    sfrNotes.push(en ? `pause ${pause}s +1` : `пауза ${pause}с +1`);
  }
  if (fatigue != null) {
    if (fatigue <= 3) {
      sfr += 1;
      sfrNotes.push(en ? `low fatigue ${fatigue} +1` : `низкая усталость ${fatigue} +1`);
    } else if (fatigue >= 7) {
      sfr -= 1;
      sfrNotes.push(en ? `high fatigue ${fatigue} −1` : `высокая усталость ${fatigue} −1`);
    }
  }
  if (rawJoint === 'high') {
    sfr -= 1;
    sfrNotes.push(en ? 'joint stress high −1' : 'jointStress high −1');
  }
  sfr = Math.max(1, Math.min(5, Math.round(sfr)));

  const bonusS = sfr >= 4 && sfr < 5 && peak && stretch && transfer.value === 'direct' && joint.value === 'low';
  const tier: ArmExerciseTier = sfr >= 5 ? 'S' : bonusS ? 'S' : sfr >= 4 ? 'A' : sfr === 3 ? 'B' : 'C';

  if (en) {
    const sfrText = sfrNotes.length > 0 ? `${sfrNotes.join(', ')} → ${sfr}/5` : 'base 2/5 — no flags';
    const rationale =
      `ARM catalog heuristic: SFR ${sfrText}; tier ${tier}` +
      `${bonusS ? ' (SFR 4/5 + peak and stretched phase + direct family + low joint stress)' : ''}; ` +
      `table transfer: ${TRANSFER_EN[transfer.value]} (${transfer.basis}); ` +
      `technique: ${TECH_EN[tech.value]} (${tech.basis}); ` +
      `joint stress: ${JOINT_EN[joint.value]} (${joint.basis}).`;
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
      source: ARM_EXERCISE_QUALITY_SOURCE_EN,
    };
  }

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
    const q = deriveArmExerciseQuality(ex, 'ru') ?? {
      ...FALLBACK_QUALITY,
      id: ex.id,
      name: ex.name || 'не указано',
      muscle: ex.targetMuscle || 'не указано',
      equipment: ex.equipment || 'не указано',
    };
    return [ex.id, q] as const;
  }),
);

const CATALOG_BY_ID = new Map<string, Exercise>(ARM_EXERCISES.map((e) => [e.id, e] as const));

/** Профиль по id; null — если id неизвестен (без шаблонных значений). */
export function armExerciseQuality(id: string, locale?: ArmLocale): ArmExerciseQuality | null {
  if (typeof id !== 'string' || !id) return null;
  if (armExerciseLocale(locale) === 'en') {
    const cat = CATALOG_BY_ID.get(id);
    return cat ? deriveArmExerciseQuality(cat, 'en') : null;
  }
  return Object.prototype.hasOwnProperty.call(ARM_EXERCISE_QUALITY, id) ? ARM_EXERCISE_QUALITY[id] : null;
}

/** Короткая строка для UI: «SFR 4/5 · Tier A · суставы: средний · техника: средняя · стол: прямое · эвристика». */
export function armExerciseQualityLine(q: ArmExerciseQuality | null | undefined, locale?: ArmLocale): string {
  if (!q || typeof q !== 'object') return '';
  if (armExerciseLocale(locale) === 'en') {
    const joint = JOINT_EN[q.jointStress] || String(q.jointStress ?? '');
    const tech = TECH_EN[q.technicalDemand] || String(q.technicalDemand ?? '');
    const transfer = TRANSFER_EN[q.tableTransfer] || String(q.tableTransfer ?? '');
    return `SFR ${q.sfr}/5 · Tier ${q.tier} · joints: ${joint} · technique: ${tech} · table: ${transfer} · heuristic`;
  }
  const joint = JOINT_RU[q.jointStress] || String(q.jointStress ?? '');
  const tech = TECH_RU[q.technicalDemand] || String(q.technicalDemand ?? '');
  const transfer = TRANSFER_RU[q.tableTransfer] || String(q.tableTransfer ?? '');
  return `SFR ${q.sfr}/5 · Tier ${q.tier} · суставы: ${joint} · техника: ${tech} · стол: ${transfer} · эвристика`;
}
