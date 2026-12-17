/**
 * arm-corrective-block.engine.ts — многонедельный корректирующий микро-блок ARM
 * (паритет с BB `bb-corrective-block.engine`, но в арм-домене и без BB-упражнений).
 *
 * Что делает:
 *  - берёт 1–3 мёртвые точки `ARM_WEAK_POINTS` (или ARM-мышцы из `ARM_MUSCLES`,
 *    которые детерминированно мапятся на точки через `ARM_BIOMECH.weakMuscles`);
 *  - упражнения — ТОЛЬКО из существующих пулов `ARM_CORRECTIONS` / `poolWithTopup`
 *    (все id проверены по каталогу `exercise-catalog-arm.ts`);
 *  - фазы по неделям: `learn` → `isometric` → `load` → `integrate` —
 *    консервативная практика/эвристика (не медицинское назначение);
 *  - дозы (сеты/повторы/RIR/intensityPct/hold/tempo) — из `ARM_CORRECTIONS`
 *    через `doseForCauseV2` (уровневые поправки) и `waveSetsFor` (+1 сет в load);
 *  - лимиты — `perExerciseCap` и `sessionLimitsForArm` (упражнения/сеты на блок);
 *    оборудование — `armEquipmentAllows`; травмы — `armInjuryVolumeFactor` /
 *    `armInjuryRepsCap`;
 *  - подсказки — `armExerciseWhy` (если есть), иначе `technique` каталога ARM.
 *
 * Чистые детерминированные функции: без Date / Math.random / storage / UI.
 * Все пороги и числа переиспользованы из существующих ARM-движков; новые
 * методические числа не вводятся.
 */
import { getArmExerciseById } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';
import { ARM_BIOMECH, ARM_WEAK_POINTS, isArmWeakPoint, type ArmWeakPoint } from './arm-biomechanics.engine';
import { ARM_CORRECTIONS, LEGACY_TO_DETAILED, type ArmCorrectionInfo } from './arm-weakpoint-corrections';
import { doseForCauseV2, poolWithTopup, waveSetsFor } from './arm-correction-pro2.engine';
import type { ArmDose } from './arm-correction-dose.engine';
import { armEquipmentAllows } from './arm-builder.engine';
import { armInjuryRepsCap, armInjuryVolumeFactor } from './arm-injury-guard.engine';
import { perExerciseCap, sessionLimitsForArm } from './arm-volume.engine';
import { armExerciseWhy } from './arm-exercise-why';
import { ARM_MUSCLES, isArmMuscle, type ArmLevel } from './arm-types';
import { canonicalizeArmMuscle } from './arm-tendon-sets.engine';

export type ArmCorrectivePhase = 'learn' | 'isometric' | 'load' | 'integrate';

export const ARM_CORRECTIVE_PHASE_ORDER: readonly ArmCorrectivePhase[] = [
  'learn',
  'isometric',
  'load',
  'integrate',
] as const;

export const ARM_CORRECTIVE_PHASE_LABEL: Record<ArmCorrectivePhase, string> = {
  learn: 'техника (learn)',
  isometric: 'изометрия (isometric)',
  load: 'нагрузка (load)',
  integrate: 'интеграция (integrate)',
};

const PHASE_FOCUS_RU: Record<ArmCorrectivePhase, string> = {
  learn: 'техника/постановка движения — практика',
  isometric: 'изометрия/холд — практика',
  load: 'рабочая доза ARM_CORRECTIONS — практика',
  integrate: 'перенос в основную работу/стол — практика',
};

const PHASE_NOTE_RU: Record<ArmCorrectivePhase, string> = {
  learn: 'учим движение без спешки: RIR/повторы из ARM_CORRECTIONS, затем изометрия',
  isometric: 'холд в рабочей позиции: holdSeconds из ARM_CORRECTIONS или 10 с (практика arm-rehab)',
  load: 'рабочая доза: +1 сет по волне waveSetsFor (ARM wave), кап perExerciseCap',
  integrate: 'возврат к базовой дозе и переносу в основную работу/стол',
};

export const ARM_CORRECTIVE_BLOCK_WEEKS = { min: 4, max: 8, default: 6 } as const;
const MAX_WEAK_POINTS = 3;
/** Фолбэк изометрии, если у точки нет holdSeconds: 10 с — практика arm-rehab/arm-biomechanics (не норматив). */
const ISOMETRIC_HOLD_FALLBACK_SEC = 10;

export interface ArmCorrectiveExercise {
  id: string;
  name: string;
  /** Основная мышца точки (первая валидная из ARM_BIOMECH.weakMuscles, ARM_MUSCLES). */
  muscle: string;
  weakPoint: ArmWeakPoint;
  sets: number;
  repsRange: [number, number];
  rir: number;
  holdSeconds?: number;
  /** % от workMax: ARM_CORRECTIONS.intensityPct × 100 (с поправкой doseForCauseV2). */
  loadPct: number;
  tempo?: string;
  cues: string[];
  rationale: string;
  source: string;
  equipment: string;
}

export interface ArmCorrectiveWeek {
  /** Сквозной номер недели (startWeek + индекс). */
  week: number;
  phase: ArmCorrectivePhase;
  focus: string[];
  exercises: ArmCorrectiveExercise[];
  notes: string[];
}

export interface ArmCorrectiveBlockResult {
  weeks: ArmCorrectiveWeek[];
  rationale: string[];
  warnings: string[];
  /** Распознанные и оставленные точки (до 3). */
  weakPoints: ArmWeakPoint[];
}

export interface ArmCorrectiveBlockInput {
  weakPoints: string[] | ArmWeakPoint[];
  level?: ArmLevel | string;
  /** Длина блока 4–8 нед (clamp), по умолчанию 6. */
  weeks?: number;
  discipline?: string;
  /** Доступное оборудование (armEquipmentAllows); пусто/не задано — без фильтра. */
  equipment?: string[];
  /** Травмы формата ArmInjury[] (armInjuryVolumeFactor / armInjuryRepsCap). */
  injuries?: any;
  /** Номер первой недели блока (1-based), по умолчанию 1. */
  startWeek?: number;
}

function clampInt(value: unknown, lo: number, hi: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/**
 * Фаза недели по индексу (0-based) для длины 4–8 нед:
 * первые ~25% — learn, далее isometric, load, хвост — integrate.
 * Разбиение — эвристика/практика, не медицинская норма.
 */
export function armCorrectivePhaseForWeek(index: number, weeks: number): ArmCorrectivePhase {
  const total = clampInt(
    weeks,
    ARM_CORRECTIVE_BLOCK_WEEKS.min,
    ARM_CORRECTIVE_BLOCK_WEEKS.max,
    ARM_CORRECTIVE_BLOCK_WEEKS.default,
  );
  const i = clampInt(index, 0, total - 1, 0);
  const b1 = Math.round(total * 0.25);
  const b2 = Math.round(total * 0.5);
  const b3 = Math.round(total * 0.75);
  if (i < b1) return 'learn';
  if (i < b2) return 'isometric';
  if (i < b3) return 'load';
  return 'integrate';
}

function weaknessMuscles(wp: ArmWeakPoint): string[] {
  const out: string[] = [];
  for (const raw of ARM_BIOMECH[wp]?.weakMuscles || []) {
    const c = canonicalizeArmMuscle(raw);
    if (c && isArmMuscle(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

function resolveWeakPoints(rawList: unknown, warnings: string[]): ArmWeakPoint[] {
  const out: ArmWeakPoint[] = [];
  const add = (wp: ArmWeakPoint) => {
    if (!out.includes(wp)) out.push(wp);
  };
  const list = Array.isArray(rawList) ? rawList : [];
  for (const item of list) {
    const text = String(item ?? '').trim();
    if (!text) continue;
    const low = text.toLowerCase();
    if (isArmWeakPoint(low)) {
      add(low);
      continue;
    }
    // hasOwnProperty: строки вроде 'constructor'/'__proto__' не должны доставать
    // свойства прототипа из таблицы алиасов (review wave 6).
    const legacy = Object.prototype.hasOwnProperty.call(LEGACY_TO_DETAILED, low)
      ? (LEGACY_TO_DETAILED as Record<string, ArmWeakPoint[] | undefined>)[low]
      : undefined;
    if (legacy && legacy.length) {
      legacy.forEach(add);
      continue;
    }
    const muscle = canonicalizeArmMuscle(text);
    if (muscle && typeof muscle === 'string' && isArmMuscle(muscle)) {
      const matched = ARM_WEAK_POINTS.filter((wp) =>
        (ARM_BIOMECH[wp]?.weakMuscles || []).some((m) => canonicalizeArmMuscle(m) === muscle),
      );
      if (matched.length) {
        matched.forEach(add);
        continue;
      }
      warnings.push(`weakPoints: мышца «${text}» (${muscle}) не привязана к мёртвой точке ARM_BIOMECH — отброшена.`);
      continue;
    }
    warnings.push(`weakPoints: «${text}» не из ARM_WEAK_POINTS/ARM_MUSCLES — отброшено.`);
  }
  if (out.length > MAX_WEAK_POINTS) {
    const kept = out.slice(0, MAX_WEAK_POINTS);
    const dropped = out.slice(MAX_WEAK_POINTS);
    warnings.push(
      `weakPoints: больше ${MAX_WEAK_POINTS} точек — оставлены первые ${MAX_WEAK_POINTS} (${kept.join(', ')}); отброшены: ${dropped.join(', ')}.`,
    );
    return kept;
  }
  return out;
}

function cuesFor(id: string, cat: Exercise): string[] {
  const why = armExerciseWhy(id);
  if (why && why.cues?.length) return why.cues.slice(0, 5);
  const technique = String(cat.technique || cat.comments || '').trim();
  return technique ? [technique] : [];
}

function equipmentAllowed(cat: Exercise, equipment: string[]): boolean {
  if (equipment.length === 0) return true;
  return armEquipmentAllows(String(cat.equipment || ''), equipment);
}

function candidateIdsFor(wp: ArmWeakPoint, equipment: string[]): string[] {
  const ids = poolWithTopup(wp);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const cat = getArmExerciseById(id);
    if (!cat) continue;
    if (!equipmentAllowed(cat, equipment)) continue;
    out.push(id);
  }
  return out;
}

interface WeakPointPlan {
  wp: ArmWeakPoint;
  muscle: string;
  muscles: string[];
  candidates: string[];
  dose: ArmDose;
  correction: ArmCorrectionInfo;
  injuryFactor: number;
  repsCap: number | null;
}

function baseDoseFor(wp: ArmWeakPoint, level: string): ArmDose | null {
  const dose = doseForCauseV2(wp, null, { level });
  if (dose) return dose;
  const base = (ARM_CORRECTIONS as Record<string, ArmCorrectionInfo | undefined>)[wp];
  if (!base) return null;
  return {
    sets: base.sets,
    reps: [base.repsRange[0], base.repsRange[1]],
    rir: base.rir,
    intensityPct: base.intensityPct,
    ...(base.holdSeconds != null ? { holdSeconds: base.holdSeconds } : {}),
    ...(base.tempo ? { tempo: base.tempo } : {}),
    adjusted: false,
    note: 'ARM_CORRECTIONS (база)',
  };
}

function exerciseCountForPhase(phase: ArmCorrectivePhase): number {
  return phase === 'load' || phase === 'integrate' ? 2 : 1;
}

function buildExercise(
  wpPlan: WeakPointPlan,
  id: string,
  cat: Exercise,
  phase: ArmCorrectivePhase,
  level: string,
): ArmCorrectiveExercise {
  const base = wpPlan.dose;
  let sets = base.sets;
  if (phase === 'load') sets = waveSetsFor(base.sets, 2);
  else if (phase === 'integrate') sets = waveSetsFor(base.sets, 1);
  const cap = Math.max(1, perExerciseCap(wpPlan.muscle, level));
  sets = Math.max(1, Math.min(cap, sets));
  let repsRange: [number, number] = [base.reps[0], base.reps[1]];
  let holdSeconds: number | undefined;
  if (phase === 'isometric') {
    holdSeconds = base.holdSeconds != null ? base.holdSeconds : ISOMETRIC_HOLD_FALLBACK_SEC;
  }
  // Травма: верхняя граница повторов (armInjuryRepsCap) и объём (armInjuryVolumeFactor).
  if (wpPlan.repsCap != null) {
    const lo = Math.max(1, Math.min(repsRange[0], wpPlan.repsCap));
    const hi = Math.max(lo, Math.min(repsRange[1], wpPlan.repsCap));
    repsRange = [lo, hi];
  }
  if (wpPlan.injuryFactor < 1) {
    sets = Math.max(1, Math.min(cap, Math.round(sets * wpPlan.injuryFactor)));
  }
  const why = armExerciseWhy(id);
  const bio = ARM_BIOMECH[wpPlan.wp];
  const rationaleParts: string[] = [];
  const bioText = bio?.rationale || bio?.biomechanicalReason;
  rationaleParts.push(`Точка ${wpPlan.wp}${bio?.label ? ` (${bio.label})` : ''}${bioText ? `: ${bioText}` : ''}.`);
  rationaleParts.push(`Фаза ${phase} — ${PHASE_FOCUS_RU[phase]} (эвристика).`);
  if (wpPlan.injuryFactor < 1 || wpPlan.repsCap != null) {
    const capPart = wpPlan.repsCap != null ? `, повторы ≤${wpPlan.repsCap}` : '';
    rationaleParts.push(`Травма: объём ×${wpPlan.injuryFactor}${capPart} (armInjury*).`);
  }
  return {
    id,
    name: cat.name,
    muscle: wpPlan.muscle,
    weakPoint: wpPlan.wp,
    sets,
    repsRange,
    rir: base.rir,
    ...(holdSeconds != null ? { holdSeconds } : {}),
    loadPct: Math.round(base.intensityPct * 100),
    ...(base.tempo ? { tempo: base.tempo } : {}),
    cues: cuesFor(id, cat),
    rationale: rationaleParts.join(' '),
    source: why?.source || 'каталог ARM / ARM_CORRECTIONS',
    equipment: String(cat.equipment || ''),
  };
}

/**
 * Собрать корректирующий микро-блок ARM (4–8 нед) по 1–3 мёртвым точкам.
 * Детерминирован: порядок точек/упражнений сохраняется, без Date/Math.random.
 * Пустой/неизвестный вход → `weeks: []` + честные rationale/warnings.
 */
export function buildArmCorrectiveBlock(input: ArmCorrectiveBlockInput): ArmCorrectiveBlockResult {
  const warnings: string[] = [];
  const rationale: string[] = [];
  const src = input && typeof input === 'object' ? input : ({} as ArmCorrectiveBlockInput);
  const levelRaw = String(src.level || 'intermediate').toLowerCase();
  const level =
    levelRaw === 'beginner' || levelRaw === 'advanced' || levelRaw === 'enhanced' ? levelRaw : 'intermediate';
  const discipline = String(src.discipline || '');
  const equipment = Array.isArray(src.equipment)
    ? src.equipment.map((e) => String(e || '').trim()).filter(Boolean)
    : [];
  // Битый вход (не массив) → без травм-фильтра, а не throw в armInjuryVolumeFactor.
  const injuries = Array.isArray(src.injuries) ? src.injuries : [];

  const rawWeeks = src.weeks;
  let weeksCount: number = ARM_CORRECTIVE_BLOCK_WEEKS.default;
  if (rawWeeks != null) {
    const numeric = Number(rawWeeks);
    if (Number.isFinite(numeric)) {
      weeksCount = clampInt(
        numeric,
        ARM_CORRECTIVE_BLOCK_WEEKS.min,
        ARM_CORRECTIVE_BLOCK_WEEKS.max,
        ARM_CORRECTIVE_BLOCK_WEEKS.default,
      );
      if (weeksCount !== Math.round(numeric)) {
        warnings.push(
          `weeks ${rawWeeks} вне ${ARM_CORRECTIVE_BLOCK_WEEKS.min}..${ARM_CORRECTIVE_BLOCK_WEEKS.max} — установлено ${weeksCount}.`,
        );
      }
    } else {
      warnings.push(`weeks «${String(rawWeeks)}» не число — установлено ${weeksCount}.`);
    }
  }
  const startWeekRaw = Number(src.startWeek);
  const startWeek = Number.isFinite(startWeekRaw) && startWeekRaw >= 1 ? Math.round(startWeekRaw) : 1;

  if (!Array.isArray(src.weakPoints) || src.weakPoints.length === 0) {
    const msg = 'weakPoints не заданы — корректирующий блок не построен (weeks: []).';
    return { weeks: [], rationale: [msg], warnings: [msg], weakPoints: [] };
  }

  const weakPoints = resolveWeakPoints(src.weakPoints, warnings);
  if (weakPoints.length === 0) {
    const msg = 'weakPoints не распознаны (ARM_WEAK_POINTS/ARM_MUSCLES) — корректирующий блок не построен (weeks: []).';
    rationale.push(msg);
    return { weeks: [], rationale, warnings, weakPoints: [] };
  }

  const plans: WeakPointPlan[] = [];
  for (const wp of weakPoints) {
    const correction = (ARM_CORRECTIONS as Record<string, ArmCorrectionInfo | undefined>)[wp];
    const dose = baseDoseFor(wp, level);
    const muscles = weaknessMuscles(wp);
    const muscle = muscles[0] || '';
    if (!correction || !dose || !muscle) {
      warnings.push(`Точка ${wp}: нет данных ARM_CORRECTIONS/ARM_BIOMECH — пропущена.`);
      continue;
    }
    // Травма: консервативно минимум по всем валидным мышцам точки.
    let injuryFactor = 1;
    let repsCap: number | null = null;
    for (const m of muscles) {
      injuryFactor = Math.min(injuryFactor, armInjuryVolumeFactor(injuries, m));
      const cap = armInjuryRepsCap(injuries, m);
      if (cap != null) repsCap = repsCap == null ? cap : Math.min(repsCap, cap);
    }
    if (injuryFactor <= 0) {
      warnings.push(`Точка ${wp}: мышца ${muscle} исключена травмой — точка пропущена.`);
      continue;
    }
    if (injuryFactor < 1 || repsCap != null) {
      warnings.push(
        `Точка ${wp}: травма ограничивает объём ×${injuryFactor}${repsCap != null ? `, повторы ≤${repsCap}` : ''} (armInjury*).`,
      );
    }
    const candidates = candidateIdsFor(wp, equipment);
    if (candidates.length === 0) {
      warnings.push(
        `Точка ${wp}: нет доступных упражнений${equipment.length ? ` под оборудование [${equipment.join(', ')}]` : ''} — точка пропущена.`,
      );
      continue;
    }
    plans.push({ wp, muscle, muscles, candidates, dose, correction, injuryFactor, repsCap });
  }

  if (plans.length === 0) {
    const msg = 'Нет доступных корректирующих упражнений (оборудование/травмы/пулы) — блок пуст (weeks: []).';
    rationale.push(msg);
    return { weeks: [], rationale, warnings, weakPoints };
  }

  const limits = sessionLimitsForArm({ level, discipline });
  const bioLabels = plans.map((p) => ARM_BIOMECH[p.wp]?.label || p.wp);
  rationale.push(
    `Точки блока (${plans.length} из ${weakPoints.length}): ${plans.map((p) => `${p.wp} → ${p.muscle}`).join('; ')}.`,
  );
  rationale.push(
    `${weeksCount} нед: фазы ${ARM_CORRECTIVE_PHASE_ORDER.join(' → ')} (консервативная практика/эвристика, не медицинское назначение).`,
  );
  rationale.push(
    'Дозы: ARM_CORRECTIONS + doseForCauseV2 (сеты/повторы/RIR/%) и waveSetsFor (+1 сет в load); лимиты — perExerciseCap/sessionLimitsForArm; оборудование — armEquipmentAllows; травмы — armInjuryVolumeFactor/armInjuryRepsCap.',
  );
  rationale.push('Кю: armExerciseWhy (если есть), иначе technique каталога ARM. Пулы — ARM_CORRECTIONS/poolWithTopup.');
  if (equipment.length)
    rationale.push(`Оборудование: [${equipment.join(', ')}] — упражнения вне списка отфильтрованы.`);
  if (startWeek !== 1) rationale.push(`Нумерация недель с ${startWeek}.`);

  const weekList: ArmCorrectiveWeek[] = [];
  for (let i = 0; i < weeksCount; i++) {
    const phase = armCorrectivePhaseForWeek(i, weeksCount);
    const weekNo = startWeek + i;
    const perPoint = exerciseCountForPhase(phase);
    const notes: string[] = [
      `Неделя ${weekNo} (${i + 1}/${weeksCount}): фаза ${ARM_CORRECTIVE_PHASE_LABEL[phase]} — ${PHASE_NOTE_RU[phase]} (практика/эвристика).`,
    ];
    let exercises: ArmCorrectiveExercise[] = [];

    for (const wpPlan of plans) {
      const picked = wpPlan.candidates.slice(0, perPoint);
      for (const id of picked) {
        const cat = getArmExerciseById(id);
        if (!cat) continue;
        exercises.push(buildExercise(wpPlan, id, cat, phase, level));
      }
    }

    if (exercises.length > limits.maxExercises) {
      const dropped = exercises.length - limits.maxExercises;
      exercises = exercises.slice(0, limits.maxExercises);
      notes.push(`Упражнений урезано до лимита сессии ${limits.maxExercises} (sessionLimitsForArm; снято ${dropped}).`);
    }

    let totalSets = exercises.reduce((sum, ex) => sum + ex.sets, 0);
    if (totalSets > limits.maxSets) {
      const trimmed = exercises.map((ex) => ({ ...ex }));
      for (let idx = trimmed.length - 1; idx >= 0 && totalSets > limits.maxSets; idx--) {
        while (trimmed[idx].sets > 1 && totalSets > limits.maxSets) {
          trimmed[idx].sets -= 1;
          totalSets -= 1;
        }
      }
      while (totalSets > limits.maxSets && trimmed.length > 1) {
        const removed = trimmed.pop() as ArmCorrectiveExercise;
        totalSets -= removed.sets;
      }
      exercises = trimmed;
      notes.push(`Сеты урезаны до лимита сессии ${limits.maxSets} (sessionLimitsForArm).`);
    }

    notes.push(
      `Итого: упражнений ${exercises.length}/${limits.maxExercises}, сетов ${totalSets}/${limits.maxSets} (уровень ${level}${discipline ? `, ${discipline}` : ''}).`,
    );
    const holds = Array.from(new Set(exercises.map((ex) => ex.holdSeconds).filter((h): h is number => h != null)));
    if (holds.length) notes.push(`Холд: ${holds.join('/')} с — holdSeconds из ARM_CORRECTIONS либо практика 10 с.`);

    weekList.push({
      week: weekNo,
      phase,
      focus: [...bioLabels, PHASE_FOCUS_RU[phase]],
      exercises,
      notes,
    });
  }

  return { weeks: weekList, rationale, warnings, weakPoints };
}

/** Список допустимых ARM-мышц для валидации входа (реэкспорт для потребителей UI/тестов). */
export const ARM_CORRECTIVE_MUSCLES: readonly string[] = ARM_MUSCLES;
