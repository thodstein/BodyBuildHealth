/**
 * arm-ready-program.engine.ts — компилятор готовых ARM-программ (Path A):
 * ArmReadyProgram → ArmPlan в режимах `faithful` (как написано + только safety-override)
 * и `adapt` (длительность/дни/оборудование/травмы/лимит времени с явным diff).
 *
 * Детерминизм: без системного времени/случайности; одинаковые program + opts → одинаковый план.
 * Никаких «тихих» изменений: каждое изменение структуры/нагрузки пишет diff + warning.
 * Вес считается только из явного workMax/load (`kg`), иначе 0 кг (честный ориентир по RIR).
 */
import type {
  ArmBuilderInput,
  ArmDayCharacter,
  ArmDiscipline,
  ArmExercise,
  ArmGoal,
  ArmImplement,
  ArmInjury,
  ArmLevel,
  ArmMuscle,
  ArmPlan,
  ArmSession,
  ArmSet,
  ArmTechnique,
  ArmWeek,
  ArmPhase,
} from './arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from './arm-types';
import { ARM_SPLIT_PATTERNS, type SplitPattern } from './arm-split-patterns';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import type { Exercise } from '../../core/types';
import { getArmLandmarks, armLandmarkStatus } from './arm-volume-landmarks.engine';
import { armWeeklyVolumeFor } from './arm-volume.engine';
import { estimateArmSessionDuration } from './arm-duration.engine';
import { armExerciseWhy } from './arm-exercise-why';
import { armInjuryRepsCap, armInjuryVolumeFactor, armInjuryWeightFactor } from './arm-injury-guard.engine';
import { armExerciseAllowedForProfile } from './arm-gym-profiles';
import { isIsoDate } from '../../core/local-date';
import { refreshArmPlanSnapshot, armPlanSnapshotId } from './arm-plan-snapshot.engine';
import { validateArmPlan } from './arm-validator.engine';
import {
  armCatalogExerciseForReady,
  armCatalogExerciseIsTable,
  armCatalogExerciseLooksStatic,
  armCuesForExercise,
  armDefaultCharacterForSessionTag,
  armDefaultRestForCharacter,
  armDefaultTempoForCharacter,
  armMuscleForCatalogExercise,
  type ArmProgramEquipmentProfile,
  type ArmReadyExercisePrescription,
  type ArmReadyLoadSpec,
  type ArmReadyProgram,
  type ArmReadyProgramSegment,
  type ArmReadySessionPlan,
  type ArmReadyWeekPlan,
} from './arm-ready-program.types';
import { ARM_READY_PROGRAMS, getReadyProgramById } from './arm-ready-programs';

export type ArmReadyCompileMode = 'faithful' | 'adapt';

export interface ArmReadyCompileOptions {
  mode?: ArmReadyCompileMode;
  workMax?: Record<string, number>;
  level?: ArmLevel | string;
  planStartDate?: string;
  targetWeeks?: number;
  daysPerWeek?: number;
  equipment?: string[];
  equipmentProfile?: ArmProgramEquipmentProfile;
  injuries?: ArmInjury[];
  maxSessionMinutes?: number;
  goal?: ArmGoal;
  technique?: ArmTechnique;
}

export interface ArmReadyDiffEntry {
  kind: string;
  message: string;
}

export interface ArmReadyCompileResult {
  plan: ArmPlan;
  warnings: string[];
  diff: ArmReadyDiffEntry[];
}

export interface ArmReadyProgramFilters {
  query?: string;
  segment?: ArmReadyProgramSegment | 'all';
  discipline?: ArmDiscipline | 'all';
  goal?: ArmGoal | 'all';
  level?: ArmLevel | 'all';
  technique?: ArmTechnique | 'all';
  weeksMin?: number;
  weeksMax?: number;
  daysMin?: number;
  daysMax?: number;
  equipmentProfile?: ArmProgramEquipmentProfile | 'all';
  implement?: ArmImplement | 'all';
  tag?: string | null;
}

interface ChangeLog {
  warnings: string[];
  diff: ArmReadyDiffEntry[];
  addWarning: (message: string) => void;
  addDiff: (kind: string, message: string) => void;
}

function createChangeLog(): ChangeLog {
  const warnings: string[] = [];
  const diff: ArmReadyDiffEntry[] = [];
  const warnSeen = new Set<string>();
  const diffSeen = new Set<string>();
  return {
    warnings,
    diff,
    addWarning(message: string) {
      const s = String(message ?? '').trim();
      if (!s || warnSeen.has(s)) return;
      warnSeen.add(s);
      warnings.push(s);
    },
    addDiff(kind: string, message: string) {
      const s = String(message ?? '').trim();
      if (!s) return;
      const k = `${kind}:${s}`;
      if (diffSeen.has(k)) return;
      diffSeen.add(k);
      diff.push({ kind, message: s });
    },
  };
}

function resolveProgramOrThrow(programOrId: ArmReadyProgram | string): ArmReadyProgram {
  if (typeof programOrId === 'string') {
    const found = getReadyProgramById(programOrId) || ARM_READY_PROGRAMS.find((p) => p.id === programOrId);
    if (!found) throw new Error(`[arm-ready-program] неизвестная программа: ${programOrId}`);
    return found;
  }
  if (!programOrId || typeof programOrId !== 'object' || !Array.isArray(programOrId.weeksPlan)) {
    throw new Error('[arm-ready-program] некорректная программа: нет weeksPlan');
  }
  return programOrId;
}

const LEVEL_ORDER: ArmLevel[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];

function normalizeLevel(value: unknown): ArmLevel | null {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (LEVEL_ORDER as string[]).includes(v) ? (v as ArmLevel) : null;
}

function levelRank(level: string): number {
  const idx = LEVEL_ORDER.indexOf((normalizeLevel(level) || 'beginner') as ArmLevel);
  return idx < 0 ? 0 : idx;
}

function defaultLevelForProgram(program: ArmReadyProgram): ArmLevel {
  const first = normalizeLevel(program.levels?.[0]) || normalizeLevel(program.requires?.minLevel) || 'intermediate';
  const min = normalizeLevel(program.requires?.minLevel);
  if (min && levelRank(min) > levelRank(first)) return min;
  return first;
}

function resolveEffectiveLevel(program: ArmReadyProgram, opts: ArmReadyCompileOptions, log: ChangeLog): ArmLevel {
  const def = defaultLevelForProgram(program);
  let level = def;
  if (opts.level != null && String(opts.level).trim() !== '') {
    const req = normalizeLevel(opts.level);
    if (!req) {
      log.addWarning(`Уровень «${String(opts.level)}» не распознан — используется «${def}».`);
    } else if (req !== def) {
      level = req;
      log.addDiff('level_override', `Уровень переопределён: ${def} → ${req}.`);
      log.addWarning(
        `Уровень изменён на «${req}» (программа заявлена для уровней: ${(program.levels || []).join(', ') || def}).`,
      );
    }
  }
  const min = normalizeLevel(program.requires?.minLevel);
  if (min && levelRank(level) < levelRank(min)) {
    const prev = level;
    level = min;
    log.addDiff('level_clamped', `Уровень поднят до минимального для программы: ${prev} → ${min}.`);
    log.addWarning(`Программа требует минимальный уровень «${min}» — уровень поднят с «${prev}».`);
  }
  return level;
}

const ALL_GOALS: ArmGoal[] = ['strength', 'peaking', 'hypertrophy', 'endurance', 'maintenance'];
const ALL_TECHNIQUES: ArmTechnique[] = ['hook', 'toproll', 'press', 'balanced'];

function resolveGoal(
  program: ArmReadyProgram,
  opts: ArmReadyCompileOptions,
  mode: ArmReadyCompileMode,
  log: ChangeLog,
): ArmGoal {
  const base = program.goals?.[0] || 'strength';
  if (opts.goal == null) return base;
  const raw = String(opts.goal).trim().toLowerCase();
  if (!ALL_GOALS.includes(raw as ArmGoal)) {
    log.addWarning(`Цель «${String(opts.goal)}» не распознана — используется «${base}».`);
    return base;
  }
  if (raw === base) return base;
  if (mode === 'adapt') {
    log.addDiff('goal_override', `Цель переопределена: ${base} → ${raw}.`);
    log.addWarning(`Цель изменена на «${raw}» (режим adapt).`);
    return raw as ArmGoal;
  }
  log.addDiff('goal_ignored', `faithful: цель ${raw} не применяется — сохранена ${base}.`);
  log.addWarning(`Режим faithful: цель «${base}» сохранена, «${raw}» проигнорирована.`);
  return base;
}

function resolveTechnique(
  program: ArmReadyProgram,
  opts: ArmReadyCompileOptions,
  mode: ArmReadyCompileMode,
  log: ChangeLog,
): ArmTechnique {
  const base = program.techniques?.[0] || 'balanced';
  if (opts.technique == null) return base;
  const raw = String(opts.technique).trim().toLowerCase();
  if (!ALL_TECHNIQUES.includes(raw as ArmTechnique)) {
    log.addWarning(`Стиль «${String(opts.technique)}» не распознан — используется «${base}».`);
    return base;
  }
  if (raw === base) return base;
  if (mode === 'adapt') {
    log.addDiff('technique_override', `Стиль переопределён: ${base} → ${raw}.`);
    log.addWarning(`Стиль изменён на «${raw}» (режим adapt).`);
    return raw as ArmTechnique;
  }
  log.addDiff('technique_ignored', `faithful: стиль ${raw} не применяется — сохранён ${base}.`);
  log.addWarning(`Режим faithful: стиль «${base}» сохранён, «${raw}» проигнорирован.`);
  return base;
}

function mapWeeks(sourceWeeks: number, targetWeeks: number): number[] {
  const src = Math.max(1, Math.round(sourceWeeks));
  const dst = Math.max(1, Math.round(targetWeeks));
  if (dst === 1) return [Math.max(1, Math.min(src, Math.round(src / 2)))];
  const out: number[] = [];
  for (let i = 0; i < dst; i++) {
    const pos = 1 + (i * (src - 1)) / (dst - 1);
    out.push(Math.max(1, Math.min(src, Math.round(pos))));
  }
  return out;
}

function resolveWeeks(
  program: ArmReadyProgram,
  opts: ArmReadyCompileOptions,
  mode: ArmReadyCompileMode,
  log: ChangeLog,
): { weeks: number; mapping: number[] } {
  const original = Math.max(1, Math.round(Number(program.weeks) || 1));
  const identity = Array.from({ length: original }, (_, i) => i + 1);
  if (opts.targetWeeks == null) return { weeks: original, mapping: identity };
  const raw = Number(opts.targetWeeks);
  if (!Number.isFinite(raw) || raw <= 0) {
    log.addWarning(`targetWeeks=${String(opts.targetWeeks)} не распознан — длительность ${original} нед сохранена.`);
    return { weeks: original, mapping: identity };
  }
  const requested = Math.max(1, Math.round(raw));
  if (mode === 'faithful') {
    if (requested !== original) {
      log.addDiff(
        'weeks_ignored',
        `faithful: targetWeeks=${requested} не применяется — структура сохранена (${original} нед).`,
      );
      log.addWarning(
        `Режим faithful: длительность ${original} нед сохранена, targetWeeks=${requested} проигнорирован.`,
      );
    }
    return { weeks: original, mapping: identity };
  }
  const rules = program.adaptationRules;
  const minW = Math.max(1, Math.round(Number(rules?.minWeeks) || 1));
  const maxW = Math.max(minW, Math.round(Number(rules?.maxWeeks) || Math.max(original, 12)));
  const clamped = Math.min(maxW, Math.max(minW, requested));
  if (clamped !== requested) {
    log.addDiff('weeks_clamped', `targetWeeks=${requested} ограничен диапазоном [${minW}; ${maxW}] → ${clamped}.`);
    log.addWarning(
      `targetWeeks=${requested} вне допустимого диапазона [${minW}; ${maxW}] — использовано ${clamped} нед.`,
    );
  }
  if (clamped === original) return { weeks: original, mapping: identity };
  const mapping = mapWeeks(original, clamped);
  log.addDiff(
    'weeks_scale',
    `Длительность адаптирована: ${original} → ${clamped} нед (недели сопоставлены детерминированно: ${mapping.join(',')}).`,
  );
  log.addWarning(`Длительность изменена: ${original} → ${clamped} нед (режим adapt).`);
  return { weeks: clamped, mapping };
}

function resolveDays(
  program: ArmReadyProgram,
  opts: ArmReadyCompileOptions,
  mode: ArmReadyCompileMode,
  log: ChangeLog,
): number {
  const base = Math.max(1, Math.round(Number(program.daysPerWeek) || 1));
  if (opts.daysPerWeek == null) return base;
  const raw = Number(opts.daysPerWeek);
  if (!Number.isFinite(raw) || raw <= 0) {
    log.addWarning(`daysPerWeek=${String(opts.daysPerWeek)} не распознан — сохранено ${base} дн/нед.`);
    return base;
  }
  const requested = Math.max(1, Math.min(7, Math.round(raw)));
  if (requested === base) return base;
  if (mode === 'faithful') {
    log.addDiff('days_ignored', `faithful: daysPerWeek=${requested} не применяется — сохранено ${base} дн/нед.`);
    log.addWarning(`Режим faithful: число дней ${base} сохранено, daysPerWeek=${requested} проигнорирован.`);
    return base;
  }
  if (requested > base) {
    log.addDiff('days_capped', `daysPerWeek=${requested} больше числа сессий программы (${base}) — оставлено ${base}.`);
    log.addWarning(`В программе ${base} сессий/нед — daysPerWeek=${requested} ограничен до ${base}.`);
    return base;
  }
  log.addDiff('days_trim', `Число дней сокращено: ${base} → ${requested} дн/нед (сессии сняты по порядку).`);
  log.addWarning(`Адаптация: дней в неделю ${base} → ${requested} (лишние сессии сняты).`);
  return requested;
}

// ── Паттерн-сплит (совместимый из ARM_SPLIT_PATTERNS) ──

function patternDisciplineScore(pattern: SplitPattern, discipline: ArmDiscipline): number {
  const id = String(pattern.id || '').toLowerCase();
  const name = String(pattern.name || '').toLowerCase();
  const text = `${id} ${name}`;
  if (discipline === 'hybrid') {
    return id.startsWith('hybrid') || text.includes('hybrid') || text.includes('гибрид') ? 20 : 0;
  }
  if (discipline === 'armlifting') {
    if (id.startsWith('grip_') || id.includes('armlifting')) return 20 + (id.startsWith('grip_') ? 2 : 0);
    return 0;
  }
  if (id.startsWith('grip_') || id.includes('armlifting')) return 0;
  if (id.startsWith('arm_') || id.startsWith('hybrid')) return 20;
  return 0;
}

function pickPatternForProgram(program: ArmReadyProgram, daysPerWeek: number, level: string): SplitPattern {
  const wanted = Math.max(1, Math.min(7, Math.round(Number(daysPerWeek) || program.daysPerWeek || 1)));
  const tagText = (program.tags || []).join(' ').toLowerCase();
  const scored = ARM_SPLIT_PATTERNS.map((pattern, index) => {
    let score = 0;
    const sessions = Math.max(1, Number(pattern.sessionsPerRotation) || 1);
    const diff = Math.abs(sessions - wanted);
    score += diff === 0 ? 100 : Math.max(0, 40 - diff * 10);
    score += patternDisciplineScore(pattern, program.discipline);
    if (Array.isArray(pattern.level) && pattern.level.includes(level)) score += 1;
    const id = String(pattern.id || '').toLowerCase();
    if (program.discipline === 'armwrestling' && /home|women|masters|peaking|maintenance|travel/.test(id)) {
      const relevant =
        (/home/.test(id) && /(home|дом)/.test(tagText)) ||
        (/women/.test(id) && /(female|women|женск)/.test(tagText)) ||
        (/masters/.test(id) && /(40\+|masters)/.test(tagText)) ||
        (/peaking/.test(id) && /(пик|peaking)/.test(tagText)) ||
        (/maintenance/.test(id) && /(поддержание|maintenance)/.test(tagText)) ||
        (/travel/.test(id) && /(travel|поездк)/.test(tagText));
      if (!relevant) score -= 3;
    }
    if (id === 'arm_1_travel' && wanted === 1) score += 10;
    return { pattern, score, index };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored[0]?.pattern || ARM_SPLIT_PATTERNS[0];
}

// ── Оборудование ──

function normalizeEquipmentTokens(equipment?: string[], profile?: ArmProgramEquipmentProfile): string[] {
  const raw: string[] = [];
  if (Array.isArray(equipment)) {
    for (const item of equipment) {
      const s = String(item ?? '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      if (s) raw.push(s);
    }
  }
  if (profile) raw.push(String(profile).trim().toLowerCase());
  return Array.from(new Set(raw));
}

function catalogRequirementAllowed(cat: Exercise, tokens: string[]): boolean {
  if (!tokens.length) return true;
  if (tokens.includes('full_gym') || tokens.includes('all')) return true;
  const profileIds = tokens.filter((t) => t === 'home_minimal' || t === 'travel');
  if (profileIds.length > 0) {
    return profileIds.some((pid) => {
      try {
        return armExerciseAllowedForProfile(cat.id, pid as ArmProgramEquipmentProfile);
      } catch {
        return false;
      }
    });
  }
  const has = (re: RegExp) => tokens.some((t) => re.test(t));
  const eq = String(cat.equipment || '')
    .trim()
    .toLowerCase();
  if (eq === 'bodyweight' || eq === 'bw') return has(/bodyweight|body_weight|own|svoe|сво[её]|без_оборудован/);
  if (eq === 'band') return has(/band|резин|лент|жгут/);
  if (eq === 'dumbbell') return has(/dumbbell|\bdb\b|гантел/);
  if (eq === 'barbell') return has(/barbell|\bbb\b|штанга|гриф/);
  if (eq === 'cable') return has(/cable|блок|трос/);
  if (eq === 'machine') return has(/machine|тренаж/);
  if (eq === 'kettlebell') return has(/kettlebell|гиря|гир[июя]|special/);
  if (eq === 'grip_tool') return has(/grip|хват|hub|pinch|coc|axle|saxon|rolling|thumb|special|эспандер|щипок/);
  return true;
}

function safeMuscleForCatalogId(id: string): ArmMuscle | null {
  try {
    return armMuscleForCatalogExercise(id);
  } catch {
    return null;
  }
}

function pickEquipmentReplacement(
  originalId: string,
  muscle: ArmMuscle,
  wantStatic: boolean,
  tokens: string[],
  usedIds: Set<string>,
  injuries?: ArmInjury[],
): Exercise | null {
  const original = armCatalogExerciseForReady(originalId);
  const candidates: Array<{ cat: Exercise; index: number; score: number }> = [];
  ARM_EXERCISES.forEach((cat, index) => {
    if (!cat || typeof cat.id !== 'string') return;
    if (cat.id === originalId || usedIds.has(cat.id)) return;
    if (Array.isArray(original?.cannotReplace) && original!.cannotReplace.includes(cat.id)) return;
    if (!catalogRequirementAllowed(cat, tokens)) return;
    const cMuscle = safeMuscleForCatalogId(cat.id);
    if (cMuscle !== muscle) return;
    if (armInjuryVolumeFactor(injuries, cMuscle) <= 0) return;
    if (armCatalogExerciseLooksStatic(cat.id) !== wantStatic) return;
    let score = 0;
    if (original && cat.substitutionGroup === original.substitutionGroup) score += 10;
    if (String(cat.difficulty || '') === 'beginner') score += 1;
    candidates.push({ cat, index, score });
  });
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  return candidates[0]?.cat || null;
}

function swapPrescriptionForEquipment(
  prescription: ArmReadyExercisePrescription,
  replacement: Exercise,
): ArmReadyExercisePrescription {
  const eq = String(replacement.equipment || '')
    .trim()
    .toLowerCase();
  let load: ArmReadyLoadSpec;
  if (eq === 'bodyweight') {
    load = { kind: 'bodyweight' };
  } else if (eq === 'band') {
    load = { kind: 'band' };
  } else if (
    prescription.load.kind === 'bodyweight' ||
    prescription.load.kind === 'band' ||
    prescription.load.kind === 'holdSec'
  ) {
    const isHold = !Array.isArray(prescription.repsRange);
    load = { kind: 'pctWorkMax', value: isHold ? 60 : 65 };
  } else {
    const { exerciseWorkMaxKey: _dropKey, ...rest } = prescription.load;
    load = { ...rest };
  }
  const cues = armCuesForExercise(replacement.id);
  const note = `Замена по оборудованию: ${replacement.name}.${prescription.note ? ` ${prescription.note}` : ''}`.trim();
  return { ...prescription, exerciseId: replacement.id, load, cues, note };
}

// ── Травмы ──

function clonePrescription(ex: ArmReadyExercisePrescription): ArmReadyExercisePrescription {
  return {
    ...ex,
    repsRange: Array.isArray(ex.repsRange)
      ? ([ex.repsRange[0], ex.repsRange[1]] as [number, number])
      : { holdSec: ex.repsRange.holdSec },
    rir: Array.isArray(ex.rir) ? ([ex.rir[0], ex.rir[1]] as [number, number]) : ex.rir,
    load: { ...ex.load },
    ...(Array.isArray(ex.cues) ? { cues: ex.cues.slice() } : {}),
  };
}

function applyInjuryToPrescription(
  src: ArmReadyExercisePrescription,
  muscle: ArmMuscle,
  injuries: ArmInjury[] | undefined,
  log: ChangeLog,
): ArmReadyExercisePrescription | null {
  const next = clonePrescription(src);
  if (!Array.isArray(injuries) || injuries.length === 0) return next;
  const cat = armCatalogExerciseForReady(src.exerciseId);
  const name = cat?.name || src.exerciseId;
  const volFactor = armInjuryVolumeFactor(injuries, muscle);
  if (volFactor <= 0) {
    log.addDiff('injury_exclude', `Травма (${muscle}): упражнение «${name}» исключено (exclude).`);
    log.addWarning(
      `Травма (${muscle}): упражнение «${name}» исключено из программы (exclude) — безопасная замена автоматически не назначается.`,
    );
    return null;
  }
  if (volFactor < 1) {
    const base = Math.max(1, Math.round(Number(next.sets) || 1));
    const scaled = Math.max(1, Math.round(base * volFactor));
    if (scaled !== next.sets) {
      const pct = Math.round(volFactor * 100);
      log.addDiff('injury_volume', `Травма (${muscle}): объём «${name}» снижен ×${volFactor.toFixed(2)} (${pct}%).`);
      log.addWarning(`Травма (${muscle}): объём упражнения «${name}» снижен до ${pct}%.`);
      next.sets = scaled;
    }
  }
  const repsCap = armInjuryRepsCap(injuries, muscle);
  if (repsCap != null && Array.isArray(next.repsRange)) {
    const [lo, hi] = next.repsRange;
    const newHi = Math.max(1, Math.min(hi, repsCap));
    const newLo = Math.max(1, Math.min(lo, newHi));
    if (newHi !== hi || newLo !== lo) {
      log.addDiff('injury_reps', `Травма (${muscle}): повторы «${name}» ограничены ≤${repsCap}.`);
      log.addWarning(`Травма (${muscle}): повторы упражнения «${name}» ограничены до ${repsCap}.`);
      next.repsRange = [newLo, newHi];
    }
  }
  return next;
}

// ── Вес ──

function roundHalf(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 2) / 2;
}

function lookupWorkMax(
  workMax: Record<string, number> | undefined,
  exerciseId: string,
  key: string | undefined,
  muscle: string,
): number {
  if (!workMax || typeof workMax !== 'object') return 0;
  const read = (k?: string): number => {
    if (!k) return 0;
    const n = Number(workMax[k]);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  let max = read(exerciseId);
  if (!max && key) max = read(key);
  if (!max) max = read(muscle);
  if (!max) {
    const low = muscle.toLowerCase();
    if (low === 'biceps_long') max = read('biceps_short');
    else if (low.includes('wrist')) max = read('wrist');
    else if (low.includes('grip')) max = read('grip');
    else if (low.includes('pron')) max = read('pron');
    else if (low.includes('sup')) max = read('sup');
    else if (low === 'back_pressure') max = read('back');
    else if (low === 'side_pressure') max = read('side');
  }
  return max > 0 ? max : 0;
}

function computeWeightForPrescription(
  load: ArmReadyLoadSpec,
  exerciseId: string,
  muscle: string,
  workMax?: Record<string, number>,
): number {
  const kind = load.kind;
  if (kind === 'bodyweight' || kind === 'band' || kind === 'holdSec') return 0;
  if (kind === 'kg') {
    const v = Number(load.value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    return roundHalf(Math.min(500, v));
  }
  const max = lookupWorkMax(workMax, exerciseId, load.exerciseWorkMaxKey, muscle);
  const pctRaw = Number(load.value);
  const pct = Number.isFinite(pctRaw) ? Math.max(0, Math.min(100, pctRaw)) : 0;
  if (!(max > 0) || !(pct > 0)) return 0;
  return roundHalf(max * (pct / 100));
}

// ── Конвертация prescription → ArmExercise ──

interface ConvertContext {
  program: ArmReadyProgram;
  sessionCharacter: ArmDayCharacter;
  workMax?: Record<string, number>;
  injuries?: ArmInjury[];
  log: ChangeLog;
}

function prescriptionToArmExercise(prescription: ArmReadyExercisePrescription, context: ConvertContext): ArmExercise {
  const { program, sessionCharacter, workMax, injuries, log } = context;
  const cat = armCatalogExerciseForReady(prescription.exerciseId);
  if (!cat) throw new Error(`[arm-ready-program] ${program.id}: неизвестное упражнение ${prescription.exerciseId}`);
  const muscle = armMuscleForCatalogExercise(prescription.exerciseId);
  const isHoldPrescription = !Array.isArray(prescription.repsRange);
  const staticByCatalog = armCatalogExerciseLooksStatic(prescription.exerciseId);
  const staticByLoad = prescription.load.kind === 'holdSec';
  const isStatic = isHoldPrescription || staticByCatalog || staticByLoad;

  let holdSeconds: number | undefined;
  let repsRange: [number, number];
  if (isStatic) {
    const rawHold = isHoldPrescription
      ? (prescription.repsRange as { holdSec: number }).holdSec
      : staticByLoad
        ? (prescription.load.value ?? 10)
        : 10;
    const hold = Number(rawHold);
    holdSeconds = Number.isFinite(hold) && hold > 0 ? Math.max(1, Math.round(hold)) : 10;
    repsRange = [1, 1];
  } else {
    const raw = prescription.repsRange as [number, number];
    const loRaw = Number(raw[0]);
    const hiRaw = Number(raw[1]);
    const lo = Math.max(1, Math.min(100, Math.round(Number.isFinite(loRaw) ? loRaw : 8)));
    const hi = Math.max(lo, Math.min(100, Math.round(Number.isFinite(hiRaw) ? hiRaw : lo)));
    repsRange = [lo, hi];
  }

  let rirRaw: number;
  if (Array.isArray(prescription.rir)) {
    const a = Number(prescription.rir[0]);
    const b = Number(prescription.rir[1]);
    rirRaw = Number.isFinite(a) && Number.isFinite(b) ? Math.min(a, b) : Number.isFinite(a) ? a : 2;
  } else {
    rirRaw = Number(prescription.rir);
  }
  const rir = Number.isFinite(rirRaw) ? Math.max(0, Math.min(5, Math.round(rirRaw))) : 2;
  const sets = Math.max(1, Math.round(Number(prescription.sets) || 1));
  const restRaw = Number(prescription.restSec);
  const restSeconds =
    Number.isFinite(restRaw) && restRaw >= 0 ? Math.round(restRaw) : armDefaultRestForCharacter(sessionCharacter);
  const tempo = prescription.tempo || (isStatic ? undefined : armDefaultTempoForCharacter(sessionCharacter));

  const rawWeight = computeWeightForPrescription(prescription.load, prescription.exerciseId, muscle, workMax);
  let weight = rawWeight;
  const wf = armInjuryWeightFactor(injuries, muscle);
  if (wf < 1 && rawWeight > 0) {
    weight = roundHalf(rawWeight * wf);
    if (weight !== rawWeight) {
      const pct = Math.round(wf * 100);
      log.addDiff('injury_weight', `Травма (${muscle}): вес «${cat.name}» снижен до ${pct}% (weightPct).`);
      log.addWarning(`Травма (${muscle}): вес упражнения «${cat.name}» ограничен ${pct}%.`);
    }
  }
  if (!Number.isFinite(weight) || weight < 0) weight = 0;

  const chosenReps = repsRange[0];
  const workSets: ArmSet[] = [];
  for (let i = 0; i < sets; i++) {
    const ws: ArmSet = {
      reps: isStatic ? 1 : chosenReps,
      rir,
      weight,
      restSeconds,
      technique: isStatic ? 'isometric' : 'none',
    };
    if (tempo) ws.tempo = tempo;
    if (isStatic && holdSeconds != null) ws.holdSeconds = holdSeconds;
    workSets.push(ws);
  }

  const cues = armCuesForExercise(prescription.exerciseId, prescription.cues);
  const cueLine = cues.join('; ');
  const noteParts = [prescription.note, prescription.load?.note].filter(
    (s): s is string => typeof s === 'string' && s.trim().length > 0,
  );
  const comment =
    [noteParts.join(' · '), cueLine].filter(Boolean).join(' · ') ||
    String(cat.technique || cat.comments || cat.name || '').trim();
  const why = armExerciseWhy(prescription.exerciseId);
  const rationale =
    (why && why.why) || String(cat.comments || cat.technique || program.subtitle || program.title || '').trim();

  const eq = String(cat.equipment || '')
    .trim()
    .toLowerCase();
  let loadMode: ArmExercise['loadMode'];
  if (eq === 'bodyweight') loadMode = 'bodyweight';
  else if (eq === 'band') loadMode = 'band';
  else if (isStatic) loadMode = 'isometric';
  else loadMode = 'tool';

  const role: ArmExercise['role'] =
    prescription.role === 'accessory' || prescription.role === 'prehab' ? 'accessory' : 'primary';

  return {
    muscle,
    name: cat.name,
    role,
    character: sessionCharacter,
    sets,
    repsRange,
    rir,
    workSets,
    isTable: armCatalogExerciseIsTable(prescription.exerciseId),
    isStatic,
    ...(isStatic && holdSeconds != null ? { holdSeconds } : {}),
    ...(tempo ? { tempoSpec: tempo } : {}),
    restSeconds,
    comment,
    rationale,
    movementPattern: String(cat.movementPattern || ''),
    substitutionGroup: String(cat.substitutionGroup || ''),
    exerciseId: prescription.exerciseId,
    equipment: String(cat.equipment || ''),
    loadMode,
    provenance: 'manual',
    provenanceSource: `arm-ready-program:${program.id}:${prescription.exerciseId}`,
  };
}

// ── Длительность/обрезка сессии ──

function estimateSessionMinutes(session: ArmSession): number {
  try {
    const est = estimateArmSessionDuration({
      character: session.character,
      exercises: (session.exercises || []).map((ex) => ({
        sets: ex.sets,
        repsRange: ex.repsRange,
        holdSeconds: ex.holdSeconds,
        restSeconds: ex.restSeconds,
        tempoSpec: ex.tempoSpec,
        character: ex.character,
        workSets: (ex.workSets || []).map((ws) => ({
          reps: ws.reps,
          restSeconds: ws.restSeconds,
          tempo: ws.tempo,
          holdSeconds: ws.holdSeconds,
        })),
      })),
    });
    if (Number.isFinite(est?.durationMin) && est.durationMin > 0) {
      return Math.max(1, Math.round(est.durationMin));
    }
  } catch {
    /* оценка недоступна — честный минимум */
  }
  return 1;
}

function trimSessionToLimit(session: ArmSession, maxMinutes: number, weekNo: string, log: ChangeLog): void {
  let changed = false;
  let guard = 0;
  const fits = () => estimateSessionMinutes(session) <= maxMinutes;
  while (!fits() && guard < 500) {
    guard++;
    const withSets = session.exercises
      .map((exercise, index) => ({ exercise, index }))
      .filter((item) => (Number(item.exercise.sets) || 0) > 1 || (item.exercise.workSets || []).length > 1);
    if (withSets.length > 0) {
      withSets.sort((a, b) => {
        const roleA = a.exercise.role === 'accessory' ? 0 : 1;
        const roleB = b.exercise.role === 'accessory' ? 0 : 1;
        if (roleA !== roleB) return roleA - roleB;
        const setsA = Number(a.exercise.sets) || 0;
        const setsB = Number(b.exercise.sets) || 0;
        if (setsB !== setsA) return setsB - setsA;
        return b.index - a.index;
      });
      const target = withSets[0].exercise;
      if (Array.isArray(target.workSets) && target.workSets.length > 1) {
        target.workSets = target.workSets.slice(0, target.workSets.length - 1);
        target.sets = target.workSets.length;
      } else if (Number(target.sets) > 1) {
        target.sets = Number(target.sets) - 1;
        while (Array.isArray(target.workSets) && target.workSets.length > target.sets) target.workSets.pop();
      }
      changed = true;
      continue;
    }
    if (session.exercises.length > 1) {
      let removeIdx = -1;
      for (let i = session.exercises.length - 1; i >= 0; i--) {
        if (session.exercises[i].role === 'accessory') {
          removeIdx = i;
          break;
        }
      }
      if (removeIdx < 0) removeIdx = session.exercises.length - 1;
      session.exercises.splice(removeIdx, 1);
      changed = true;
      continue;
    }
    break;
  }
  session.durationMin = estimateSessionMinutes(session);
  if (changed) {
    log.addDiff(
      'time_trim',
      `Н${weekNo} ${session.sessionTag}: сессия сокращена под лимит ${maxMinutes} мин (итог ~${session.durationMin} мин; сеты/упражнения урезаны).`,
    );
    log.addWarning(
      `Лимит времени ${maxMinutes} мин: Н${weekNo} ${session.sessionTag} сокращена (~${session.durationMin} мин).`,
    );
  }
  if (session.durationMin > maxMinutes) {
    log.addWarning(
      `Н${weekNo} ${session.sessionTag}: минимальный объём (~${session.durationMin} мин) не укладывается в лимит ${maxMinutes} мин.`,
    );
  }
}

// ── Сводка объёма ──

function summarizeMuscleSets(weeks: ArmWeek[]): {
  peak: Record<string, number>;
  peakWeek: Record<string, number>;
  frequency: Record<string, number>;
} {
  const peak: Record<string, number> = {};
  const peakWeek: Record<string, number> = {};
  const frequency: Record<string, number> = {};
  for (const wk of weeks) {
    const weekSets: Record<string, number> = {};
    const sessionFreq: Record<string, number> = {};
    for (const sess of wk.sessions || []) {
      const musclesInSession = new Set<string>();
      for (const ex of sess.exercises || []) {
        const m = String(ex.muscle || '');
        if (!m) continue;
        weekSets[m] = (weekSets[m] || 0) + (Number(ex.sets) || 0);
        musclesInSession.add(m);
      }
      for (const m of musclesInSession) sessionFreq[m] = (sessionFreq[m] || 0) + 1;
    }
    for (const [m, sets] of Object.entries(weekSets)) {
      if (!(m in peak) || sets > peak[m]) {
        peak[m] = sets;
        peakWeek[m] = wk.week;
      }
    }
    for (const [m, f] of Object.entries(sessionFreq)) {
      if (!(m in frequency) || f > frequency[m]) frequency[m] = f;
    }
  }
  return { peak, peakWeek, frequency };
}

function cloneWeeksPlan(program: ArmReadyProgram): ArmReadyWeekPlan[] {
  return program.weeksPlan.map((wk) => ({
    ...wk,
    sessions: (wk.sessions || []).map((sess) => ({
      ...sess,
      exercises: (sess.exercises || []).map((ex) => clonePrescription(ex)),
    })),
  }));
}

// ── Компиляция ──

export function compileArmReadyProgram(
  programOrId: ArmReadyProgram | string,
  opts: ArmReadyCompileOptions = {},
): ArmReadyCompileResult {
  const program = resolveProgramOrThrow(programOrId);
  const safeOpts: ArmReadyCompileOptions = opts && typeof opts === 'object' ? opts : {};
  const mode: ArmReadyCompileMode = safeOpts.mode === 'adapt' ? 'adapt' : 'faithful';
  const log = createChangeLog();

  const effectiveLevel = resolveEffectiveLevel(program, safeOpts, log);
  const effectiveGoal = resolveGoal(program, safeOpts, mode, log);
  const effectiveTechnique = resolveTechnique(program, safeOpts, mode, log);
  const { weeks: targetWeeks, mapping } = resolveWeeks(program, safeOpts, mode, log);
  const effectiveDays = resolveDays(program, safeOpts, mode, log);

  let planStartIso: string | undefined;
  if (safeOpts.planStartDate != null && String(safeOpts.planStartDate).trim() !== '') {
    const raw = String(safeOpts.planStartDate).trim();
    if (isIsoDate(raw)) planStartIso = raw;
    else log.addWarning(`planStartDate «${raw}» не ISO YYYY-MM-DD — дата старта не применена.`);
  }

  const equipmentTokens = normalizeEquipmentTokens(safeOpts.equipment, safeOpts.equipmentProfile);
  const equipmentActive = equipmentTokens.length > 0;
  const sourceWeeks = cloneWeeksPlan(program);
  const sourceByNo = new Map<number, ArmReadyWeekPlan>();
  sourceWeeks.forEach((wk, idx) => {
    const no = Number.isFinite(Number(wk.week)) && Number(wk.week) > 0 ? Number(wk.week) : idx + 1;
    sourceByNo.set(no, wk);
  });
  const maxMinutesRaw = Number(safeOpts.maxSessionMinutes);
  const maxMinutes =
    safeOpts.maxSessionMinutes != null && Number.isFinite(maxMinutesRaw) && maxMinutesRaw > 0
      ? Math.max(5, Math.round(maxMinutesRaw))
      : null;

  const weeksOut: ArmWeek[] = [];
  for (let wi = 0; wi < targetWeeks; wi++) {
    const srcWeekNo = mapping[wi] ?? Math.min(program.weeks, wi + 1);
    const srcWeek = sourceByNo.get(srcWeekNo) ||
      sourceWeeks[Math.min(sourceWeeks.length - 1, wi)] || {
        week: srcWeekNo,
        phase: 'accumulation' as ArmPhase,
        focus: program.subtitle || program.title,
        sessions: [],
      };

    let sessionsSource: ArmReadySessionPlan[] = (srcWeek.sessions || []).slice();
    if (mode === 'adapt' && effectiveDays < sessionsSource.length) {
      sessionsSource = sessionsSource.slice(0, Math.max(1, effectiveDays));
    }

    const sessionsOut: ArmSession[] = [];
    for (const srcSession of sessionsSource) {
      const sessionCharacter = armDefaultCharacterForSessionTag(srcSession.sessionTag);
      const usedIds = new Set<string>();
      const exercisesOut: ArmExercise[] = [];
      for (const srcEx of srcSession.exercises || []) {
        if (!armCatalogExerciseForReady(srcEx.exerciseId)) {
          log.addDiff('catalog_missing', `Упражнение «${srcEx.exerciseId}» отсутствует в каталоге — пропущено.`);
          log.addWarning(`Упражнение «${srcEx.exerciseId}» отсутствует в каталоге ARM — пропущено.`);
          continue;
        }
        const originalMuscle = armMuscleForCatalogExercise(srcEx.exerciseId);
        let prescription = applyInjuryToPrescription(srcEx, originalMuscle, safeOpts.injuries, log);
        if (!prescription) continue;

        const currentCat = armCatalogExerciseForReady(prescription.exerciseId);
        if (equipmentActive && currentCat && !catalogRequirementAllowed(currentCat, equipmentTokens)) {
          const wantStatic =
            !Array.isArray(prescription.repsRange) ||
            prescription.load.kind === 'holdSec' ||
            armCatalogExerciseLooksStatic(prescription.exerciseId);
          const replacement = pickEquipmentReplacement(
            prescription.exerciseId,
            originalMuscle,
            wantStatic,
            equipmentTokens,
            usedIds,
            safeOpts.injuries,
          );
          if (replacement) {
            const oldName = currentCat.name;
            prescription = swapPrescriptionForEquipment(prescription, replacement);
            log.addDiff(
              'equipment_swap',
              `Оборудование: «${oldName}» недоступно → замена «${replacement.name}» (${replacement.substitutionGroup}).`,
            );
            log.addWarning(
              `Оборудование недоступно: «${oldName}» заменено на «${replacement.name}» (та же мышца/семейство).`,
            );
            usedIds.add(replacement.id);
          } else {
            log.addDiff(
              'equipment_remove',
              `Оборудование: «${currentCat.name}» недоступно, замены той же мышцы нет — упражнение снято.`,
            );
            log.addWarning(`Оборудование недоступно: «${currentCat.name}» снято (нет замены в профиле).`);
            continue;
          }
        }

        const armExercise = prescriptionToArmExercise(prescription, {
          program,
          sessionCharacter,
          workMax: safeOpts.workMax,
          injuries: safeOpts.injuries,
          log,
        });
        usedIds.add(prescription.exerciseId);
        exercisesOut.push(armExercise);
      }

      if (exercisesOut.length === 0) {
        log.addDiff(
          'session_removed',
          `Н${wi + 1} ${srcSession.sessionTag}: сессия снята — после safety-фильтров не осталось упражнений.`,
        );
        log.addWarning(`Н${wi + 1} ${srcSession.sessionTag}: сессия снята после фильтров травмы/оборудования.`);
        continue;
      }

      const tag = String(srcSession.sessionTag || 'FullArm');
      const isTable =
        srcSession.isTable != null
          ? !!srcSession.isTable
          : tag.toLowerCase().includes('table') || exercisesOut.some((e) => e.isTable);
      const sessionNote = [srcSession.title, srcSession.focus].filter(Boolean).join(' — ');
      const session: ArmSession = {
        day:
          Number.isInteger(srcSession.dayIndex) && srcSession.dayIndex >= 1 && srcSession.dayIndex <= 7
            ? srcSession.dayIndex
            : Math.min(7, sessionsOut.length + 1),
        weekOffset: wi,
        character: sessionCharacter,
        sessionTag: tag,
        tableTime: isTable,
        exercises: exercisesOut,
        ...(sessionNote ? { note: sessionNote } : {}),
      };

      if (maxMinutes != null) trimSessionToLimit(session, maxMinutes, String(wi + 1), log);
      else session.durationMin = estimateSessionMinutes(session);

      sessionsOut.push(session);
    }

    const phase: ArmPhase = ['accumulation', 'intensification', 'deload', 'peaking'].includes(srcWeek.phase)
      ? srcWeek.phase
      : 'accumulation';
    const noteParts: string[] = [];
    if (srcWeekNo !== wi + 1) noteParts.push(`Масштабировано из Н${srcWeekNo}.`);
    if (srcWeek.focus) noteParts.push(String(srcWeek.focus));
    if (srcWeek.note) noteParts.push(String(srcWeek.note));
    if (sessionsOut.length === 0) {
      log.addWarning(`Н${wi + 1}: после фильтров не осталось сессий.`);
      log.addDiff('week_empty', `Н${wi + 1}: все сессии недели сняты safety-фильтрами.`);
    }
    const tableRatio = sessionsOut.length ? sessionsOut.filter((s) => s.tableTime).length / sessionsOut.length : 0;
    const week: ArmWeek = {
      week: wi + 1,
      phase,
      deload: phase === 'deload',
      taper: phase === 'peaking',
      weekMult: phase === 'deload' ? 0.6 : phase === 'peaking' ? 0.45 : 1,
      tableRatio,
      sessions: sessionsOut,
      ...(noteParts.length ? { note: noteParts.join(' ') } : {}),
    };
    weeksOut.push(week);
  }

  const maxSessionsPerWeek = weeksOut.reduce((max, wk) => Math.max(max, wk.sessions.length), 0);
  const patternDays = maxSessionsPerWeek > 0 ? maxSessionsPerWeek : effectiveDays;
  const pattern = pickPatternForProgram(program, patternDays, effectiveLevel);

  const stats = summarizeMuscleSets(weeksOut);
  const volumeLandmarks: NonNullable<ArmPlan['volumeLandmarks']> = ARM_MUSCLES.map((muscle) => {
    const lm = getArmLandmarks(effectiveLevel, muscle);
    const sets = Math.round(stats.peak[muscle] || 0);
    return {
      group: muscle,
      label: ARM_MUSCLE_RU[muscle] || muscle,
      muscle,
      sets,
      mev: lm.mev,
      mav: lm.mav,
      mrv: lm.mrv,
      status: armLandmarkStatus(sets, lm),
      ...(stats.peakWeek[muscle] ? { peakWeek: stats.peakWeek[muscle] } : {}),
    };
  });
  const mrvByMuscle: Record<string, number> = {};
  const muscleFrequency: Record<string, number> = {};
  const volumeTargets: NonNullable<ArmPlan['volumeTargets']> = {};
  const rotationMuscleVolume: Record<string, number> = {};
  for (const muscle of ARM_MUSCLES) {
    const lm = getArmLandmarks(effectiveLevel, muscle);
    const peakSets = Math.round(stats.peak[muscle] || 0);
    const frequency = stats.frequency[muscle] || 0;
    mrvByMuscle[muscle] = lm.mrv;
    muscleFrequency[muscle] = frequency;
    rotationMuscleVolume[muscle] = peakSets;
    volumeTargets[muscle] = {
      muscle,
      frequency,
      mev: lm.mev,
      mav: lm.mav,
      mrv: lm.mrv,
      targetSets: peakSets,
      minSetsPerSession: peakSets > 0 && frequency > 0 ? Math.max(1, Math.floor(peakSets / frequency)) : 0,
      maxSetsPerSession: peakSets > 0 && frequency > 0 ? Math.max(1, Math.ceil(peakSets / frequency)) : 0,
      rationale:
        peakSets > 0
          ? `Пик программы: ${peakSets} сетов/нед (Н${stats.peakWeek[muscle] || '—'})`
          : 'Мышца не является прямой целью программы',
    };
  }
  const weeklyVolume: NonNullable<ArmPlan['weeklyVolume']> = {};
  for (const wk of weeksOut) weeklyVolume[wk.week] = armWeeklyVolumeFor([wk as any]);

  const hasWorkMax = !!(safeOpts.workMax && Object.keys(safeOpts.workMax).length > 0);
  const rationale: string[] = [];
  rationale.push(
    `Готовая программа «${program.title}» (${program.id}); режим: ${mode === 'faithful' ? 'faithful (точно)' : 'adapt (адаптация)'}.`,
  );
  rationale.push(`Происхождение (${program.provenance.kind}): ${program.provenance.note}`);
  if (program.subtitle) rationale.push(`Фокус: ${program.subtitle}.`);
  rationale.push(
    `Уровень: ${effectiveLevel}; цель: ${effectiveGoal}; стиль: ${effectiveTechnique}; ${weeksOut.length} нед × ${effectiveDays} дн/нед; дисциплина: ${program.discipline}.`,
  );
  if (planStartIso) rationale.push(`Старт плана: ${planStartIso}.`);
  for (const d of log.diff) rationale.push(`Изменение (${d.kind}): ${d.message}`);
  rationale.push(
    hasWorkMax
      ? 'Веса рассчитаны из переданного workMax (округление до 0.5 кг).'
      : 'workMax не задан — внешние веса 0 кг (нагрузка по RIR, без выдуманных килограммов).',
  );

  const tableRatioOverall = weeksOut.length
    ? weeksOut.reduce((sum, wk) => sum + (Number(wk.tableRatio) || 0), 0) / weeksOut.length
    : 0;
  const inputSnapshot: Record<string, any> = {
    discipline: program.discipline,
    patternId: pattern.id,
    level: effectiveLevel,
    goal: effectiveGoal,
    technique: effectiveTechnique,
    weeks: weeksOut.length,
    daysPerWeek: effectiveDays,
    workMax: safeOpts.workMax ? { ...safeOpts.workMax } : {},
    equipment: Array.isArray(safeOpts.equipment) ? safeOpts.equipment.slice() : [],
    injuries: Array.isArray(safeOpts.injuries) ? safeOpts.injuries.map((i) => ({ ...i })) : [],
    tableTimeRatio: tableRatioOverall,
    readyProgramId: program.id,
    readyProgramMode: mode,
    readyProgramSegment: program.segment,
  };
  if (safeOpts.targetWeeks != null) inputSnapshot.targetWeeks = safeOpts.targetWeeks;
  if (safeOpts.maxSessionMinutes != null) inputSnapshot.maxSessionMinutes = safeOpts.maxSessionMinutes;
  if (safeOpts.equipmentProfile) inputSnapshot.equipmentProfile = safeOpts.equipmentProfile;
  if (planStartIso) inputSnapshot.planStartWeek = planStartIso;

  let plan: ArmPlan = {
    pattern,
    weeks: weeksOut,
    rotationMuscleVolume,
    rationale,
    level: effectiveLevel,
    discipline: program.discipline,
    technique: effectiveTechnique,
    goal: effectiveGoal,
    volumeLandmarks,
    muscleFrequency,
    volumeTargets,
    weeklyVolume,
    mrvByMuscle,
    inputSnapshot: inputSnapshot as Partial<ArmBuilderInput>,
    recoveryMult: 1,
    safetyWarnings: log.warnings.slice(),
    progressionStyle: 'auto',
  };

  try {
    plan = refreshArmPlanSnapshot(plan, effectiveLevel) as ArmPlan;
  } catch {
    try {
      plan.validation = validateArmPlan(plan, effectiveLevel);
    } catch {
      /* валидатор не должен ломать компиляцию */
    }
    try {
      plan.planSnapshotId = armPlanSnapshotId(plan);
    } catch {
      plan.planSnapshotId = 'arm-ready-plan';
    }
  }
  if (!plan.planSnapshotId) {
    try {
      plan.planSnapshotId = armPlanSnapshotId(plan);
    } catch {
      plan.planSnapshotId = 'arm-ready-plan';
    }
  }
  if (!plan.validation) {
    try {
      plan.validation = validateArmPlan(plan, effectiveLevel);
    } catch {
      /* опционально */
    }
  }

  return { plan, warnings: log.warnings.slice(), diff: log.diff.slice() };
}

// ── Фильтры каталога и хелпер входа билдера ──

export function filterReadyPrograms(
  filters: ArmReadyProgramFilters = {},
  programs: ArmReadyProgram[] = ARM_READY_PROGRAMS,
): ArmReadyProgram[] {
  const f: ArmReadyProgramFilters = filters && typeof filters === 'object' ? filters : {};
  const list = Array.isArray(programs) ? programs : ARM_READY_PROGRAMS;
  const norm = (v: unknown) =>
    String(v ?? '')
      .trim()
      .toLowerCase();
  const wanted = (v: unknown) => {
    const s = norm(v);
    return s && s !== 'all' ? s : '';
  };
  const q = norm(f.query);
  const segmentWant = wanted(f.segment);
  const disciplineWant = wanted(f.discipline);
  const goalWant = wanted(f.goal);
  const levelWant = wanted(f.level);
  const techniqueWant = wanted(f.technique);
  const equipWant = wanted(f.equipmentProfile);
  const implementWant = wanted(f.implement);
  const tagWant = wanted(f.tag);
  const hasMinW = typeof f.weeksMin === 'number' && Number.isFinite(f.weeksMin);
  const hasMaxW = typeof f.weeksMax === 'number' && Number.isFinite(f.weeksMax);
  const hasMinD = typeof f.daysMin === 'number' && Number.isFinite(f.daysMin);
  const hasMaxD = typeof f.daysMax === 'number' && Number.isFinite(f.daysMax);

  return list.filter((p) => {
    if (!p || typeof p !== 'object') return false;
    if (segmentWant && norm(p.segment) !== segmentWant) return false;
    if (disciplineWant && norm(p.discipline) !== disciplineWant) return false;
    if (goalWant && !(p.goals || []).map(norm).includes(goalWant)) return false;
    if (levelWant && !(p.levels || []).map(norm).includes(levelWant)) return false;
    if (techniqueWant && !(p.techniques || []).map(norm).includes(techniqueWant)) return false;
    if (hasMinW && p.weeks < Number(f.weeksMin)) return false;
    if (hasMaxW && p.weeks > Number(f.weeksMax)) return false;
    if (hasMinD && p.daysPerWeek < Number(f.daysMin)) return false;
    if (hasMaxD && p.daysPerWeek > Number(f.daysMax)) return false;
    if (equipWant && !(p.equipmentProfiles || []).map(norm).includes(equipWant)) return false;
    if (implementWant && !(p.implements || []).map(norm).includes(implementWant)) return false;
    if (tagWant && !(p.tags || []).map(norm).includes(tagWant)) return false;
    if (q) {
      const hay = [
        p.id,
        p.title,
        p.subtitle || '',
        p.description,
        p.provenance?.note || '',
        ...(p.tags || []),
        ...(p.whyForWhom || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function readyProgramToPlanInput(
  programOrId: ArmReadyProgram | string,
  opts: ArmReadyCompileOptions = {},
): ArmBuilderInput {
  const program = resolveProgramOrThrow(programOrId);
  const safeOpts: ArmReadyCompileOptions = opts && typeof opts === 'object' ? opts : {};
  const mode: ArmReadyCompileMode = safeOpts.mode === 'adapt' ? 'adapt' : 'faithful';
  const log = createChangeLog();
  const level = resolveEffectiveLevel(program, safeOpts, log);
  const goal = resolveGoal(program, safeOpts, mode, log);
  const technique = resolveTechnique(program, safeOpts, mode, log);
  const { weeks } = resolveWeeks(program, safeOpts, mode, log);
  const days = resolveDays(program, safeOpts, mode, log);
  const pattern = pickPatternForProgram(program, days, level);
  const input: ArmBuilderInput = {
    discipline: program.discipline,
    patternId: pattern.id,
    level,
    goal,
    technique,
    weeks,
    daysPerWeek: days,
  };
  if (safeOpts.workMax) input.workMax = { ...safeOpts.workMax };
  if (Array.isArray(safeOpts.equipment) || safeOpts.equipmentProfile) {
    input.equipment = normalizeEquipmentTokens(safeOpts.equipment, safeOpts.equipmentProfile);
  }
  if (Array.isArray(safeOpts.injuries)) input.injuries = safeOpts.injuries.map((i) => ({ ...i }));
  if (safeOpts.planStartDate && isIsoDate(safeOpts.planStartDate)) input.planStartWeek = safeOpts.planStartDate.trim();
  if (safeOpts.maxSessionMinutes != null) (input as any).maxSessionMinutes = safeOpts.maxSessionMinutes;
  if (safeOpts.targetWeeks != null) (input as any).targetWeeks = safeOpts.targetWeeks;
  return input;
}

export { ARM_READY_PROGRAMS, getReadyProgramById };
export { ARM_READY_PROGRAM_SEGMENT_COUNTS, validateArmReadyProgramCatalog } from './arm-ready-programs';
export type {
  ArmReadyAdaptationRules,
  ArmReadyContraindication,
  ArmReadyExercisePrescription,
  ArmReadyLoadSpec,
  ArmReadyProgram,
  ArmReadyProgramSegment,
  ArmReadySessionPlan,
  ArmReadyWeekPlan,
  ArmProgramEquipmentProfile,
  ArmProgramProvenance,
} from './arm-ready-program.types';
