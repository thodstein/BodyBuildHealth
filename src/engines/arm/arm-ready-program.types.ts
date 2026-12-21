/**
 * arm-ready-program.types.ts — модель готовой ARM-программы (Path A) и
 * детерминированное развёртывание компактных blueprint-описаний в полный
 * `weeksPlan` (неделя → сессия → упражнение: сеты/повторы или холд/RIR/нагрузка).
 *
 * Инварианты:
 *  - каждый `exerciseId` существует в каталоге `exercise-catalog-arm` (проверяется
 *    при сборке blueprint → ошибка, и линтером каталога в тестах);
 *  - никакого системного времени/случайности — только детерминированные правила;
 *  - provenance честный: `practice`/`project_method` без выдуманных авторов и без
 *    формулировок «доказано/РКИ»;
 *  - нагрузка в weeksPlan — это спецификация (`pctWorkMax`/`bodyweight`/`band`/…),
 *    килограммы появляются только при компиляции из явного `workMax`/`kg`.
 */
import type {
  ArmDayCharacter,
  ArmDiscipline,
  ArmGoal,
  ArmImplement,
  ArmLevel,
  ArmMuscle,
  ArmPhase,
  ArmTechnique,
} from './arm-types';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';
import { estimateArmSessionDuration } from './arm-duration.engine';

export type ArmProgramProvenanceKind = 'official_rules' | 'evidence' | 'practice' | 'project_method';

export interface ArmProgramProvenance {
  kind: ArmProgramProvenanceKind;
  /** Имя тренера/организации — только если оно реально указано в источнике. */
  author?: string;
  /** Публичная ссылка на источник (если есть). */
  url?: string;
  /** ISO-дата проверки (статическая, без системного времени). */
  checkedAt?: string;
  /** Честная пометка (напр. «практика, не медицинская норма»). */
  note: string;
}

export type ArmReadyProgramSegment = 'armwrestling' | 'armlifting' | 'hybrid' | 'special';
export type ArmProgramEquipmentProfile = 'full_gym' | 'home_minimal' | 'travel';
export type ArmReadyProgramRole = 'primary' | 'accessory' | 'table' | 'prehab' | 'test';

export type ArmReadyLoadKind = 'pctWorkMax' | 'pct1rm' | 'kg' | 'bodyweight' | 'band' | 'holdSec' | 'benchmarkPct';

export type ArmReadySessionTag = string;

/** Ключи замеров из `ArmBuilderInput['bench']` (без выдуманных расширений). */
export type ArmBenchmarkKey =
  'wristCurlLb' | 'pronHoldSec' | 'cupHoldSec' | 'cocLevel' | 'rtKg' | 'axleKg' | 'pinchKg' | 'hubKg' | 'sideKg';

export type ArmMuscleKey = ArmMuscle;

export type ArmReadyContraindication =
  | 'acute_pain'
  | 'elbow'
  | 'wrist'
  | 'hand'
  | 'shoulder'
  | 'humerus'
  | 'tendon'
  | 'thumb'
  | 'lower_back'
  | 'pregnancy'
  | 'return_to_load';

export interface ArmReadyLoadSpec {
  kind: ArmReadyLoadKind;
  value?: number;
  exerciseWorkMaxKey?: string;
  note?: string;
}

export interface ArmReadyExercisePrescription {
  exerciseId: string;
  role: ArmReadyProgramRole;
  sets: number;
  repsRange: [number, number] | { holdSec: number };
  rir: number | [number, number];
  restSec?: number;
  tempo?: string;
  load: ArmReadyLoadSpec;
  cues?: string[];
  note?: string;
}

export interface ArmReadySessionPlan {
  dayIndex: number;
  sessionTag: ArmReadySessionTag;
  title: string;
  focus: string;
  durationMin?: number;
  isTable?: boolean;
  exercises: ArmReadyExercisePrescription[];
}

export interface ArmReadyWeekPlan {
  week: number;
  phase: ArmPhase;
  focus: string;
  note?: string;
  sessions: ArmReadySessionPlan[];
}

export interface ArmReadyAdaptationRules {
  allowExact: boolean;
  minWeeks: number;
  maxWeeks: number;
  canScaleVolume: boolean;
  canTrimForTime: boolean;
  canSwapEquipment: boolean;
  canAdaptInjury: boolean;
  canInsertPeaks: boolean;
  protectedBlocks?: string[];
}

export interface ArmReadyProgramRequires {
  benchmarkKeys?: ArmBenchmarkKey[];
  workMaxKeys?: ArmMuscleKey[];
  minLevel?: ArmLevel;
}

export interface ArmReadyProgram {
  id: string;
  /** Сегмент каталога (не путать с discipline: special-программы могут быть armwrestling/hybrid). */
  segment: ArmReadyProgramSegment;
  title: string;
  subtitle?: string;
  discipline: ArmDiscipline;
  goals: ArmGoal[];
  levels: ArmLevel[];
  techniques: ArmTechnique[];
  weeks: number;
  daysPerWeek: number;
  sessionMinutes?: number;
  equipmentProfiles: ArmProgramEquipmentProfile[];
  implements: ArmImplement[];
  requires: ArmReadyProgramRequires;
  contraindications: ArmReadyContraindication[];
  tags: string[];
  provenance: ArmProgramProvenance;
  description: string;
  whyForWhom: string[];
  tradeoffs: string[];
  weeksPlan: ArmReadyWeekPlan[];
  adaptationRules: ArmReadyAdaptationRules;
}

/** ── Blueprint (компактное описание, детерминированно разворачивается в weeksPlan) ── */

export interface ArmBlueprintExercise {
  exerciseId: string;
  role?: ArmReadyProgramRole;
  sets: number;
  reps: [number, number] | { holdSec: number };
  rir: number | [number, number];
  restSec?: number;
  tempo?: string;
  /** Явная спецификация нагрузки; если не задана — выводится из оборудования каталога. */
  load?: ArmReadyLoadSpec;
  /** Для внешних упражнений без явного load: % от workMax (по умолчанию — по характеру сессии). */
  pct?: number;
  cues?: string[];
  note?: string;
}

export interface ArmBlueprintSession {
  sessionTag: ArmReadySessionTag;
  title: string;
  focus: string;
  durationMin?: number;
  isTable?: boolean;
  exercises: ArmBlueprintExercise[];
}

export interface ArmReadyProgramBlueprint {
  id: string;
  segment: ArmReadyProgramSegment;
  title: string;
  subtitle?: string;
  discipline: ArmDiscipline;
  goals: ArmGoal[];
  levels: ArmLevel[];
  techniques: ArmTechnique[];
  weeks: number;
  daysPerWeek: number;
  sessionMinutes?: number;
  equipmentProfiles: ArmProgramEquipmentProfile[];
  implements: ArmImplement[];
  requires?: ArmReadyProgramRequires;
  contraindications: ArmReadyContraindication[];
  tags: string[];
  provenance: ArmProgramProvenance;
  focus: string;
  phases?: ArmPhase[];
  description?: string;
  whyForWhom?: string[];
  tradeoffs?: string[];
  sessions: ArmBlueprintSession[];
  adaptationRules?: Partial<ArmReadyAdaptationRules>;
}

/** ── Справочники каталога (read-only) ── */

const CATALOG_BY_ID = new Map<string, Exercise>();
for (const ex of ARM_EXERCISES) {
  if (ex && typeof ex.id === 'string') CATALOG_BY_ID.set(ex.id, ex);
}
const CATALOG_IDS = new Set<string>(CATALOG_BY_ID.keys());

export function armCatalogIdsReady(): ReadonlySet<string> {
  return CATALOG_IDS;
}

export function armCatalogExerciseForReady(exerciseId: string): Exercise | undefined {
  return CATALOG_BY_ID.get(exerciseId);
}

const SG_TO_ARM_MUSCLE: Record<string, ArmMuscle> = {
  cup_iso: 'wrist_flexors',
  wrist_ext: 'wrist_extensors',
  wrist_roll: 'wrist_flexors',
  pronation: 'pronators',
  supination: 'supinators',
  pron_sup: 'pronators',
  rising: 'risers',
  ulnar_iso: 'ulnar_deviators',
  radial_iso: 'radial_deviators',
  hammer: 'brachialis',
  bicep_curl_long: 'biceps_long',
  bicep_curl_short: 'biceps_long',
  bicep_curl: 'biceps_long',
  reverse_curl: 'brachioradialis',
  side_press: 'side_pressure',
  back_drag: 'back_pressure',
  hook_drag: 'brachialis',
  shoulder_int: 'shoulder_stab',
  shoulder_ext: 'shoulder_stab',
  core_anti: 'core_anchor',
  grip_support: 'grip_support',
  grip_pinch: 'grip_pinch',
  grip_crush: 'grip_crush',
  thumb_iso: 'thumb',
};

const EXERCISE_MUSCLE_OVERRIDES: Record<string, ArmMuscle> = {
  incline_hammer: 'biceps_long',
  hook_drag_cable: 'brachialis',
};

/** Каноническая ARM-мышца упражнения каталога (детерминированно, без догадок по названию). */
export function armMuscleForCatalogExercise(exerciseId: string): ArmMuscle {
  const cat = CATALOG_BY_ID.get(exerciseId);
  if (!cat) throw new Error(`[arm-ready-program] неизвестное упражнение каталога ARM: ${exerciseId}`);
  const override = EXERCISE_MUSCLE_OVERRIDES[exerciseId];
  if (override) return override;
  const sg = String(cat.substitutionGroup || '')
    .trim()
    .toLowerCase();
  const mapped = SG_TO_ARM_MUSCLE[sg];
  if (mapped) return mapped;
  throw new Error(`[arm-ready-program] нет ARM-мышцы для ${exerciseId} (substitutionGroup=${sg || '—'})`);
}

/** Статика по тому же правилу, что в билдере: iso/hold в id или movementPattern. */
export function armCatalogExerciseLooksStatic(exerciseId: string): boolean {
  const cat = CATALOG_BY_ID.get(exerciseId);
  const id = String(exerciseId || '').toLowerCase();
  const mp = String(cat?.movementPattern || '').toLowerCase();
  return /iso|hold/.test(id) || /iso|hold/.test(mp);
}

/** «Стол» по тому же правилу, что в билдере/профилях оборудования. */
export function armCatalogExerciseIsTable(exerciseId: string): boolean {
  const cat = CATALOG_BY_ID.get(exerciseId);
  if (!cat) return false;
  const sg = String(cat.substitutionGroup || '');
  const id = String(cat.id || '');
  return (
    sg.includes('pronation') ||
    sg.includes('supination') ||
    sg === 'cup_iso' ||
    id.includes('hook') ||
    id.includes('lat_drag') ||
    sg === 'rising' ||
    id.includes('table')
  );
}

/** Характер сессии по sessionTag (единый для weeksPlan и компилятора). */
export function armDefaultCharacterForSessionTag(sessionTag: string): ArmDayCharacter {
  const raw = String(sessionTag || '');
  const low = raw.toLowerCase();
  if (low === 'recovery') return 'лёг';
  if (low.includes('tech')) return 'техника';
  if (low.includes('light')) return 'лёг';
  if (
    low.includes('heavy') ||
    low.includes('grip') ||
    low.includes('pinch') ||
    low.includes('crush') ||
    low.includes('hub') ||
    low.includes('pronation') ||
    low.includes('cup') ||
    low.includes('press') ||
    low.includes('back')
  ) {
    return 'тяж';
  }
  return 'памп';
}

export function armDefaultRestForCharacter(character: ArmDayCharacter): number {
  if (character === 'тяж') return 120;
  if (character === 'техника') return 90;
  if (character === 'лёг') return 60;
  return 75;
}

export function armDefaultTempoForCharacter(character: ArmDayCharacter): string {
  if (character === 'тяж') return '2-1-1-0';
  if (character === 'техника') return '3-1-1-2';
  if (character === 'лёг') return '2-0-1-0';
  return '3-1-1-0';
}

export function armDefaultPctForCharacter(character: ArmDayCharacter): number {
  if (character === 'тяж') return 82;
  if (character === 'техника') return 60;
  if (character === 'лёг') return 55;
  return 68;
}

/** Куи/подсказки из каталога (technique/comments), если blueprint не задал свои. */
export function armCuesForExercise(exerciseId: string, cues?: string[]): string[] {
  if (Array.isArray(cues) && cues.length > 0) {
    const cleaned = cues.map((s) => String(s || '').trim()).filter(Boolean);
    if (cleaned.length > 0) return cleaned.slice(0, 5);
  }
  const cat = CATALOG_BY_ID.get(exerciseId);
  const out: string[] = [];
  const technique = String(cat?.technique || '').trim();
  const comments = String((cat as any)?.comments || '').trim();
  if (technique) out.push(technique);
  if (comments && out.length < 2) out.push(comments);
  if (out.length === 0) {
    const name = String(cat?.name || exerciseId).trim();
    out.push(`Техника: ${name}`);
  }
  return out;
}

/** Короткий конструктор упражнения blueprint. */
export function bex(
  exerciseId: string,
  sets: number,
  reps: [number, number] | number | { holdSec: number },
  rir: number | [number, number],
  opts: Omit<Partial<ArmBlueprintExercise>, 'exerciseId' | 'sets' | 'reps' | 'rir'> = {},
): ArmBlueprintExercise {
  const normalized: [number, number] | { holdSec: number } =
    typeof reps === 'number' ? [reps, reps] : Array.isArray(reps) ? [reps[0], reps[1]] : { holdSec: reps.holdSec };
  return { exerciseId, sets, reps: normalized, rir, ...opts };
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizePct(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return Math.max(20, Math.min(100, Math.round(fallback)));
  return Math.max(20, Math.min(100, Math.round(n)));
}

function resolveBlueprintLoad(ex: ArmBlueprintExercise, character: ArmDayCharacter): ArmReadyLoadSpec {
  if (ex.load && typeof ex.load === 'object') {
    const out: ArmReadyLoadSpec = { kind: ex.load.kind };
    if (ex.load.value != null && Number.isFinite(Number(ex.load.value))) out.value = Number(ex.load.value);
    if (ex.load.exerciseWorkMaxKey) out.exerciseWorkMaxKey = String(ex.load.exerciseWorkMaxKey);
    if (ex.load.note) out.note = String(ex.load.note);
    return out;
  }
  const cat = CATALOG_BY_ID.get(ex.exerciseId);
  if (!cat) throw new Error(`[arm-ready-program] неизвестное упражнение каталога ARM: ${ex.exerciseId}`);
  const eq = String(cat.equipment || '')
    .trim()
    .toLowerCase();
  if (eq === 'bodyweight') return { kind: 'bodyweight' };
  if (eq === 'band') return { kind: 'band' };
  const isHold = !Array.isArray(ex.reps);
  const base = armDefaultPctForCharacter(character);
  const pct = ex.pct != null ? normalizePct(ex.pct, base) : Math.max(40, base - (isHold ? 10 : 0));
  return { kind: 'pctWorkMax', value: pct };
}

const PHASE_RU: Record<ArmPhase, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  deload: 'разгрузка',
  peaking: 'пик',
};

/** Детерминированный план фаз по цели/длительности (или явный phases blueprint). */
export function armReadyPhasePlan(weeks: number, goals: ArmGoal[], explicit?: ArmPhase[]): ArmPhase[] {
  const w = Math.max(1, Math.round(Number(weeks) || 1));
  if (Array.isArray(explicit) && explicit.length === w) return explicit.slice();
  const goal = goals[0] || 'strength';
  if (goal === 'peaking') {
    if (w === 1) return ['peaking'];
    if (w === 2) return ['accumulation', 'peaking'];
    if (w === 3) return ['accumulation', 'intensification', 'peaking'];
    const main = w - 2;
    const accThrough = Math.max(1, Math.ceil(main * 0.55));
    const out: ArmPhase[] = [];
    for (let week = 1; week <= w; week++) {
      if (week === w) out.push('peaking');
      else if (week === w - 1) out.push('deload');
      else if (week <= accThrough) out.push('accumulation');
      else out.push('intensification');
    }
    return out;
  }
  if (goal === 'maintenance') {
    const out: ArmPhase[] = [];
    for (let week = 1; week <= w; week++) {
      out.push(w >= 8 && week % 4 === 0 ? 'deload' : 'accumulation');
    }
    return out;
  }
  if (w <= 4) {
    const split = Math.max(1, Math.floor(w / 2));
    return Array.from({ length: w }, (_, i) => (i < split ? 'accumulation' : 'intensification'));
  }
  const out: ArmPhase[] = [];
  for (let week = 1; week <= w; week++) {
    if (week % 4 === 0 && week !== w) out.push('deload');
    else if (week <= Math.ceil(w * 0.6)) out.push('accumulation');
    else out.push('intensification');
  }
  return out;
}

function dayIndexFor(index: number, total: number): number {
  if (total <= 1) return 1;
  if (total >= 7) return Math.min(7, index + 1);
  return Math.min(7, Math.max(1, 1 + Math.round((index * 7) / total)));
}

function expandExerciseForWeek(
  ex: ArmBlueprintExercise,
  character: ArmDayCharacter,
  phase: ArmPhase,
  goal: ArmGoal,
): ArmReadyExercisePrescription {
  const cat = CATALOG_BY_ID.get(ex.exerciseId);
  if (!cat) throw new Error(`[arm-ready-program] неизвестное упражнение каталога ARM: ${ex.exerciseId}`);
  const baseSets = Math.max(1, Math.round(Number(ex.sets) || 1));
  const sets =
    phase === 'deload'
      ? Math.max(1, Math.round(baseSets * 0.6))
      : phase === 'peaking'
        ? Math.max(1, Math.round(baseSets * 0.7))
        : baseSets;
  const role: ArmReadyProgramRole = ex.role ?? (baseSets >= 3 ? 'primary' : 'accessory');

  let rir: number | [number, number];
  if (Array.isArray(ex.rir)) {
    const a = clampInt(ex.rir[0], 0, 5, 2);
    const b = clampInt(ex.rir[1], 0, 5, a);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    rir = phase === 'deload' ? [Math.min(5, lo + 2), Math.min(5, hi + 2)] : [lo, hi];
  } else {
    const base = clampInt(ex.rir, 0, 5, 2);
    rir = phase === 'deload' ? Math.min(5, base + 2) : base;
  }

  let repsRange: [number, number] | { holdSec: number };
  if (Array.isArray(ex.reps)) {
    let lo = clampInt(ex.reps[0], 1, 30, 8);
    let hi = clampInt(ex.reps[1], 1, 30, lo);
    if (lo > hi) [lo, hi] = [hi, lo];
    repsRange = [lo, hi];
  } else {
    let hold = clampInt(ex.reps.holdSec, 5, 60, 10);
    if (phase === 'deload') hold = Math.max(5, Math.round(hold * 0.7));
    repsRange = { holdSec: hold };
  }

  const baseLoad = resolveBlueprintLoad(ex, character);
  let load: ArmReadyLoadSpec = { ...baseLoad };
  if (load.kind === 'pctWorkMax' || load.kind === 'pct1rm' || load.kind === 'benchmarkPct') {
    let value =
      load.value != null && Number.isFinite(Number(load.value))
        ? Number(load.value)
        : armDefaultPctForCharacter(character);
    if (phase === 'deload') value = Math.max(30, Math.round(value * 0.82));
    else if (phase === 'intensification' && (goal === 'strength' || goal === 'peaking'))
      value = Math.min(100, Math.round(value + 2));
    else if (phase === 'peaking') value = Math.min(100, Math.round(value + (goal === 'peaking' ? 4 : 2)));
    load = { ...load, value: Math.max(20, Math.min(100, Math.round(value))) };
  } else if (load.kind === 'kg' && load.value != null && phase === 'deload') {
    load = { ...load, value: Math.round(Number(load.value) * 0.85 * 2) / 2 };
  }

  const cues = armCuesForExercise(ex.exerciseId, ex.cues);
  const fallbackNote =
    String((cat as any)?.comments || cat.technique || '').trim() || `Упражнение каталога ARM: ${cat.name}`;
  const note = String(ex.note || fallbackNote).trim();
  const restSec = ex.restSec ?? armDefaultRestForCharacter(character);
  const tempo = ex.tempo ?? (Array.isArray(repsRange) ? armDefaultTempoForCharacter(character) : undefined);
  const out: ArmReadyExercisePrescription = {
    exerciseId: ex.exerciseId,
    role,
    sets,
    repsRange,
    rir,
    restSec,
    ...(tempo ? { tempo } : {}),
    load,
    cues,
    note,
  };
  return out;
}

function expandBlueprintWeeks(bp: ArmReadyProgramBlueprint): ArmReadyWeekPlan[] {
  const phases = armReadyPhasePlan(bp.weeks, bp.goals, bp.phases);
  const goal = bp.goals[0] || 'strength';
  const weeksPlan: ArmReadyWeekPlan[] = [];
  for (let week = 1; week <= bp.weeks; week++) {
    const phase = phases[week - 1] || 'accumulation';
    const sessions: ArmReadySessionPlan[] = bp.sessions.map((src, index) => {
      const character = armDefaultCharacterForSessionTag(src.sessionTag);
      const exercises = src.exercises.map((ex) => expandExerciseForWeek(ex, character, phase, goal));
      const sessionShape = {
        character,
        exercises: exercises.map((e) => ({
          sets: e.sets,
          repsRange: Array.isArray(e.repsRange)
            ? ([e.repsRange[0], e.repsRange[0]] as [number, number])
            : ([1, 1] as [number, number]),
          holdSeconds: Array.isArray(e.repsRange) ? undefined : e.repsRange.holdSec,
          restSeconds: e.restSec,
          tempoSpec: e.tempo,
          character,
        })),
      };
      const durationMin =
        src.durationMin != null && Number.isFinite(Number(src.durationMin))
          ? Math.max(1, Math.round(Number(src.durationMin)))
          : Math.max(1, Math.round(estimateArmSessionDuration(sessionShape).durationMin));
      const isTable =
        src.isTable ??
        (src.sessionTag.toLowerCase().includes('table') ||
          exercises.some((e) => armCatalogExerciseIsTable(e.exerciseId)));
      const out: ArmReadySessionPlan = {
        dayIndex: dayIndexFor(index, bp.sessions.length),
        sessionTag: src.sessionTag,
        title: src.title,
        focus: src.focus,
        durationMin,
        ...(isTable ? { isTable: true } : {}),
        exercises,
      };
      return out;
    });
    const notes: string[] = [];
    if (week === 1) notes.push(`Старт программы «${bp.title}»: ${bp.focus}.`);
    if (phase === 'deload') {
      notes.push(
        `Разгрузочная неделя ${week}: сеты ×0.6, RIR +2, нагрузка ×0.82 — восстановление перед следующим блоком.`,
      );
    } else if (phase === 'peaking' && week === bp.weeks) {
      notes.push(`Пиковая неделя ${week}: подводка к старту, объём минимальный, техника и свежесть.`);
    }
    const focusPrefix =
      phase === 'deload'
        ? `Разгрузка (объём −40%, RIR +2): ${bp.focus}`
        : phase === 'peaking'
          ? `Пик/подводка: ${bp.focus}`
          : phase === 'intensification'
            ? `Интенсификация: ${bp.focus}`
            : `Накопление: ${bp.focus}`;
    const outWeek: ArmReadyWeekPlan = {
      week,
      phase,
      focus: focusPrefix,
      ...(notes.length ? { note: notes.join(' ') } : {}),
      sessions,
    };
    weeksPlan.push(outWeek);
  }
  return weeksPlan;
}

const DISCIPLINE_RU: Record<ArmDiscipline, string> = {
  armwrestling: 'армрестлинг',
  armlifting: 'армлифтинг',
  hybrid: 'гибрид (стол + платформа)',
};
const GOAL_RU: Record<ArmGoal, string> = {
  strength: 'сила',
  peaking: 'пик к старту',
  hypertrophy: 'масса предплечья',
  endurance: 'выносливость',
  maintenance: 'поддержание',
};
const LEVEL_RU: Record<ArmLevel, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'повышенный объём (enhanced)',
};
const TECHNIQUE_RU: Record<ArmTechnique, string> = {
  hook: 'хук',
  toproll: 'топролл',
  press: 'пресс',
  balanced: 'сбалансированный стиль',
};
export const ARM_EQUIPMENT_PROFILE_RU: Record<ArmProgramEquipmentProfile, string> = {
  full_gym: 'полный зал',
  home_minimal: 'дом/минимум',
  travel: 'поездка (резинки/свой вес)',
};

function defaultDescription(bp: ArmReadyProgramBlueprint, sessionMinutes: number): string {
  const levels = bp.levels.map((l) => LEVEL_RU[l] || l).join('/');
  const goals = bp.goals.map((g) => GOAL_RU[g] || g).join('/');
  const techs = bp.techniques.map((t) => TECHNIQUE_RU[t] || t).join('/');
  const equip = bp.equipmentProfiles.map((e) => ARM_EQUIPMENT_PROFILE_RU[e] || e).join(' или ');
  return `${bp.title}: ${bp.weeks}-недельная готовая программа (${bp.daysPerWeek} дн/нед, ~${sessionMinutes} мин/сессия) по дисциплине «${DISCIPLINE_RU[bp.discipline]}»; цель — ${goals}, уровень — ${levels}, стиль — ${techs}; оборудование — ${equip}. ${bp.focus}. Каждая неделя содержит конкретные упражнения каталога ARM с сетами, повторами или холдами, RIR и спецификацией нагрузки; при компиляции килограммы считаются только от вашего workMax (без workMax внешние веса — 0 кг, без выдуманных чисел).`;
}

function defaultWhyForWhom(bp: ArmReadyProgramBlueprint): string[] {
  const levels = bp.levels.map((l) => LEVEL_RU[l] || l).join('/');
  const goals = bp.goals.map((g) => GOAL_RU[g] || g).join('/');
  const equip = bp.equipmentProfiles.map((e) => ARM_EQUIPMENT_PROFILE_RU[e] || e).join(' / ');
  return [
    `Кому: атлетам уровня «${levels}» в дисциплине «${DISCIPLINE_RU[bp.discipline]}» с целью «${goals}».`,
    `Формат: ${bp.weeks} нед × ${bp.daysPerWeek} дн/нед — ${bp.weeks <= 4 ? 'короткий блок или подводка' : bp.weeks <= 6 ? 'средний мезоцикл' : 'полноценный мезоцикл'}; оборудование: ${equip}.`,
    `Фокус программы: ${bp.focus}.`,
  ];
}

function defaultTradeoffs(bp: ArmReadyProgramBlueprint): string[] {
  if (Array.isArray(bp.tradeoffs) && bp.tradeoffs.length > 0) return bp.tradeoffs.slice();
  const out: string[] = [
    'Готовая программа — тренировочный шаблон, а не медицинское назначение: при боли, травме или ограничениях используйте адаптацию/замену и консультацию специалиста.',
  ];
  if (bp.equipmentProfiles.includes('full_gym')) {
    out.push(
      'Нужен доступ к оборудованию профиля «полный зал» либо замена упражнений через адаптацию по оборудованию (с diff/предупреждением).',
    );
  } else if (bp.equipmentProfiles.includes('home_minimal')) {
    out.push(
      'Домашний минимум ограничивает выбор снарядов: часть специфических упражнений стола/платформы заменяется по оборудованию.',
    );
  } else {
    out.push(
      'Дорожный формат ограничен резинками/своим весом: силовая специфика стола поддерживается, но максимальные нагрузки не воспроизводятся.',
    );
  }
  if (bp.goals.includes('peaking')) {
    out.push(
      'Пиковая неделя требует свежести: не совмещайте с тяжёлой посторонней нагрузкой и контролируйте восстановление.',
    );
  } else {
    out.push(
      'Прогресс требует регулярного дневника и честного RIR; без workMax внешние веса не рассчитываются (0 кг / ориентир).',
    );
  }
  return out;
}

/** Развернуть blueprint в полную готовую программу. */
export function buildArmReadyProgram(bp: ArmReadyProgramBlueprint): ArmReadyProgram {
  if (!bp || typeof bp !== 'object') throw new Error('[arm-ready-program] пустой blueprint');
  if (!Array.isArray(bp.sessions) || bp.sessions.length === 0) {
    throw new Error(`[arm-ready-program] ${bp.id}: нет сессий`);
  }
  for (const session of bp.sessions) {
    for (const ex of session.exercises) {
      if (!CATALOG_IDS.has(ex.exerciseId)) {
        throw new Error(`[arm-ready-program] ${bp.id}: упражнение ${ex.exerciseId} отсутствует в каталоге ARM`);
      }
    }
  }
  const weeksPlan = expandBlueprintWeeks(bp);
  const firstWorkWeek = weeksPlan.find((w) => w.phase !== 'deload') || weeksPlan[0];
  const computedMinutes =
    bp.sessionMinutes ?? Math.max(1, ...firstWorkWeek.sessions.map((s) => Number(s.durationMin) || 1));
  const description = String(bp.description || '').trim() || defaultDescription(bp, computedMinutes);
  const whyForWhom =
    Array.isArray(bp.whyForWhom) && bp.whyForWhom.length > 0 ? bp.whyForWhom.slice() : defaultWhyForWhom(bp);
  const tradeoffs = defaultTradeoffs(bp);
  const rules: ArmReadyAdaptationRules = {
    allowExact: true,
    minWeeks: Math.min(2, bp.weeks),
    maxWeeks: Math.max(12, bp.weeks),
    canScaleVolume: true,
    canTrimForTime: true,
    canSwapEquipment: true,
    canAdaptInjury: true,
    canInsertPeaks: bp.goals.includes('peaking'),
    protectedBlocks: ['program_structure'],
    ...(bp.adaptationRules || {}),
  };
  rules.minWeeks = Math.max(1, Math.round(Number(rules.minWeeks) || 1));
  rules.maxWeeks = Math.max(rules.minWeeks, Math.round(Number(rules.maxWeeks) || bp.weeks));
  rules.minWeeks = Math.min(rules.minWeeks, bp.weeks);
  rules.maxWeeks = Math.max(rules.maxWeeks, bp.weeks);
  const tagSet = new Set<string>(
    (bp.tags || []).map((tag) => String(tag || '').trim()).filter((tag) => tag.length > 0),
  );
  tagSet.add(bp.discipline);
  tagSet.add(bp.segment);
  for (const goal of bp.goals || []) tagSet.add(goal);
  for (const technique of bp.techniques || []) tagSet.add(technique);
  const tags = Array.from(tagSet);
  const program: ArmReadyProgram = {
    id: bp.id,
    segment: bp.segment,
    title: bp.title,
    ...(bp.subtitle ? { subtitle: bp.subtitle } : {}),
    discipline: bp.discipline,
    goals: bp.goals.slice(),
    levels: bp.levels.slice(),
    techniques: bp.techniques.slice(),
    weeks: bp.weeks,
    daysPerWeek: bp.daysPerWeek,
    sessionMinutes: computedMinutes,
    equipmentProfiles: bp.equipmentProfiles.slice(),
    implements: bp.implements.slice(),
    requires: {
      ...(bp.requires?.benchmarkKeys ? { benchmarkKeys: bp.requires.benchmarkKeys.slice() } : {}),
      ...(bp.requires?.workMaxKeys ? { workMaxKeys: bp.requires.workMaxKeys.slice() } : {}),
      ...(bp.requires?.minLevel ? { minLevel: bp.requires.minLevel } : {}),
    },
    contraindications: bp.contraindications.slice(),
    tags,
    provenance: { ...bp.provenance },
    description,
    whyForWhom,
    tradeoffs,
    weeksPlan,
    adaptationRules: rules,
  };
  return program;
}

const VALID_PROVENANCE_KINDS: readonly ArmProgramProvenanceKind[] = [
  'official_rules',
  'evidence',
  'practice',
  'project_method',
];
const VALID_SEGMENTS: readonly ArmReadyProgramSegment[] = ['armwrestling', 'armlifting', 'hybrid', 'special'];
const VALID_LEVELS: readonly ArmLevel[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];
const VALID_GOALS: readonly ArmGoal[] = ['strength', 'peaking', 'hypertrophy', 'endurance', 'maintenance'];
const VALID_TECHNIQUES: readonly ArmTechnique[] = ['hook', 'toproll', 'press', 'balanced'];
const VALID_DISCIPLINES: readonly ArmDiscipline[] = ['armwrestling', 'armlifting', 'hybrid'];
const VALID_EQUIP_PROFILES: readonly ArmProgramEquipmentProfile[] = ['full_gym', 'home_minimal', 'travel'];
const VALID_IMPLEMENTS: readonly ArmImplement[] = [
  'rolling_thunder',
  'apollon_axle',
  'saxon_bar',
  'hub',
  'pinch_block',
  'ironmind_block',
  'coc_bullet',
  'farmer_handles',
  'fat_gripz',
  'none',
];
const VALID_LOAD_KINDS: readonly ArmReadyLoadKind[] = [
  'pctWorkMax',
  'pct1rm',
  'kg',
  'bodyweight',
  'band',
  'holdSec',
  'benchmarkPct',
];
const VALID_ROLES: readonly ArmReadyProgramRole[] = ['primary', 'accessory', 'table', 'prehab', 'test'];
const VALID_CONTRAINDICATIONS: readonly ArmReadyContraindication[] = [
  'acute_pain',
  'elbow',
  'wrist',
  'hand',
  'shoulder',
  'humerus',
  'tendon',
  'thumb',
  'lower_back',
  'pregnancy',
  'return_to_load',
];
const VALID_BENCHMARKS: readonly ArmBenchmarkKey[] = [
  'wristCurlLb',
  'pronHoldSec',
  'cupHoldSec',
  'cocLevel',
  'rtKg',
  'axleKg',
  'pinchKg',
  'hubKg',
  'sideKg',
];
const FORBIDDEN_WORDING_RE = /доказан|РКИ|рандомизирован/i;

const ARM_MUSCLES_SET: ReadonlySet<string> = new Set<string>([
  'wrist_flexors',
  'wrist_extensors',
  'pronators',
  'supinators',
  'risers',
  'ulnar_deviators',
  'radial_deviators',
  'brachialis',
  'biceps_long',
  'brachioradialis',
  'back_pressure',
  'side_pressure',
  'grip_support',
  'grip_pinch',
  'grip_crush',
  'thumb',
  'shoulder_stab',
  'core_anchor',
]);

function isValidRir(v: unknown): boolean {
  if (Array.isArray(v)) {
    if (v.length !== 2) return false;
    return v.every((x) => Number.isInteger(x) && x >= 0 && x <= 5);
  }
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 5;
}

/** Линтер одной программы: структура, ids каталога, сеты/повторы/RIR/нагрузка, provenance. */
export function validateArmReadyProgramStructure(program: ArmReadyProgram): string[] {
  const errors: string[] = [];
  const push = (msg: string) => errors.push(`${program?.id || '?'}: ${msg}`);
  if (!program || typeof program !== 'object') return ['программа не объект'];
  if (!program.id) push('пустой id');
  if (!program.title) push('пустой title');
  if (!VALID_SEGMENTS.includes(program.segment)) push(`недопустимый segment: ${String(program.segment)}`);
  if (!VALID_DISCIPLINES.includes(program.discipline)) push(`недопустимая discipline: ${String(program.discipline)}`);
  if (!Array.isArray(program.goals) || program.goals.length === 0) push('нет goals');
  else for (const g of program.goals) if (!VALID_GOALS.includes(g)) push(`недопустимая goal: ${String(g)}`);
  if (!Array.isArray(program.levels) || program.levels.length === 0) push('нет levels');
  else for (const l of program.levels) if (!VALID_LEVELS.includes(l)) push(`недопустимый level: ${String(l)}`);
  if (!Array.isArray(program.techniques) || program.techniques.length === 0) push('нет techniques');
  else
    for (const t of program.techniques) if (!VALID_TECHNIQUES.includes(t)) push(`недопустимая technique: ${String(t)}`);
  if (!Number.isInteger(program.weeks) || program.weeks < 4 || program.weeks > 12)
    push(`weeks вне 4..12: ${String(program.weeks)}`);
  if (!Number.isInteger(program.daysPerWeek) || program.daysPerWeek < 2 || program.daysPerWeek > 6)
    push(`daysPerWeek вне 2..6: ${String(program.daysPerWeek)}`);
  if (!Array.isArray(program.equipmentProfiles) || program.equipmentProfiles.length === 0)
    push('нет equipmentProfiles');
  else
    for (const e of program.equipmentProfiles)
      if (!VALID_EQUIP_PROFILES.includes(e)) push(`недопустимый профиль оборудования: ${String(e)}`);
  if (!Array.isArray(program.implements)) push('нет implements');
  else
    for (const i of program.implements)
      if (!VALID_IMPLEMENTS.includes(i)) push(`недопустимый implements: ${String(i)}`);
  if (!program.requires || typeof program.requires !== 'object') push('нет requires');
  else {
    if (program.requires.minLevel && !VALID_LEVELS.includes(program.requires.minLevel))
      push(`недопустимый requires.minLevel: ${String(program.requires.minLevel)}`);
    if (program.requires.benchmarkKeys) {
      for (const k of program.requires.benchmarkKeys)
        if (!VALID_BENCHMARKS.includes(k)) push(`недопустимый benchmarkKey: ${String(k)}`);
    }
    if (program.requires.workMaxKeys) {
      for (const k of program.requires.workMaxKeys) {
        if (!ARM_MUSCLES_SET.has(String(k))) push(`недопустимый workMaxKey: ${String(k)}`);
      }
    }
  }
  if (!Array.isArray(program.contraindications) || program.contraindications.length === 0)
    push('нет contraindications');
  else
    for (const c of program.contraindications)
      if (!VALID_CONTRAINDICATIONS.includes(c)) push(`недопустимое противопоказание: ${String(c)}`);
  if (!Array.isArray(program.tags) || program.tags.length === 0) push('нет tags');
  if (!program.provenance || !VALID_PROVENANCE_KINDS.includes(program.provenance.kind))
    push('нет/невалидный provenance.kind');
  if (!program.provenance?.note || !String(program.provenance.note).trim()) push('пустая provenance.note');
  if (!program.description || String(program.description).trim().length < 40) push('description слишком короткое');
  if (!Array.isArray(program.whyForWhom) || program.whyForWhom.length === 0) push('нет whyForWhom');
  if (!Array.isArray(program.tradeoffs) || program.tradeoffs.length === 0) push('нет tradeoffs');
  for (const text of [
    program.description,
    ...(program.whyForWhom || []),
    ...(program.tradeoffs || []),
    program.provenance?.note,
  ]) {
    if (typeof text === 'string' && FORBIDDEN_WORDING_RE.test(text)) push('запрещённая формулировка «доказано/РКИ»');
  }
  const rules = program.adaptationRules;
  if (!rules || typeof rules !== 'object') push('нет adaptationRules');
  else {
    if (typeof rules.allowExact !== 'boolean') push('adaptationRules.allowExact не boolean');
    for (const f of [
      'canScaleVolume',
      'canTrimForTime',
      'canSwapEquipment',
      'canAdaptInjury',
      'canInsertPeaks',
    ] as const) {
      if (typeof (rules as any)[f] !== 'boolean') push(`adaptationRules.${f} не boolean`);
    }
    if (
      !Number.isFinite(rules.minWeeks) ||
      !Number.isFinite(rules.maxWeeks) ||
      rules.minWeeks > program.weeks ||
      rules.maxWeeks < program.weeks
    )
      push(`adaptationRules weeks range [${rules?.minWeeks};${rules?.maxWeeks}] не покрывает weeks=${program.weeks}`);
  }
  if (!Array.isArray(program.weeksPlan) || program.weeksPlan.length !== program.weeks) {
    push(`weeksPlan.length=${program.weeksPlan?.length ?? 0} !== weeks=${program.weeks}`);
  } else {
    const weekNumbers = program.weeksPlan.map((w) => w.week);
    for (let i = 0; i < program.weeksPlan.length; i++) {
      const wk = program.weeksPlan[i];
      if (wk.week !== i + 1) push(`неделя #${i + 1} имеет week=${String(wk.week)}`);
      if (!['accumulation', 'intensification', 'deload', 'peaking'].includes(wk.phase))
        push(`Н${wk.week}: недопустимая phase=${String(wk.phase)}`);
      if (!wk.focus || !String(wk.focus).trim()) push(`Н${wk.week}: пустой focus`);
      if (!Array.isArray(wk.sessions) || wk.sessions.length !== program.daysPerWeek)
        push(`Н${wk.week}: сессий ${wk.sessions?.length ?? 0} !== daysPerWeek ${program.daysPerWeek}`);
      const days = new Set<number>();
      for (const sess of wk.sessions || []) {
        const at = `Н${wk.week}/${sess.sessionTag || '?'}`;
        if (!Number.isInteger(sess.dayIndex) || sess.dayIndex < 1 || sess.dayIndex > 7)
          push(`${at}: dayIndex=${String(sess.dayIndex)} вне 1..7`);
        if (days.has(sess.dayIndex)) push(`${at}: дублирующийся dayIndex=${sess.dayIndex}`);
        days.add(sess.dayIndex);
        if (!sess.sessionTag || !String(sess.sessionTag).trim()) push(`${at}: пустой sessionTag`);
        if (!sess.title || !String(sess.title).trim()) push(`${at}: пустой title`);
        if (!sess.focus || !String(sess.focus).trim()) push(`${at}: пустой focus`);
        if (!Array.isArray(sess.exercises) || sess.exercises.length === 0) {
          push(`${at}: нет упражнений`);
          continue;
        }
        if (sess.exercises.length > 7) push(`${at}: упражнений ${sess.exercises.length} > 7`);
        for (const ex of sess.exercises) {
          const eat = `${at}/${ex.exerciseId || '?'}`;
          const cat = CATALOG_BY_ID.get(ex.exerciseId);
          if (!cat) {
            push(`${eat}: exerciseId отсутствует в каталоге ARM`);
            continue;
          }
          if (!VALID_ROLES.includes(ex.role)) push(`${eat}: role=${String(ex.role)}`);
          if (!Number.isInteger(ex.sets) || ex.sets < 1 || ex.sets > 6)
            push(`${eat}: sets=${String(ex.sets)} вне 1..6`);
          if (Array.isArray(ex.repsRange)) {
            if (ex.repsRange.length !== 2) push(`${eat}: repsRange длина != 2`);
            else {
              const [lo, hi] = ex.repsRange;
              if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi > 30 || lo > hi)
                push(`${eat}: repsRange=${JSON.stringify(ex.repsRange)} вне 1..30/lo<=hi`);
            }
          } else if (ex.repsRange && typeof ex.repsRange === 'object' && 'holdSec' in ex.repsRange) {
            const h = ex.repsRange.holdSec;
            if (!Number.isFinite(h) || h < 5 || h > 60) push(`${eat}: holdSec=${String(h)} вне 5..60`);
          } else {
            push(`${eat}: repsRange не [lo,hi] и не {holdSec}`);
          }
          if (!isValidRir(ex.rir)) push(`${eat}: rir=${JSON.stringify(ex.rir)} вне 0..5 (целое/диапазон)`);
          if (!ex.load || !VALID_LOAD_KINDS.includes(ex.load.kind)) {
            push(`${eat}: невалидный load.kind=${String(ex.load?.kind)}`);
          } else {
            const eq = String(cat.equipment || '').toLowerCase();
            const kind = ex.load.kind;
            if (eq === 'bodyweight' && kind !== 'bodyweight' && kind !== 'holdSec')
              push(`${eat}: bodyweight-упражнение не может иметь load.kind=${kind}`);
            if (eq === 'band' && kind !== 'band' && kind !== 'holdSec')
              push(`${eat}: band-упражнение не может иметь load.kind=${kind}`);
            if (!['bodyweight', 'band'].includes(eq) && ['bodyweight', 'band'].includes(kind))
              push(`${eat}: внешнее упражнение (${eq}) не может иметь load.kind=${kind}`);
            if (['pctWorkMax', 'pct1rm', 'benchmarkPct'].includes(kind)) {
              const v = Number(ex.load.value);
              if (!Number.isFinite(v) || v < 20 || v > 100)
                push(`${eat}: ${kind} value=${String(ex.load.value)} вне 20..100`);
            }
            if (kind === 'kg') {
              const v = Number(ex.load.value);
              if (!Number.isFinite(v) || v <= 0 || v > 300)
                push(`${eat}: kg value=${String(ex.load.value)} вне 0..300`);
            }
          }
          if (!Array.isArray(ex.cues) || ex.cues.length === 0) push(`${eat}: нет cues`);
          if (!ex.note || !String(ex.note).trim()) push(`${eat}: нет note`);
        }
      }
    }
    if (weekNumbers.length !== program.weeks) push('количество недель не совпадает');
  }
  return errors;
}
