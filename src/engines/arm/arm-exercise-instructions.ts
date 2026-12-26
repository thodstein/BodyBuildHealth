/**
 * arm-exercise-instructions.ts — ARM-R14: полные инструкции выполнения для
 * каждого упражнения каталога ARM (100% покрытие, включая expansion).
 *
 * Все тексты детерминированно выводятся из реальных полей каталога ARM
 * (`src/core/exercise-catalog-arm.ts`) и слоя «что / зачем / ошибка»
 * (`arm-exercise-why.ts`): техника, комментарии, cues, ошибки, canReplace,
 * pauseSeconds/peakContraction/stretchPhase, fatigueCost/jointStress/difficulty.
 *
 * Это методический контент (практика/эвристика проекта), не медицинские
 * назначения и не обещание результата. Безопасность честная: острая боль —
 * остановить упражнение и обратиться к врачу.
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';
import {
  ARM_EXERCISES_EN,
  armExerciseLocale,
  armExerciseName,
  armExerciseTargetMuscle,
  type ArmLocale,
} from './arm-exercises-en';
import { armExerciseWhy } from './arm-exercise-why';

export interface ArmExerciseInstruction {
  id: string;
  /** Исходное положение и снаряд. */
  setup: string;
  /** Как выполнять движение. */
  execution: string;
  /** Дыхание во время подхода. */
  breathing: string;
  /** 2–5 технических подсказок. */
  cues: string[];
  /** Типичные ошибки (≥1). */
  mistakes: string[];
  /** Меры безопасности (≥1, включая правило «боль → стоп/врач»). */
  safety: string[];
  /** Доступные альтернативы из canReplace/той же семьи (≥1). */
  alternatives: string[];
  /** Ориентир отдыха между подходами. */
  rest: string;
  /** Темп и акценты (пауза/пик/растянутая фаза). */
  tempo: string;
  /** Источник методики/техники. */
  source: string;
  /** Уровень опоры: практика с PMID/DOI, эвристика или метод проекта. */
  evidence: 'practice' | 'heuristic' | 'project_method';
}

const EQUIPMENT_RU: Record<string, string> = {
  dumbbell: 'гантель',
  cable: 'блок',
  barbell: 'штанга',
  band: 'резиновая лента',
  grip_tool: 'спец-снаряд хвата',
  bodyweight: 'собственный вес',
  kettlebell: 'гиря',
  machine: 'тренажёр',
};

const EQUIPMENT_EN: Record<string, string> = {
  dumbbell: 'dumbbell',
  cable: 'cable',
  barbell: 'barbell',
  band: 'resistance band',
  grip_tool: 'grip-specific implement',
  bodyweight: 'bodyweight',
  kettlebell: 'kettlebell',
  machine: 'machine',
};

function equipmentEn(raw: unknown): string {
  const key = String(raw ?? '').trim();
  if (!key) return 'implement';
  return EQUIPMENT_EN[key] || key.replace(/_/g, ' ');
}

const CATALOG_BY_ID = new Map<string, Exercise>(ARM_EXERCISES.map((e) => [e.id, e] as const));

function asSentence(raw: unknown): string {
  const text = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function firstNonEmpty(...values: unknown[]): string {
  for (const v of values) {
    const s = String(v ?? '').trim();
    if (s) return s;
  }
  return '';
}

function uniq(list: string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const s = raw.trim();
    if (!s) continue;
    if (out.some((x) => x.toLowerCase() === s.toLowerCase())) continue;
    out.push(s);
  }
  return out;
}

function buildCues(ex: Exercise, locale: ArmLocale = 'ru'): string[] {
  const why = armExerciseWhy(ex.id, locale);
  const raw = Array.isArray(why?.cues) ? why.cues : [];
  const cues = uniq(raw.map((c) => String(c ?? '').trim()).filter((c) => c.length > 0)).slice(0, 5);
  if (cues.length >= 2) return cues;
  const en = locale === 'en';
  const target = en
    ? firstNonEmpty(armExerciseTargetMuscle(ex.id, 'en'), armExerciseName(ex.id, 'en'), ex.id)
    : firstNonEmpty(ex.targetMuscle, ex.name, ex.id);
  const fallback = uniq([
    ...cues,
    en ? `Target: ${target}` : `Цель: ${target}`,
    en ? 'Controlled range without jerking' : 'Контроль амплитуды без рывка',
    en ? 'Keep technique under control' : 'Держать технику под контролем',
  ]).slice(0, 5);
  return fallback;
}

function splitMistakes(raw: unknown, locale: ArmLocale = 'ru'): string[] {
  const text = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) {
    return [locale === 'en' ? 'Jerky work and loss of technique control' : 'Работа на рывке и потеря контроля техники'];
  }
  const parts = text
    .split(/;\s*|,\s*/)
    .map((s) => s.replace(/[.;]+$/g, '').trim())
    .filter((s) => s.length > 0);
  const out = uniq(parts);
  if (out.length > 0) return out;
  return [asSentence(text)];
}

function buildSafety(ex: Exercise, locale: ArmLocale = 'ru'): string[] {
  const en = locale === 'en';
  const safety: string[] = [];
  const joint = String(ex.jointStress || '').toLowerCase();
  const diff = String(ex.difficulty || '').toLowerCase();
  const sg = String(ex.substitutionGroup || '').toLowerCase();
  const mp = String(ex.movementPattern || '').toLowerCase();
  const isSide = sg.includes('side_press') || mp.includes('side_press');
  if (joint === 'high' || isSide) {
    safety.push(
      en
        ? 'Side/high shoulder pressure: progress by no more than ~10% per week, work at RIR no lower than 2 and avoid jerking.'
        : 'Боковое/высокое давление на плечо: прогрессия не более ~10% в неделю, работать с RIR не ниже 2 и без рывка.',
    );
  } else if (joint === 'med' || joint === 'medium') {
    safety.push(
      en
        ? 'Medium joint stress: do not train to failure; control the elbow and wrist through the full range of motion.'
        : 'Суставная нагрузка средняя: не идти в отказ, контролировать локоть и кисть на всей амплитуде.',
    );
  } else {
    safety.push(
      en
        ? 'Low joint stress: warm up the wrist and elbow before working sets.'
        : 'Суставная нагрузка низкая: разогреть кисть и локоть перед рабочими подходами.',
    );
  }
  if (diff === 'advanced') {
    safety.push(
      en
        ? 'Advanced technique: first master the preparatory variation with reduced weight.'
        : 'Продвинутая техника: сначала освоить подготовительный вариант со сниженным весом.',
    );
  } else if (diff === 'beginner') {
    safety.push(
      en
        ? 'Beginner level: prioritize clean technique and add weight gradually.'
        : 'Новичковый уровень: приоритет чистой технике, вес добавлять постепенно.',
    );
  }
  if (String(ex.equipment || '') === 'grip_tool') {
    safety.push(
      en
        ? 'Grip-specific implement: check the condition of handles and strap; hands should be dry.'
        : 'Спец-снаряд хвата: проверить состояние ручек и ремня, ладони должны быть сухими.',
    );
  }
  safety.push(
    en
      ? 'Stop the exercise and consult a doctor if you feel sharp pain in the elbow, wrist or shoulder.'
      : 'При острой боли в локте, кисти или плече — остановить упражнение и обратиться к врачу.',
  );
  return uniq(safety);
}

function buildAlternatives(ex: Exercise, locale: ArmLocale = 'ru'): string[] {
  const en = locale === 'en';
  const out: string[] = [];
  for (const rawId of ex.canReplace || []) {
    const alt = CATALOG_BY_ID.get(String(rawId));
    if (!alt || alt.id === ex.id) continue;
    out.push(en ? armExerciseName(alt.id, 'en') : `${alt.name} (${alt.id})`);
  }
  if (out.length === 0) {
    const sg = String(ex.substitutionGroup || '').toLowerCase();
    for (const alt of ARM_EXERCISES) {
      if (alt.id === ex.id) continue;
      if (String(alt.substitutionGroup || '').toLowerCase() === sg) {
        out.push(en ? armExerciseName(alt.id, 'en') : `${alt.name} (${alt.id})`);
      }
      if (out.length >= 4) break;
    }
  }
  if (out.length === 0) {
    out.push(
      en
        ? `Pick an available exercise for the same muscle group: ${firstNonEmpty(
            armExerciseTargetMuscle(ex.id, 'en'),
            armExerciseName(ex.id, 'en'),
          )}`
        : `Подобрать доступное упражнение той же мышечной группы: ${firstNonEmpty(ex.targetMuscle, ex.name)}`,
    );
  }
  return uniq(out).slice(0, 4);
}

function buildRest(ex: Exercise, locale: ArmLocale = 'ru'): string {
  const en = locale === 'en';
  const raw = Number(ex.fatigueCost);
  const fatigue = Number.isFinite(raw) && raw > 0 ? raw : 0;
  const sg = String(ex.substitutionGroup || '').toLowerCase();
  const isHeavySideOrGrip = sg.includes('side_press') || sg.includes('grip_');
  let range = en ? '60–90 s' : '60–90 с';
  if (isHeavySideOrGrip && fatigue >= 7) range = en ? '120–180 s' : '120–180 с';
  else if (fatigue >= 7) range = en ? '90–120 s' : '90–120 с';
  else if (fatigue >= 5) range = en ? '60–90 s' : '60–90 с';
  else if (fatigue >= 3) range = en ? '45–60 s' : '45–60 с';
  else if (fatigue > 0) range = en ? '30–45 s' : '30–45 с';
  if (en) return `Rest ${range} between sets (heuristic based on catalog fatigue cost ${fatigue}/10).`;
  return `Отдых ${range} между подходами (эвристика по fatigueCost ${fatigue}/10 каталога ARM).`;
}

function buildTempo(ex: Exercise, locale: ArmLocale = 'ru'): string {
  const en = locale === 'en';
  const why = armExerciseWhy(ex.id, locale);
  const tempo = firstNonEmpty(why?.tempo, en ? 'no pause' : 'без паузы');
  const pause = Number(ex.pauseSeconds);
  const hasPause = Number.isFinite(pause) && pause > 0;
  const pauseNote = en ? (hasPause ? `pause ${pause} s` : 'no pause') : hasPause ? `пауза ${pause} с` : 'без паузы';
  const flags: string[] = [];
  if (ex.peakContraction === true) flags.push(en ? 'peak contraction' : 'пиковое сокращение');
  if (ex.stretchPhase === true) flags.push(en ? 'stretched phase' : 'растянутая фаза');
  const flagNote = flags.length > 0 ? flags.join(' · ') : en ? 'no pronounced emphasis' : 'без выраженных акцентов';
  if (en) return `Tempo/emphasis: ${tempo}; ${pauseNote}; catalog flags: ${flagNote}.`;
  return `Темп/акценты: ${tempo}; ${pauseNote}; флаги каталога: ${flagNote}.`;
}

function isStaticExercise(ex: Exercise): boolean {
  return (
    /iso|hold/.test(String(ex.id || '').toLowerCase()) ||
    /iso|hold/.test(String(ex.movementPattern || '').toLowerCase()) ||
    Number(ex.pauseSeconds) >= 3
  );
}

function buildInstructionEn(ex: Exercise): ArmExerciseInstruction {
  const why = armExerciseWhy(ex.id, 'en');
  const en = ARM_EXERCISES_EN[ex.id];
  const name = firstNonEmpty(en?.name, armExerciseName(ex.id, 'en'), ex.id);
  const target = firstNonEmpty(en?.targetMuscle, armExerciseTargetMuscle(ex.id, 'en'), name);
  const equipment = equipmentEn(ex.equipment);
  const technique = firstNonEmpty(en?.technique, ex.technique);
  const comments = firstNonEmpty(en?.comments, ex.comments);
  const setup = `Equipment: ${equipment}. Starting position: ${asSentence(
    technique || `stable position for "${name}" targeting "${target}"`,
  )}`;
  const execution = `Perform "${name}" for "${target}": controlled range of motion and a pause at the target point. Catalog reference: ${asSentence(
    comments || technique || `movement for "${target}"`,
  )}`;
  const breathing = isStaticExercise(ex)
    ? 'Keep breathing steady without holding your breath: do not strain during isometrics; inhale on relaxation and exhale on effort.'
    : 'Inhale on the setup or lowering phase, exhale on effort; do not hold your breath on a rep.';
  const cues = buildCues(ex, 'en');
  const mistakes = splitMistakes(why?.mistakes, 'en');
  const safety = buildSafety(ex, 'en');
  const alternatives = buildAlternatives(ex, 'en');
  const rest = buildRest(ex, 'en');
  const tempo = buildTempo(ex, 'en');
  const source = firstNonEmpty(why?.source, 'ARM catalog / practice');
  const evidence: ArmExerciseInstruction['evidence'] = /PMID|doi/i.test(source) ? 'practice' : 'project_method';
  return {
    id: ex.id,
    setup,
    execution,
    breathing,
    cues,
    mistakes,
    safety,
    alternatives,
    rest,
    tempo,
    source,
    evidence,
  };
}

function buildInstruction(ex: Exercise, locale: ArmLocale = 'ru'): ArmExerciseInstruction {
  if (locale === 'en') return buildInstructionEn(ex);
  const why = armExerciseWhy(ex.id, 'ru');
  const name = firstNonEmpty(ex.name, ex.id);
  const target = firstNonEmpty(ex.targetMuscle, name);
  const equipment = firstNonEmpty(EQUIPMENT_RU[String(ex.equipment || '')], ex.equipment, 'снаряд');
  const technique = firstNonEmpty(ex.technique);
  const comments = firstNonEmpty(ex.comments);
  const setup = `Снаряд: ${equipment}. Исходное положение: ${asSentence(
    technique || `устойчивая позиция для «${name}» на зону «${target}»`,
  )}`;
  const execution = `Выполнить «${name}» на зону «${target}»: контролируемая амплитуда и пауза в целевой точке. Ориентир каталога: ${asSentence(
    comments || technique || `движение на зону «${target}»`,
  )}`;
  const breathing = isStaticExercise(ex)
    ? 'Дыхание ровное без задержки: на статике не тужиться, вдох на расслаблении и выдох на усилии.'
    : 'Вдох на подготовке или опускании, выдох на усилии; не задерживать дыхание на повторе.';
  const cues = buildCues(ex, 'ru');
  const mistakes = splitMistakes(why?.mistakes, 'ru');
  const safety = buildSafety(ex, 'ru');
  const alternatives = buildAlternatives(ex, 'ru');
  const rest = buildRest(ex, 'ru');
  const tempo = buildTempo(ex, 'ru');
  const source = firstNonEmpty(why?.source, 'каталог ARM / практика');
  const evidence: ArmExerciseInstruction['evidence'] = /PMID|doi/i.test(source) ? 'practice' : 'project_method';
  return {
    id: ex.id,
    setup,
    execution,
    breathing,
    cues,
    mistakes,
    safety,
    alternatives,
    rest,
    tempo,
    source,
    evidence,
  };
}

/** Полные инструкции для 100% каталога ARM (детерминированно, без времени/случайности). */
export const ARM_EXERCISE_INSTRUCTIONS: Record<string, ArmExerciseInstruction> = Object.fromEntries(
  ARM_EXERCISES.map((ex) => [ex.id, buildInstruction(ex, 'ru')] as const),
);

/** Инструкция по id; null — если id неизвестен (честно, без шаблона). */
export function armExerciseInstruction(id: string, locale?: ArmLocale): ArmExerciseInstruction | null {
  if (typeof id !== 'string' || !id) return null;
  if (!Object.prototype.hasOwnProperty.call(ARM_EXERCISE_INSTRUCTIONS, id)) return null;
  if (armExerciseLocale(locale) === 'en') {
    const ex = CATALOG_BY_ID.get(id);
    return ex ? buildInstruction(ex, 'en') : null;
  }
  return ARM_EXERCISE_INSTRUCTIONS[id];
}

/** Все id, для которых есть инструкция (для тестов полноты). */
export function armExerciseInstructionIds(): string[] {
  return Object.keys(ARM_EXERCISE_INSTRUCTIONS);
}
