/**
 * strength-sport-plan-explanations.engine.ts — пояснения «почему это здесь» для планов ТА/стронга
 * (уровни L0 план → L1 неделя → L2 день → L3 упражнение/слот → L4 сет/вес → L5 источник).
 *
 * Чистый движок: только чтение plan/inputSnapshot, без обращений к браузеру/хранилищу/времени; вход не мутируется.
 * Новых медицинских чисел/коэффициентов/доз здесь нет: тексты собраны из существующих полей плана,
 * справочников (exercise-why, exercise-instructions, day-types, evidence) и уже существующих чистых
 * функций движка (pool/progression/loading/taper/planner-pro). Если данных нет — честно «нет данных»
 * и пробел в dataGaps. `decisionTrace` опционален: legacy-план без него получает provenance 'derived'.
 */

import type {
  StrengthSportExercise,
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
  StrengthSportEvidenceTag,
} from './strength-sport.types';
import { exerciseWhy, type ExerciseWhy } from './strength-sport-exercise-why';
import { getExerciseInstructions } from './strength-sport-exercise-instructions.engine';
import { EVIDENCE_ACWR, EVIDENCE_LEVEL_RU, EVIDENCE_TAPER } from './strength-sport-evidence';
import { SS_SESSION_FOCUS, SS_TAG_MUSCLES } from './strength-sport-day-types';
import { SESSION_TAG_RU } from './strength-sport-labels';
import {
  POOL_BY_TAG,
  basePmFallbackKey,
  basePmFor,
  gentleFactor,
  hasSpecialtyEquipment,
  isStrong,
  variantPmFactor,
} from './strength-sport-pool.engine';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { pctForSS } from './strength-sport-loading';
import { buildPhaseDistribution, phaseForDate, phaseForWeek, pmForWeek } from './strength-sport-progression';
import { applyRpeCap } from './strength-sport-planner-pro.engine';
import { autoDeloadWeeks, clampTaperWeeks, resolveTaperPlan } from './strength-sport-taper.engine';
import { getStrengthSportPattern } from './strength-sport-split-patterns';
import { STRONG_FALLBACK_COEFF, isCarry, isVehicleWeightEvent } from './strength-sport-event-types';

// ——— Публичные типы (имена обязательны) ———

export type StrengthSportExplanationLevel = 'plan' | 'week' | 'day' | 'exercise' | 'set' | 'source';

export interface StrengthSportExplanationEvidence {
  source: string;
  level: 'high' | 'moderate' | 'low' | 'very_low' | 'expert' | 'heuristic' | 'no_data';
  note?: string;
  /** Дизайн/тип источника (из тега реестра, если применимо). */
  design?: string;
  /** Имя тега реестра (например, ACWR/TAPER) — для L5-навигации. */
  tag?: string;
}

export interface StrengthSportExplanationRef {
  week?: number;
  day?: number;
  exerciseIndex?: number;
  exerciseId?: string;
  /** 0-based вхождение exerciseId в сессии (дубли одного id). */
  occurrence?: number;
  setIndex?: number;
}

export interface StrengthSportExplanationNode {
  id: string;
  level: StrengthSportExplanationLevel;
  ref?: StrengthSportExplanationRef;
  title: string;
  summary: string;
  details: string[];
  source: string[];
  evidence?: StrengthSportExplanationEvidence;
  uncertainty?: { level: 'expert' | 'heuristic' | 'no_data' | 'derived'; note: string };
  handEdited?: boolean;
  provenance: 'derived' | 'trace' | 'manual';
  dataGaps?: string[];
}

export interface StrengthSportDecisionTraceWeek {
  week: number;
  phaseSource?: string;
  autoDeload?: boolean;
  taper?: { kind: string; preset?: string };
  volume?: {
    before: number;
    requested: number;
    target: number;
    after: number;
    sources: Array<{ id: string; factor: number }>;
  };
}

export interface StrengthSportDecisionTraceSelection {
  week: number;
  day: number;
  tag: string;
  pool: number;
  afterFilters: number;
  chosen: string[];
  focus?: string | null;
  weakPoints?: string[];
}

export interface StrengthSportDecisionTraceModifier {
  week: number;
  day: number;
  exerciseId: string;
  occurrence?: number;
  kind: string;
  value?: number | string;
}

export interface StrengthSportDecisionTrace {
  v: 1;
  weeks: StrengthSportDecisionTraceWeek[];
  selections?: StrengthSportDecisionTraceSelection[];
  modifiers?: StrengthSportDecisionTraceModifier[];
  truncated?: boolean;
}

export interface StrengthSportExplanationOptions {
  maxNodes?: number;
  includeSets?: boolean;
  /** Логи не используются этим движком (принимаются для совместимости сигнатуры). */
  logs?: unknown;
}

// ——— Подписи (только ярлыки, без новых чисел/порогов) ———

const MODE_RU: Record<string, string> = {
  weightlifting: 'Тяжёлая атлетика',
  strongman: 'Силовой экстрим',
  hybrid: 'Гибрид',
};

const GOAL_RU: Record<string, string> = {
  strength: 'Сила',
  hypertrophy: 'Масса',
  peaking: 'Пик',
  technique: 'Техника',
  maintenance: 'Поддержание',
};

const LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};

const PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  integration: 'интеграция',
  peaking: 'пик',
  deload: 'делод',
  transition: 'переход',
};

const VOLUME_TAG_RU: Record<string, string> = {
  high: 'высокая',
  base: 'базовая',
  low: 'низкая',
};

const LEVEL_LABEL: Record<StrengthSportExplanationLevel, string> = {
  plan: 'L0 · план',
  week: 'L1 · неделя',
  day: 'L2 · день',
  exercise: 'L3 · упражнение',
  set: 'L4 · сет/вес',
  source: 'L5 · источник',
};

const ALLOWED_EVIDENCE_LEVELS = new Set<string>([
  'high',
  'moderate',
  'low',
  'very_low',
  'expert',
  'heuristic',
  'no_data',
]);

// ——— Локальные доказательные теги (тот же формат, что и реестр) ———

const EXPERT_EVIDENCE: StrengthSportExplanationEvidence = {
  source: 'методика приложения: strength-sport-builder.engine.ts / progression.ts / loading.ts / pool.engine.ts',
  design: 'правила и формулы приложения (методика/эвристики)',
  level: 'expert',
  note: 'не персональный прогноз; РКИ в соревновательной ТА по большинству тем отсутствуют',
};

const HEURISTIC_EVIDENCE: StrengthSportExplanationEvidence = {
  source:
    'эвристика приложения: strength-sport-dup.ts / strength-sport-volume-wave.engine.ts / strength-sport-taper.engine.ts',
  design: 'методический выбор/параметр приложения',
  level: 'heuristic',
  note: 'эвристика приложения (не доказано); не персональный прогноз',
};

const NO_DATA_EVIDENCE: StrengthSportExplanationEvidence = {
  source: 'источник не указан (нет данных в плане/справочнике)',
  level: 'no_data',
  note: 'нет данных',
};

const EXPERT_UNCERTAINTY = {
  level: 'expert' as const,
  note: 'методика/эвристики приложения; не персональный прогноз; РКИ в соревновательной ТА нет',
};
const HEURISTIC_UNCERTAINTY = {
  level: 'heuristic' as const,
  note: 'эвристика/параметр приложения (не доказано); не персональный прогноз',
};
const NO_DATA_UNCERTAINTY = { level: 'no_data' as const, note: 'нет данных' };

function evidenceFromTag(tag: StrengthSportEvidenceTag, tagName: string): StrengthSportExplanationEvidence {
  return {
    source: tag.source,
    level: tag.level,
    note: tag.note,
    design: tag.design,
    tag: tagName,
  };
}

function cloneEvidence(e: StrengthSportExplanationEvidence): StrengthSportExplanationEvidence {
  return {
    source: e.source,
    level: e.level,
    ...(e.note ? { note: e.note } : {}),
    ...(e.design ? { design: e.design } : {}),
    ...(e.tag ? { tag: e.tag } : {}),
  };
}

// ——— Мелкие утилиты (детерминированные) ———

function isObj(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return 'нет данных';
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}

function fmtKg(n: number): string {
  return Number.isFinite(n) ? `${fmtNum(n)} кг` : 'нет данных';
}

function round25(v: number): number {
  return Math.round(v / 2.5) * 2.5;
}

function uniqStrings(arr: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of arr) {
    if (typeof raw !== 'string') continue;
    const s = raw.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function safeStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function phaseRu(phase: unknown): string {
  const p = String(phase ?? '');
  return PHASE_RU[p] ?? (p || 'нет данных');
}

function tagRu(tag: unknown): string {
  const t = String(tag ?? '');
  if (!t) return 'нет данных';
  return SESSION_TAG_RU[t] ?? t;
}

function evidenceLevelText(level: string): string {
  if (level === 'no_data') return 'нет данных';
  if (level in EVIDENCE_LEVEL_RU) return (EVIDENCE_LEVEL_RU as Record<string, string>)[level];
  return level;
}

// ——— Контекст: снимок, индексы плана и trace (строятся один раз) ———

interface ExerciseInfoEntry {
  why: ExerciseWhy | null;
  instr: ReturnType<typeof getExerciseInstructions>;
}

interface ExplainContext {
  plan: StrengthSportPlan;
  snapshot: StrengthSportInput | null;
  hasSnapshot: boolean;
  cycle: boolean;
  cycleId: string | null;
  trace: StrengthSportDecisionTrace | null;
  traceInvalid: boolean;
  weeksByNo: Map<number, StrengthSportWeek>;
  traceWeeksByNo: Map<number, StrengthSportDecisionTraceWeek>;
  selectionsByDay: Map<string, StrengthSportDecisionTraceSelection>;
  modifiersByExercise: Map<string, StrengthSportDecisionTraceModifier[]>;
  rationaleLines: string[];
  exerciseCache: Map<string, ExerciseInfoEntry>;
}

function normalizeTraceWeek(raw: any): StrengthSportDecisionTraceWeek | null {
  if (!isObj(raw)) return null;
  const week = finiteNum(raw.week);
  if (week === null) return null;
  const out: StrengthSportDecisionTraceWeek = { week };
  if (typeof raw.phaseSource === 'string' && raw.phaseSource.trim()) out.phaseSource = raw.phaseSource.trim();
  if (raw.autoDeload === true) out.autoDeload = true;
  if (isObj(raw.taper) && typeof raw.taper.kind === 'string' && raw.taper.kind.trim()) {
    out.taper = {
      kind: raw.taper.kind.trim(),
      ...(typeof raw.taper.preset === 'string' && raw.taper.preset.trim() ? { preset: raw.taper.preset.trim() } : {}),
    };
  }
  if (isObj(raw.volume)) {
    const before = finiteNum(raw.volume.before);
    const requested = finiteNum(raw.volume.requested);
    const target = finiteNum(raw.volume.target);
    const after = finiteNum(raw.volume.after);
    if (before !== null && requested !== null && target !== null && after !== null) {
      const sources = Array.isArray(raw.volume.sources)
        ? raw.volume.sources
            .filter(isObj)
            .map((s: any) => ({ id: safeStr(s.id, 'unknown'), factor: finiteNum(s.factor) ?? Number.NaN }))
            .filter((s: { id: string; factor: number }) => typeof s.id === 'string' && Number.isFinite(s.factor))
        : [];
      out.volume = { before, requested, target, after, sources };
    }
  }
  return out;
}

function normalizeTraceSelection(raw: any): StrengthSportDecisionTraceSelection | null {
  if (!isObj(raw)) return null;
  const week = finiteNum(raw.week);
  const day = finiteNum(raw.day);
  if (week === null || day === null) return null;
  const chosen = Array.isArray(raw.chosen) ? raw.chosen.filter((x: unknown): x is string => typeof x === 'string') : [];
  const out: StrengthSportDecisionTraceSelection = {
    week,
    day,
    tag: safeStr(raw.tag, ''),
    pool: finiteNum(raw.pool) ?? 0,
    afterFilters: finiteNum(raw.afterFilters) ?? 0,
    chosen,
  };
  if (raw.focus === null || typeof raw.focus === 'string') out.focus = raw.focus;
  if (Array.isArray(raw.weakPoints))
    out.weakPoints = raw.weakPoints.filter((x: unknown): x is string => typeof x === 'string');
  return out;
}

function normalizeTraceModifier(raw: any): StrengthSportDecisionTraceModifier | null {
  if (!isObj(raw)) return null;
  const week = finiteNum(raw.week);
  const day = finiteNum(raw.day);
  if (week === null || day === null) return null;
  const exerciseId = safeStr(raw.exerciseId, '');
  if (!exerciseId) return null;
  const kind = safeStr(raw.kind, '');
  if (!kind) return null;
  const out: StrengthSportDecisionTraceModifier = { week, day, exerciseId, kind };
  const occ = finiteNum(raw.occurrence);
  if (occ !== null) out.occurrence = occ;
  if (typeof raw.value === 'number' && Number.isFinite(raw.value)) out.value = raw.value;
  else if (typeof raw.value === 'string' && raw.value.trim()) out.value = raw.value.trim();
  return out;
}

function readDecisionTrace(plan: StrengthSportPlan): { trace: StrengthSportDecisionTrace | null; invalid: boolean } {
  const raw: any = (plan as any)?.decisionTrace;
  if (raw == null) return { trace: null, invalid: false };
  if (!isObj(raw) || raw.v !== 1) return { trace: null, invalid: true };
  const weeks = Array.isArray(raw.weeks)
    ? raw.weeks
        .map(normalizeTraceWeek)
        .filter((x: StrengthSportDecisionTraceWeek | null): x is StrengthSportDecisionTraceWeek => !!x)
    : [];
  const selections = Array.isArray(raw.selections)
    ? raw.selections
        .map(normalizeTraceSelection)
        .filter((x: StrengthSportDecisionTraceSelection | null): x is StrengthSportDecisionTraceSelection => !!x)
    : undefined;
  const modifiers = Array.isArray(raw.modifiers)
    ? raw.modifiers
        .map(normalizeTraceModifier)
        .filter((x: StrengthSportDecisionTraceModifier | null): x is StrengthSportDecisionTraceModifier => !!x)
    : undefined;
  return {
    trace: {
      v: 1,
      weeks,
      ...(selections ? { selections } : {}),
      ...(modifiers ? { modifiers } : {}),
      ...(raw.truncated === true ? { truncated: true } : {}),
    },
    invalid: false,
  };
}

function createContext(plan: StrengthSportPlan, snapshotArg?: StrengthSportInput | null): ExplainContext {
  const safePlan = (plan || ({} as StrengthSportPlan)) as StrengthSportPlan;
  const snapshot: StrengthSportInput | null = (snapshotArg ??
    safePlan.inputSnapshot ??
    null) as StrengthSportInput | null;
  const { trace, invalid } = readDecisionTrace(safePlan);
  const weeksByNo = new Map<number, StrengthSportWeek>();
  const rawWeeks = Array.isArray(safePlan.weeksData) ? safePlan.weeksData : [];
  for (const wk of rawWeeks) {
    if (!isObj(wk)) continue;
    const no = finiteNum(wk.week);
    if (no !== null) weeksByNo.set(no, wk as StrengthSportWeek);
  }
  const traceWeeksByNo = new Map<number, StrengthSportDecisionTraceWeek>();
  const selectionsByDay = new Map<string, StrengthSportDecisionTraceSelection>();
  const modifiersByExercise = new Map<string, StrengthSportDecisionTraceModifier[]>();
  if (trace) {
    for (const w of trace.weeks) if (!traceWeeksByNo.has(w.week)) traceWeeksByNo.set(w.week, w);
    for (const s of trace.selections || []) {
      const k = `${s.week}:${s.day}`;
      if (!selectionsByDay.has(k)) selectionsByDay.set(k, s);
    }
    for (const m of trace.modifiers || []) {
      const k = `${m.week}:${m.day}:${m.exerciseId}`;
      const arr = modifiersByExercise.get(k);
      if (arr) arr.push(m);
      else modifiersByExercise.set(k, [m]);
    }
  }
  const cycleId =
    snapshot && typeof snapshot.cycleId === 'string' && snapshot.cycleId.trim() ? snapshot.cycleId.trim() : null;
  const cycle = !!(cycleId || String(safePlan.patternId || '').startsWith('cycle:'));
  return {
    plan: safePlan,
    snapshot,
    hasSnapshot: !!snapshot,
    cycle,
    cycleId,
    trace,
    traceInvalid: invalid,
    weeksByNo,
    traceWeeksByNo,
    selectionsByDay,
    modifiersByExercise,
    rationaleLines: Array.isArray(safePlan.rationale)
      ? safePlan.rationale.filter((x) => typeof x === 'string' && x.trim())
      : [],
    exerciseCache: new Map(),
  };
}

function getExerciseInfo(ctx: ExplainContext, id: string): ExerciseInfoEntry {
  const key = String(id ?? '');
  const hit = ctx.exerciseCache.get(key);
  if (hit) return hit;
  let why: ExerciseWhy | null = null;
  try {
    why = key ? exerciseWhy(key) : null;
  } catch {
    why = null;
  }
  let instr: ReturnType<typeof getExerciseInstructions> = null;
  try {
    instr = key ? getExerciseInstructions(key) : null;
  } catch {
    instr = null;
  }
  const entry: ExerciseInfoEntry = { why, instr };
  ctx.exerciseCache.set(key, entry);
  return entry;
}

function getModifiersFor(
  ctx: ExplainContext,
  week: number,
  day: number,
  exerciseId: string,
  occurrence?: number,
): StrengthSportDecisionTraceModifier[] {
  const arr = ctx.modifiersByExercise.get(`${week}:${day}:${exerciseId}`);
  if (!arr || !arr.length) return [];
  if (occurrence === undefined) return arr.filter((m) => m.occurrence === undefined || m.occurrence === 0);
  return arr.filter((m) => m.occurrence === undefined || m.occurrence === occurrence);
}

function getSelection(ctx: ExplainContext, week: number, day: number): StrengthSportDecisionTraceSelection | null {
  return ctx.selectionsByDay.get(`${week}:${day}`) || null;
}

function missingNode(
  level: StrengthSportExplanationLevel,
  id: string,
  ref: StrengthSportExplanationRef,
  title: string,
  summary: string,
  gap: string,
): StrengthSportExplanationNode {
  return {
    id,
    level,
    ref,
    title,
    summary,
    details: [`Пробел: ${gap}`],
    source: ['методика приложения: strength-sport-plan-explanations.engine.ts'],
    evidence: cloneEvidence(NO_DATA_EVIDENCE),
    uncertainty: { level: 'no_data', note: gap },
    provenance: 'derived',
    dataGaps: [gap],
  };
}

// ——— Общие факты плана ———

function planWeeksData(plan: StrengthSportPlan): StrengthSportWeek[] {
  return Array.isArray(plan?.weeksData) ? plan.weeksData.filter(isObj) : [];
}

function maxSessionsPerWeek(plan: StrengthSportPlan): number {
  let max = 0;
  for (const wk of planWeeksData(plan)) {
    const n = Array.isArray(wk.sessions) ? wk.sessions.length : 0;
    if (n > max) max = n;
  }
  return max;
}

function firstWeekMaxSessions(plan: StrengthSportPlan): number {
  const wk = planWeeksData(plan)[0];
  return wk && Array.isArray(wk.sessions) ? wk.sessions.length : 0;
}

function plannedSetsOfExercise(ex: StrengthSportExercise): number {
  if (Array.isArray(ex?.workSets)) return ex.workSets.length;
  const n = finiteNum(ex?.sets);
  return n !== null && n >= 0 ? Math.round(n) : 0;
}

function weekSetsTotal(wk: StrengthSportWeek): number | null {
  const direct = finiteNum(wk?.totalSets);
  if (direct !== null) return direct;
  if (!Array.isArray(wk?.sessions)) return null;
  let sum = 0;
  for (const sess of wk.sessions) {
    if (!isObj(sess) || !Array.isArray(sess.exercises)) continue;
    for (const ex of sess.exercises) sum += plannedSetsOfExercise(ex);
  }
  return sum;
}

function sessionSetsTotal(sess: StrengthSportSession): number {
  let sum = 0;
  if (!Array.isArray(sess?.exercises)) return 0;
  for (const ex of sess.exercises) sum += plannedSetsOfExercise(ex);
  return sum;
}

function sessionTonnage(sess: StrengthSportSession): number {
  let sum = 0;
  if (!Array.isArray(sess?.exercises)) return 0;
  for (const ex of sess.exercises) {
    if (!Array.isArray(ex?.workSets)) continue;
    for (const ws of ex.workSets) {
      const w = finiteNum(ws?.weight);
      const r = finiteNum(ws?.reps);
      if (w !== null && w > 0 && r !== null && r > 0) sum += w * r;
    }
  }
  return sum;
}

function findSession(wk: StrengthSportWeek | undefined | null, day: number): StrengthSportSession | null {
  if (!wk || !Array.isArray(wk.sessions)) return null;
  for (const s of wk.sessions) {
    if (isObj(s) && finiteNum(s.day) === day) return s;
  }
  return null;
}

function sessionDayNumber(sess: StrengthSportSession, fallbackIndex = 0): number {
  const d = finiteNum(sess?.day);
  return d !== null ? d : fallbackIndex + 1;
}

function occurrenceOfExercise(session: StrengthSportSession, exerciseIndex: number): number {
  const list = Array.isArray(session?.exercises) ? session.exercises : [];
  const targetId = String(list[exerciseIndex]?.id ?? '');
  let occ = 0;
  for (let i = 0; i < exerciseIndex && i < list.length; i++) {
    if (String(list[i]?.id ?? '') === targetId) occ += 1;
  }
  return occ;
}

function resolveRationaleSource(cycle: boolean): string {
  return cycle
    ? 'strength-sport-ss-cycle-to-plan.engine.ts (rationale)'
    : 'strength-sport-builder.engine.ts (rationale)';
}

function collectPlanDataGaps(ctx: ExplainContext): string[] {
  const gaps: string[] = [];
  if (!ctx.trace) {
    gaps.push(
      ctx.traceInvalid
        ? 'decisionTrace присутствует, но имеет неверную версию/формат — не использован'
        : 'decisionTrace отсутствует (legacy-план или сборка без трассировки): выбор упражнений/фазы/модификаторы показаны по фактам плана и расчётным правилам',
    );
  } else if (ctx.trace.truncated) {
    gaps.push('decisionTrace помечен truncated: часть решений не записана');
  }
  if (!ctx.hasSnapshot) {
    gaps.push('inputSnapshot отсутствует: safety-контекст, множители бюджета и ПМ восстановлены только из полей плана');
  }
  if (finiteNum(ctx.plan.weeklyBudget) === null) gaps.push('weeklyBudget не записан в плане');
  if (!ctx.rationaleLines.length) gaps.push('rationale пуст — пояснения построены по полям плана');
  return gaps;
}

function planBudgetText(plan: StrengthSportPlan): string {
  const b = finiteNum(plan.weeklyBudget);
  return b !== null ? String(b) : 'нет данных';
}

function workMaxFrom(ctx: ExplainContext): StrengthSportInput['workMax'] {
  const fromSnap = ctx.snapshot?.workMax;
  if (fromSnap && isObj(fromSnap)) return fromSnap;
  if (ctx.plan.workMax && isObj(ctx.plan.workMax)) return ctx.plan.workMax;
  return {};
}

function injuriesText(input: StrengthSportInput | null): string {
  if (!input) return 'нет данных (inputSnapshot отсутствует)';
  const arr = Array.isArray(input.injuries) ? input.injuries : [];
  if (!arr.length) return 'не указаны';
  return arr
    .map((x) => {
      if (typeof x === 'string') return x;
      if (isObj(x)) {
        const parts = [x.location, x.type, x.severity, x.mode].filter((v) => typeof v === 'string' && v.trim());
        const ex = x.exclude === true ? 'исключить' : '';
        return [...parts, ex].filter(Boolean).join(' / ') || 'запись без описания';
      }
      return String(x);
    })
    .join('; ');
}

function listText(v: unknown): string {
  if (!Array.isArray(v)) return 'нет данных';
  const list = v.map((x) => String(x ?? '').trim()).filter(Boolean);
  return list.length ? list.join(', ') : 'не указаны';
}

function originLine(ctx: ExplainContext): string {
  const raw: any = (ctx.plan as any).source;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (isObj(raw)) {
    const bits = [raw.label, raw.id, raw.kind, raw.type, raw.name]
      .filter((v) => typeof v === 'string' && v.trim())
      .map((v) => String(v).trim());
    if (bits.length) return bits.join(' · ');
  }
  const cid =
    ctx.cycleId ||
    (typeof ctx.plan.patternId === 'string' && ctx.plan.patternId.startsWith('cycle:')
      ? ctx.plan.patternId.slice(6)
      : '');
  if (cid) {
    const mode = ctx.snapshot?.cycleMode || 'faithful';
    return `интернет-цикл ${cid} (режим ${mode}) — происхождение из inputSnapshot.cycleId; поле source не записано`;
  }
  return 'происхождение не записано: параметрическая сборка builder по inputSnapshot (поле source отсутствует)';
}

function patternInfo(ctx: ExplainContext): { id: string; name: string; description: string } | null {
  const id = String(ctx.plan.patternId || '');
  if (!id || id.startsWith('cycle:')) return null;
  const p = getStrengthSportPattern(id);
  if (!p) return null;
  return { id: p.id, name: p.name, description: p.description };
}

// ——— Фазы недели (для L1/L2) ———

interface WeekPhaseInfo {
  rawPhase: string;
  nextRawPhase: string;
  distribution: string[];
  autoDeloadCandidates: number[];
  autoDeload: boolean;
  matchesPlan: boolean;
  sourceLabel: string;
  sourceFormula: string;
}

function computeWeekPhaseInfo(ctx: ExplainContext, weekNo: number, wk: StrengthSportWeek): WeekPhaseInfo | null {
  if (ctx.cycle) return null;
  const snap = ctx.snapshot;
  if (!snap) return null;
  const totalWeeks = finiteNum(ctx.plan.weeks) ?? planWeeksData(ctx.plan).length;
  const goal = String(ctx.plan.goal || 'strength');
  const mode = String(ctx.plan.mode || 'weightlifting');
  const hasDates = !!(snap.competitionDate && snap.startDate);
  const phaseAt = (w: number): string =>
    hasDates
      ? String(phaseForDate(w, totalWeeks, goal, snap.competitionDate as string, snap.startDate as string, mode) as any)
      : String(phaseForWeek(w, totalWeeks, goal, mode) as any);
  const rawPhase = phaseAt(weekNo);
  const nextRawPhase = weekNo < totalWeeks ? phaseAt(weekNo + 1) : rawPhase;
  const distribution = buildPhaseDistribution(totalWeeks, goal, mode);
  const autoDeloadCandidates = snap.autoDeload === false ? [] : autoDeloadWeeks(totalWeeks);
  const autoDeload =
    autoDeloadCandidates.includes(weekNo) &&
    rawPhase !== 'deload' &&
    rawPhase !== 'peaking' &&
    nextRawPhase !== 'deload';
  const planPhase = String(wk.phase || '');
  const matchesPlan = autoDeload ? planPhase === 'deload' : planPhase === rawPhase;
  const sourceLabel = hasDates ? 'phaseForDate' : 'phaseForWeek';
  const sourceFormula = hasDates
    ? `${sourceLabel}(${weekNo}, ${totalWeeks}, ${goal}, ${snap.competitionDate}, ${snap.startDate}, ${mode}) = ${rawPhase}`
    : `${sourceLabel}(${weekNo}, ${totalWeeks}, ${goal}, ${mode}) = ${rawPhase}`;
  return {
    rawPhase,
    nextRawPhase,
    distribution,
    autoDeloadCandidates,
    autoDeload,
    matchesPlan,
    sourceLabel,
    sourceFormula,
  };
}

// ——— L0 · ПЛАН ———

function buildPlanNode(ctx: ExplainContext): StrengthSportExplanationNode {
  const { plan, snapshot } = ctx;
  const mode = String(plan.mode || 'weightlifting');
  const goal = String(plan.goal || 'strength');
  const level = String(plan.level || 'intermediate');
  const modeLabel = MODE_RU[mode] || mode;
  const goalLabel = GOAL_RU[goal] || goal;
  const levelLabel = LEVEL_RU[level] || level;
  const weeks = finiteNum(plan.weeks) ?? planWeeksData(plan).length;
  const maxSessions = maxSessionsPerWeek(plan);
  const firstSessions = firstWeekMaxSessions(plan);
  const requestedDays = finiteNum(snapshot?.daysPerWeek);
  const days =
    finiteNum(snapshot?.sessionsPerWeekActual) ??
    (requestedDays !== null ? requestedDays : firstSessions || maxSessions || 0);
  const pat = patternInfo(ctx);
  const patternLabel = pat
    ? `${pat.name} (${pat.id})`
    : ctx.cycle
      ? `интернет-цикл ${ctx.cycleId || plan.patternId}`
      : String(plan.patternId || 'нет данных');
  const budgetText = planBudgetText(plan);
  const firstRationale = ctx.rationaleLines[0] || 'rationale пуст';
  const details: string[] = [];

  details.push(
    `Факт: спорт ${mode} (${modeLabel}), цель ${goal} (${goalLabel}), уровень ${level} (${levelLabel}); ${weeks} нед × ${days} дн/нед; сплит ${patternLabel}; фактически максимум сессий в неделе: ${maxSessions || 'нет данных'}.`,
  );
  details.push(`Факт (происхождение): ${originLine(ctx)}.`);
  details.push(
    `Формула (бюджет): weeklyBudget = ${budgetText} сетов/нед (поле плана; strength-sport-builder.engine.ts:494-513,597-609; strength-sport-ss-cycle-to-plan.engine.ts:199-237). ПЭД-контекст: mrvMult = 1.00 — ПЭД не меняет объём (нет ААС-специфичных РКИ; strength-sport-ped-adaptation.ts:1-30); дозы не назначаются.`,
  );
  const labRaw = finiteNum((snapshot as any)?.labMrvMultiplier);
  const labNote = labRaw !== null && labRaw > 0 ? fmtNum(labRaw) : '1';
  const budgetRationale = ctx.rationaleLines.find((l) => /Recovery\s*×/i.test(l) || /Budget\s+\d+/i.test(l));
  details.push(
    `Факт (множители бюджета): labMrvMultiplier = ${labNote} (только явный врачебный вход; иначе 1); вклад питания/восстановления и уровень-база — из builder/cycle${budgetRationale ? `; строка rationale: «${budgetRationale}»` : '; строка Recovery/Nutrition в rationale не найдена'}; движок пояснений не пересчитывает хранилище/HRV-историю.`,
  );

  const peds = Array.isArray(snapshot?.peds) ? snapshot!.peds.filter((x) => typeof x === 'string' && x.trim()) : [];
  if (peds.length > 0 || level === 'enhanced') {
    details.push(
      `Факт (ПЭД-контекст, без доз): уровень ${level}${peds.length ? `, вещества в профиле: ${peds.length} поз.` : ', вещества в профиле не указаны'}; adaptForPEDsSS возвращает mrvMult = 1.00 → ПЭД не меняет объём (нет ААС-специфичных РКИ); дозы не назначаются и не запрашиваются; сырой details ПЭД не выводится (только предупреждения/дисклеймер). enhanced в прогрессии ПМ идёт как advanced (strength-sport-progression.ts:65-73).`,
    );
  } else {
    details.push(
      'Факт (ПЭД-контекст): вещества в профиле не указаны; mrvMult = 1.00 — ПЭД не меняет объём (нет ААС-специфичных РКИ); дозы не назначаются.',
    );
  }
  if (
    plan.level === 'beginner' &&
    snapshot &&
    ((snapshot.dupMode && snapshot.dupMode !== 'off') || snapshot.blockModel === 'wave')
  ) {
    details.push('Факт: DUP не применён — уровень beginner (strength-sport-dup.ts:38-40).');
  }

  if (snapshot) {
    const eq = Array.isArray(snapshot.equipment) ? snapshot.equipment.filter((x) => typeof x === 'string') : [];
    details.push(
      `Факт (safety): травмы/ограничения — ${injuriesText(snapshot)}; мобильность — ${listText(snapshot.mobilityRestrictions)}; исключённые упражнения — ${listText(snapshot.excludedExercises)}; оборудование — ${eq.length ? eq.join(', ') : 'не задано (спецснаряды считаются доступными)'}; даты: старт ${safeStr(snapshot.startDate, 'не задан')}, пик ${safeStr(snapshot.competitionDate, 'не задан')}.`,
    );
    if (Array.isArray(snapshot.excludedExercises) && snapshot.excludedExercises.length) {
      details.push(
        `Предупреждение: исключённые упражнения (${snapshot.excludedExercises.join(', ')}) отсекаются фильтром пула (strength-sport-pool.engine.ts:313-317).`,
      );
    }
    if (Array.isArray(snapshot.injuries) && snapshot.injuries.length) {
      details.push(
        'Предупреждение: травмы/ограничения учитываются фильтрами пула и gentleFactor (strength-sport-pool.engine.ts:436-513); это правило нагрузки приложения, не диагноз и не лечение — при боли обратитесь к врачу.',
      );
    }
    const workModeRaw = (snapshot as any).workMode;
    if (typeof workModeRaw === 'string' && workModeRaw.trim()) {
      details.push(
        `Факт (режим мастера): workMode=${workModeRaw.trim()} — метаданные сборки (inputSnapshot.workMode), на расчёт плана не влияют.`,
      );
    }
    const wm = workMaxFrom(ctx);
    const wmKeys = Object.keys(wm).filter((k) => finiteNum((wm as any)[k]) !== null);
    if (wmKeys.length) {
      details.push(
        `Факт (ПМ из снимка): ${wmKeys.map((k) => `${k}=${fmtNum(Number((wm as any)[k]))}`).join(', ')} кг (workMax; placeholder-фолбэк 60/80/100/120 — pool:691-729).`,
      );
    }
  } else {
    details.push(
      'Пробел (safety): inputSnapshot отсутствует — травмы/мобильность/исключения/оборудование/даты/ПМ не переданы (нет данных).',
    );
  }

  if (Array.isArray(plan.usedPlaceholderWorkMax) && plan.usedPlaceholderWorkMax.length) {
    details.push(
      `Предупреждение: ПМ взяты из placeholder-базы 60/80/100/120 для: ${plan.usedPlaceholderWorkMax.join(', ')} — план не персональный (strength-sport-pool.engine.ts:711-729).`,
    );
  }
  if (plan.readiness) {
    details.push(
      `Факт (готовность новичка, IWF L1): stage=${safeStr(plan.readiness.stage, 'нет данных')}, unlocked=${plan.readiness.unlocked === true}; ${safeStr(plan.readiness.note)}.`,
    );
  }
  if (plan.masters) {
    details.push(
      `Факт (masters): ${safeStr(plan.masters.ageGroup, 'возрастная группа не указана')}, частота ≤${plan.masters.frequencyCap}/нед — ${safeStr(plan.masters.note)}.`,
    );
  }
  if (plan.female) {
    const parts = [
      ...(Array.isArray(plan.female.prompts) ? plan.female.prompts : []),
      safeStr(plan.female.note),
    ].filter(Boolean);
    if (parts.length) details.push(`Факт (женский скрининг): ${parts.join('; ')}.`);
  }
  if (plan.autoregulation) {
    const a = plan.autoregulation;
    details.push(
      `Факт (авторегуляция): level=${safeStr(a.level, 'нет данных')}; flags=${(a.flags || []).join(', ') || 'нет'}; advice=${(a.advice || []).join('; ') || 'нет'}.`,
    );
  }

  const warnings = uniqStrings([
    ...(Array.isArray(plan.validation?.warnings) ? plan.validation.warnings : []),
    ...(Array.isArray(plan.buildWarnings) ? plan.buildWarnings : []),
  ]);
  if (warnings.length) {
    for (const w of warnings.slice(0, 12)) details.push(`Предупреждение сборки: ${w}`);
    if (warnings.length > 12)
      details.push(`Предупреждение сборки: … ещё ${warnings.length - 12} (см. validation/buildWarnings).`);
  } else {
    details.push('Факт: предупреждений сборки нет (validation.warnings пуст).');
  }

  for (const line of ctx.rationaleLines) {
    details.push(`Факт (rationale): ${line}`);
  }

  const sources = uniqStrings([
    'strength-sport-builder.engine.ts:494-513,517-781,597-609,1329-1348,1439-1526,1539-1583',
    ctx.cycle
      ? 'strength-sport-ss-cycle-to-plan.engine.ts:478-715,1327-1353'
      : 'strength-sport-progression.ts:65-99,155-258',
    'strength-sport-ped-adaptation.ts:1-30',
    'strength-sport-pool.engine.ts:313-513,691-729',
    'strength-sport-taper.engine.ts:94-133,203-234',
    'strength-sport-split-patterns.ts:26-140',
    'strength-sport-ta-methodology.ts:23-115',
    resolveRationaleSource(ctx.cycle),
  ]);

  const dataGaps = collectPlanDataGaps(ctx);
  dataGaps.push('боль/красные флаги не хранятся в плане (локальный журнал) — в этом узле не учтены');

  const budgetPhrase = budgetText === 'нет данных' ? 'weeklyBudget не записан' : `бюджет ${budgetText} сетов/нед`;
  const summary =
    `${modeLabel} · ${goalLabel} · ${levelLabel}: ${weeks} нед × ${days} дн, сплит ${patternLabel}; ${budgetPhrase}; ` +
    `ПЭД: mrvMult = 1.00 (ПЭД не меняет объём, нет ААС-специфичных РКИ), дозы не назначаются; rationale: ${firstRationale}`;

  return {
    id: 'plan',
    level: 'plan',
    ref: {},
    title: `План: ${modeLabel} · ${goalLabel} · ${levelLabel} · ${weeks} нед × ${days} дн`,
    summary,
    details,
    source: sources,
    evidence: cloneEvidence(EXPERT_EVIDENCE),
    uncertainty: { ...EXPERT_UNCERTAINTY },
    provenance: ctx.trace ? 'trace' : 'derived',
    dataGaps: uniqStrings(dataGaps),
  };
}

// ——— L1 · НЕДЕЛЯ ———

function buildWeekNode(ctx: ExplainContext, weekNo: number): StrengthSportExplanationNode {
  const wk = ctx.weeksByNo.get(weekNo);
  const id = `week:${weekNo}`;
  const ref: StrengthSportExplanationRef = { week: weekNo };
  if (!wk) {
    return missingNode(
      'week',
      id,
      ref,
      `Неделя ${weekNo} — нет данных`,
      `Неделя ${weekNo} отсутствует в плане (недели 1…${ctx.plan.weeks}).`,
      `неделя ${weekNo} не найдена в weeksData`,
    );
  }
  const { plan, snapshot } = ctx;
  const phase = String(wk.phase || 'accumulation');
  const phaseTitle = typeof wk.phaseTitle === 'string' && wk.phaseTitle.trim() ? wk.phaseTitle.trim() : '';
  const isDeload = wk.deload === true || phase === 'deload';
  const isTaper = wk.taper === true;
  const volumeTag = wk.volumeTag ? String(wk.volumeTag) : '';
  const sessions = Array.isArray(wk.sessions) ? wk.sessions.filter(isObj) : [];
  const setsTotal = weekSetsTotal(wk);
  const tonnageTotal = finiteNum(wk.totalTonnage);
  const setsText = setsTotal !== null ? String(setsTotal) : 'нет данных';
  const tonnageText = tonnageTotal !== null ? fmtNum(tonnageTotal) : 'нет данных';
  const traceWeek = ctx.traceWeeksByNo.get(weekNo) || null;
  const phaseInfo = computeWeekPhaseInfo(ctx, weekNo, wk);
  const details: string[] = [];
  const dataGaps: string[] = [];

  details.push(
    `Факт: неделя ${weekNo} из ${finiteNum(plan.weeks) ?? planWeeksData(plan).length}; фаза ${phase} (${phaseRu(phase)})${phaseTitle ? `, phaseTitle «${phaseTitle}»` : ''}; deload=${isDeload}; taper=${isTaper}; volumeTag=${volumeTag || 'не задан'}; сессий=${sessions.length}; totalSets=${setsText}; totalTonnage=${tonnageText === 'нет данных' ? 'нет данных' : `${tonnageText} кг`}.`,
  );

  if (traceWeek?.phaseSource) {
    details.push(
      `Факт (decisionTrace.weeks): phaseSource=${traceWeek.phaseSource}; autoDeload=${traceWeek.autoDeload === true}; taper=${traceWeek.taper ? `${traceWeek.taper.kind}${traceWeek.taper.preset ? ` (${traceWeek.taper.preset})` : ''}` : 'нет'}.`,
    );
    if (traceWeek.autoDeload && !isDeload) {
      dataGaps.push(
        'decisionTrace.weeks.autoDeload=true, но в плане неделя не помечена deload — план изменён после трассировки',
      );
    }
  } else if (ctx.cycle) {
    details.push(
      `Пробел: фаза недели взята из шаблона интернет-цикла ${ctx.cycleId || plan.patternId} (meta.phases; strength-sport-ss-cycle-to-plan.engine.ts:104-113,670-679); phaseSource в decisionTrace не записан — точный источник фазы не восстановлен.`,
    );
    dataGaps.push('фаза интернет-цикла: decisionTrace.weeks.phaseSource отсутствует');
  } else if (phaseInfo) {
    const autoList = phaseInfo.autoDeloadCandidates;
    details.push(
      `Формула (фаза): ${phaseInfo.sourceFormula}; распределение buildPhaseDistribution(${plan.weeks}, ${plan.goal}, ${plan.mode}): ${phaseInfo.distribution.join(' → ')}; autoDeloadWeeks(${plan.weeks}) = [${autoList.join(', ')}]; правило builder: авто-делод не ставится, если сырая фаза deload/peaking или следующая неделя deload (strength-sport-builder.engine.ts:776-781; taper:130-133) → авто-делод ${phaseInfo.autoDeload ? 'сработал' : 'не сработал'}; факт в плане: phase=${phase}${phaseInfo.matchesPlan ? '' : ' — расхождение с расчётом (план переопределён/изменён)'}.`,
    );
    if (!phaseInfo.matchesPlan)
      dataGaps.push('фаза недели не совпадает с phaseForWeek/autoDeload по inputSnapshot — план переопределён');
  } else {
    details.push(
      'Пробел: inputSnapshot отсутствует — phaseForWeek/phaseForDate и авто-делод не пересчитаны; фаза показана как факт плана.',
    );
    dataGaps.push('inputSnapshot отсутствует: источник фазы не восстановлен');
  }

  if (isDeload) {
    if (!ctx.cycle) {
      const sampleTag = sessions[0]?.sessionTag;
      const pctDeload = pctForSS('deload', String(plan.goal || 'strength'), sampleTag);
      details.push(
        `Формула (делод): сеты = max(2, round(sets × 0.6)); вес = round(вес_до_делода × 0.6 / 2.5) × 2.5; RIR = 4 (strength-sport-builder.engine.ts:1096-1099; rationale про делод — там же:1566). pctForSS('deload', ${plan.goal}, ${sampleTag || '—'}) = ${pctDeload.toFixed(2)}; т.е. pct ${pctDeload.toFixed(2)} × вес ×0.6 → ≈${(pctDeload * 0.6).toFixed(2)} от ПМ: два множителя применяются последовательно — это фактическая логика движка, а не ошибка пояснения.`,
      );
    } else {
      details.push(
        'Факт (делод цикла): веса и проценты недели заданы шаблоном; делод-ветка цикла режет дистанцию переносок ×0.5 и повторы камней ×0.7, RIR по pct (strength-sport-ss-cycle-to-plan.engine.ts:793-799,848-868); множитель веса ×0.6 builder к шаблону не применяется.',
      );
    }
    const deloadRationale = ctx.rationaleLines.filter((l) => /елод|разгруз/i.test(l)).slice(0, 3);
    for (const line of deloadRationale) details.push(`Факт (rationale): ${line}`);
  }

  if (isTaper) {
    if (traceWeek?.taper) {
      details.push(
        `Факт (decisionTrace.weeks.taper): kind=${traceWeek.taper.kind}${traceWeek.taper.preset ? `, preset=${traceWeek.taper.preset}` : ''}; множители — по правилам тейпера/сессии.`,
      );
    } else if (ctx.cycle) {
      details.push(
        `Факт (тейпер цикла): неделя помечена taper в шаблоне интернет-цикла ${ctx.cycleId || plan.patternId}; точные множители шаблона не записаны в decisionTrace.taper — см. комментарии сетов/rationale.`,
      );
      dataGaps.push('тейпер цикла: decisionTrace.weeks.taper отсутствует — множители не восстановлены');
    } else if (snapshot) {
      const taperWeeksOuter = clampTaperWeeks(snapshot.taperWeeks ?? (plan.goal === 'peaking' ? 1 : 0));
      const weekFromEnd = (finiteNum(plan.weeks) ?? planWeeksData(plan).length) - weekNo + 1;
      const isOuterTaper =
        taperWeeksOuter > 0 &&
        weekNo > (finiteNum(plan.weeks) ?? planWeeksData(plan).length) - taperWeeksOuter &&
        (plan.goal === 'peaking' || phase === 'peaking' || phase === 'deload');
      if (isOuterTaper) {
        const tp = resolveTaperPlan(String(plan.mode || 'weightlifting'), weekFromEnd, snapshot.blockModel);
        const modeLabel = plan.mode === 'weightlifting' ? 'WL_TAPER' : 'Winwood';
        details.push(
          `Формула (тейпер): ${modeLabel} / resolveTaperPlan('${plan.mode}', W-${weekFromEnd}${snapshot.blockModel ? `, '${snapshot.blockModel}'` : ''}) → объём ×${tp.volumeMult}, вес ×${tp.intensityPctMult}, assistance=${tp.assistance} (strength-sport-taper.engine.ts:94-127,203-214; builder:1085-1095).`,
        );
      } else if (snapshot.competitionDate) {
        details.push(
          `Факт (тейпер у даты старта ${snapshot.competitionDate}): действует resolveSessionDateTaper по дням до старта (strength-sport-taper.engine.ts:264-292); точные множители по дням — в комментариях сессий/rationale.`,
        );
      } else {
        details.push('Пробел: неделя помечена taper, но множители не восстановлены (нет trace.taper/дат старта).');
        dataGaps.push('тейпер недели: множители не восстановлены без decisionTrace.taper');
      }
    } else {
      details.push('Пробел: inputSnapshot отсутствует — множители тейпера не восстановлены.');
      dataGaps.push('тейпер: inputSnapshot отсутствует');
    }
    const taperRationale = ctx.rationaleLines.filter((l) => /тейпер|тапер|Taper/i.test(l)).slice(0, 3);
    for (const line of taperRationale) details.push(`Факт (rationale): ${line}`);
  }

  details.push(
    `Факт (волна объёма): volumeWavePct=${snapshot ? String(snapshot.volumeWavePct ?? 0) : 'нет данных'}, volumeWaveScope=${snapshot?.volumeWaveScope || 'all'}; volumeTag=${volumeTag || 'не задан'}${volumeTag ? ` (${VOLUME_TAG_RU[volumeTag] || volumeTag})` : ''}.${!volumeTag ? ' volumeTag не задан: волна выключена либо неделя делод/тейпер (strength-sport-builder.engine.ts:1479-1489).' : ''}`,
  );
  if (traceWeek?.volume) {
    const v = traceWeek.volume;
    details.push(
      `Формула (decisionTrace.weeks.volume): before=${v.before}, requested=${v.requested}, target=${v.target}, after=${v.after}; источники: ${v.sources.length ? v.sources.map((s) => `${s.id} ×${s.factor}`).join(', ') : 'нет'}.`,
    );
  } else {
    details.push(
      `Пробел: decisionTrace.volume для недели ${weekNo} отсутствует — вклад волны/фазы/masters в объём не восстановлен; показан факт totalSets=${setsText}.`,
    );
    dataGaps.push(`decisionTrace.weeks[${weekNo}].volume отсутствует — как получен объём, не восстановлено`);
  }

  if (sessions.length) {
    details.push(
      `Факт (состав недели): ${sessions.map((s) => `д${sessionDayNumber(s)}:${safeStr(s.sessionTag, 'нет данных')}`).join(', ')}.`,
    );
  }

  const phaseLabel = phaseTitle || phaseRu(phase);
  const title = `Неделя ${weekNo} — ${phaseLabel}${isDeload && phase !== 'deload' ? ' (делод)' : ''}${isTaper ? ' · тейпер' : ''}${volumeTag ? ` · волна ${VOLUME_TAG_RU[volumeTag] || volumeTag}` : ''}`;
  const whyShort = traceWeek?.phaseSource
    ? `источник фазы: ${traceWeek.phaseSource}${traceWeek.autoDeload ? ', авто-делод' : ''}`
    : phaseInfo
      ? `${phaseInfo.sourceFormula}${phaseInfo.autoDeload ? ', авто-делод' : ''}`
      : ctx.cycle
        ? `фаза из шаблона цикла ${ctx.cycleId || plan.patternId}`
        : 'источник фазы: нет данных';
  const summary =
    `Фаза ${phaseRu(phase)}${phaseTitle ? ` («${phaseTitle}»)` : ''}${isDeload && phase !== 'deload' ? ', делод' : ''}${isTaper ? ', тейпер' : ''}; ` +
    `волна: ${volumeTag ? `${volumeTag} (${VOLUME_TAG_RU[volumeTag] || volumeTag})` : 'не задана'}; ${sessions.length} сессий, ${setsText} сетов, тоннаж ${tonnageText} кг; ${whyShort}.`;

  const sources = uniqStrings([
    'strength-sport-builder.engine.ts:740-781,1096-1099,1439-1526,1539-1583',
    ctx.cycle
      ? 'strength-sport-ss-cycle-to-plan.engine.ts:670-715,793-868,1256-1273'
      : 'strength-sport-progression.ts:155-258',
    'strength-sport-taper.engine.ts:94-133,203-234,313-378',
    'strength-sport-volume-wave.engine.ts:68-77,237-277',
    resolveRationaleSource(ctx.cycle),
  ]);

  let evidence: StrengthSportExplanationEvidence;
  let uncertainty: { level: 'expert' | 'heuristic' | 'no_data' | 'derived'; note: string };
  if (isTaper) {
    evidence = evidenceFromTag(EVIDENCE_TAPER, 'TAPER');
    uncertainty = {
      level: 'heuristic',
      note: 'тейпер — диапазоны практики (уровень доказательности low в реестре); пик не гарантируется',
    };
  } else if (volumeTag) {
    evidence = cloneEvidence(HEURISTIC_EVIDENCE);
    uncertainty = { level: 'heuristic', note: 'амплитуда волны — параметр пользователя, не норма из литературы' };
  } else if (isDeload) {
    evidence = cloneEvidence(EXPERT_EVIDENCE);
    uncertainty = {
      level: 'expert',
      note: 'делод — правило/практика приложения (вес ×0.6, сеты ×0.6, RIR 4); не индивидуальный прогноз',
    };
  } else {
    evidence = cloneEvidence(EXPERT_EVIDENCE);
    uncertainty = { ...EXPERT_UNCERTAINTY };
  }

  if (!traceWeek) {
    if (ctx.cycle) {
      dataGaps.push(`decisionTrace.weeks для недели ${weekNo} отсутствует — phaseSource/volume не восстановлены`);
    } else {
      dataGaps.push(
        `decisionTrace.weeks для недели ${weekNo} отсутствует — phaseSource/autoDeload/volume показаны по расчёту и фактам плана`,
      );
    }
  } else if (!traceWeek.volume) {
    // gap already added above
  }
  if (!snapshot && !ctx.cycle) dataGaps.push('inputSnapshot отсутствует: volumeWavePct и авто-делод не проверены');
  if (ctx.trace?.truncated) dataGaps.push('decisionTrace помечен truncated: часть недель/решений не записана');

  return {
    id,
    level: 'week',
    ref,
    title,
    summary,
    details,
    source: sources,
    evidence,
    uncertainty,
    provenance: traceWeek ? 'trace' : 'derived',
    dataGaps: uniqStrings(dataGaps),
  };
}

// ——— L2 · ДЕНЬ ———

function buildDayNode(
  ctx: ExplainContext,
  weekNo: number,
  day: number,
  wk: StrengthSportWeek | null,
  session: StrengthSportSession | null,
  sessionIndex: number,
): StrengthSportExplanationNode {
  const id = `day:${weekNo}:${day}`;
  const ref: StrengthSportExplanationRef = { week: weekNo, day };
  if (!wk) {
    return missingNode(
      'day',
      id,
      ref,
      `День ${day} недели ${weekNo} — нет данных`,
      `Неделя ${weekNo} отсутствует в плане.`,
      `неделя ${weekNo} не найдена`,
    );
  }
  if (!session) {
    return missingNode(
      'day',
      id,
      ref,
      `День ${day} недели ${weekNo} — нет данных`,
      `В неделе ${weekNo} нет сессии с днём ${day}.`,
      `сессия day=${day} не найдена в неделе ${weekNo}`,
    );
  }
  const { plan, snapshot } = ctx;
  const phase = String(wk.phase || 'accumulation');
  const tag = String(session.sessionTag || '');
  const tagRussian = tagRu(tag);
  const character = String(session.character || 'нет данных');
  const isDeload = wk.deload === true || phase === 'deload';
  const isTaper = wk.taper === true;
  const volumeTag = wk.volumeTag ? String(wk.volumeTag) : '';
  const exs = Array.isArray(session.exercises) ? session.exercises.filter(isObj) : [];
  const muscles = tag && SS_TAG_MUSCLES[tag] ? SS_TAG_MUSCLES[tag] : null;
  const focusLine = tag && SS_SESSION_FOCUS[tag] ? SS_SESSION_FOCUS[tag] : '';
  const setsCount = sessionSetsTotal(session);
  const tonnage = sessionTonnage(session);
  const details: string[] = [];
  const dataGaps: string[] = [];
  const sessionCount = Array.isArray(wk.sessions) ? wk.sessions.length : 0;

  details.push(
    `Факт: день ${day} (сессия ${sessionIndex + 1} из ${sessionCount || 'нет данных'}) · тег ${tag || 'нет данных'} (${tagRussian}) · характер «${character}»${isDeload ? ' (делод)' : ''}; фокус сессии: ${safeStr(session.focus, '') || (muscles ? muscles.join(', ') : 'нет данных')}; упражнений: ${exs.length}; сетов: ${setsCount}; тоннаж: ${fmtNum(tonnage)} кг.`,
  );
  details.push(
    `Факт (мышцы/назначение): SS_TAG_MUSCLES['${tag}'] = ${muscles ? muscles.join(', ') : 'нет данных о теге'}; SS_SESSION_FOCUS['${tag}'] = ${focusLine || 'нет данных о теге'}; дата: ${safeStr(session.date, 'не задана')}; время: ${safeStr(session.time, 'не задано')}; длительность: ${session.durationMin !== undefined && finiteNum(session.durationMin) !== null ? `${fmtNum(Number(session.durationMin))} мин` : 'нет данных'}.`,
  );

  const pat = patternInfo(ctx);
  if (pat) {
    const rawSchedule = getStrengthSportPattern(pat.id)?.schedule;
    let slotNote = 'слот расписания не сопоставлен';
    if (Array.isArray(rawSchedule) && rawSchedule.length) {
      const rotation = getStrengthSportPattern(pat.id)?.rotationDays || 7;
      const idx = ((weekNo - 1) * 7 + (day - 1)) % rotation;
      const slot: any = rawSchedule[idx];
      if (slot && slot.kind === 'тренировка') {
        slotNote =
          slot.sessionTag === tag
            ? `слот расписания: ${slot.sessionTag}, характер ${slot.character ?? 'нет данных'}`
            : `слот расписания: ${slot.sessionTag ?? 'без тега'} (в плане тег ${tag}); возможна правка/rolling`;
      } else if (slot) {
        slotNote = `слот расписания: ${slot.kind}`;
      }
    }
    details.push(`Факт (сплит): ${pat.name} (${pat.id}); ${slotNote}; описание: ${pat.description}.`);
  } else if (ctx.cycle) {
    details.push(
      `Факт (сплит): день из шаблона интернет-цикла ${ctx.cycleId || plan.patternId}; теги/характер дня — данные шаблона (strength-sport-ss-cycle-to-plan.engine.ts:1057-1067).`,
    );
  } else {
    details.push(
      `Факт (сплит): паттерн ${plan.patternId || 'нет данных'} не найден в справочнике сплитов — расписание показано по факту плана.`,
    );
    dataGaps.push('сплит не найден в strength-sport-split-patterns — расписание/описание недоступны');
  }

  details.push(
    `Факт (почему день в этой неделе): неделя ${weekNo} — фаза ${phaseRu(phase)}${isDeload ? ' (делод)' : ''}${isTaper ? ' (тейпер)' : ''}; волна: ${volumeTag || 'не задана'}; день идёт как «${character}»${isDeload ? ' — в делод-неделе характер принудительно «лёг» (strength-sport-builder.engine.ts:1274,1343), RIR 4 и вес ×0.6 (builder:1096-1099)' : ''}.`,
  );

  if (snapshot) {
    if (plan.outsideMetrics) {
      const om: any = plan.outsideMetrics;
      details.push(
        `Факт (вне зала): weeklyLoad=${fmtNum(Number(om.weeklyLoad))}, interference=${safeStr(om.interference, 'нет данных')}, volumeMultiplier=${fmtNum(Number(om.volumeMultiplier))} (outside-load.engine; builder:660-663).`,
      );
    } else if (snapshot.outsideLoad) {
      const ol: any = snapshot.outsideLoad;
      details.push(
        `Факт (вне зала, вход): sessionsPerWeek=${fmtNum(Number(ol.sessionsPerWeek))}, interference=${safeStr(ol.interference, 'нет данных')}; множитель объёма не пересчитывался движком пояснений.`,
      );
    } else {
      details.push(
        'Пробел: вне зала не передано — влияние внешней нагрузки на день не рассчитано (нет данных, а не «всё хорошо»).',
      );
      dataGaps.push('внешняя нагрузка (outsideLoad) не передана — нет данных');
    }
    if (snapshot.acwr) {
      const a: any = snapshot.acwr;
      details.push(
        `Факт (ACWR): zone=${safeStr(a.zone, 'нет данных')}, ratio=${fmtNum(Number(a.ratio))} → правило объёма/советов (strength-sport-builder.engine.ts:585-592; strength-sport-ta-autoregulation.engine.ts:43-51); это эвристика приложения, не норма.`,
      );
    } else {
      details.push('Пробел: ACWR не передан — влияние острой/хронической нагрузки не рассчитано (нет данных).');
      dataGaps.push('ACWR не передан — нет данных');
    }
    if (typeof snapshot.velocityLossPct === 'number' && Number.isFinite(snapshot.velocityLossPct)) {
      details.push(
        `Факт (VBT): velocityLossPct=${fmtNum(snapshot.velocityLossPct)}% (порог приложения 20% — эвристика; EVIDENCE_VBT20).`,
      );
    }
  } else {
    details.push('Пробел: inputSnapshot отсутствует — вне зала/ACWR/VBT и safety-контекст дня не восстановлены.');
    dataGaps.push('inputSnapshot отсутствует — контекст дня не восстановлен');
  }

  const medleyNotes = uniqStrings(
    exs.map((e) => safeStr(e.comment, '')).filter((c) => /medley|контест|contest/i.test(c)),
  );
  if (medleyNotes.length) details.push(`Факт (медли/контест): ${medleyNotes.slice(0, 2).join(' | ')}`);

  if (snapshot) {
    const gentleList = exs
      .map((e) => ({ id: String(e.id ?? ''), g: gentleFactor(String(e.id ?? ''), snapshot.injuries as any) }))
      .filter((x) => x.g < 1);
    if (gentleList.length) {
      details.push(
        `Предупреждение (травмы): щадящий режим для ${gentleList.map((x) => `${x.id} ×${x.g}`).join(', ')} (gentleFactor; pool:436-513) — эвристика приложения, не диагноз; подробности в L4.`,
      );
    }
    if (Array.isArray(snapshot.excludedExercises) && snapshot.excludedExercises.length) {
      const presentExcluded = exs.filter((e) =>
        snapshot.excludedExercises!.some((x) => String(x).toLowerCase() === String(e.id).toLowerCase()),
      );
      if (presentExcluded.length) {
        details.push(
          `Предупреждение: в дне есть упражнения из excludedExercises (${presentExcluded.map((e) => e.id).join(', ')}) — проверьте план.`,
        );
      }
    }
  }

  const tagKnown = !!muscles;
  const title = `День ${day} · ${tagRussian} (${tag || 'нет данных'}) · ${character}${isDeload ? ' (делод)' : ''}`;
  const summary =
    `День ${day} недели ${weekNo}: ${tagRussian} (${tag || 'нет данных'}), характер «${character}»; ` +
    `мышцы: ${muscles ? muscles.join(', ') : 'нет данных о теге'}; фокус: ${focusLine || safeStr(session.focus, '') || 'нет данных'}; упражнений: ${exs.length}` +
    `${isDeload ? '; делод — день разгрузочный (характер «лёг» принудительно)' : ''}.`;

  const selection = getSelection(ctx, weekNo, day);
  const evidence = snapshot?.acwr
    ? evidenceFromTag(EVIDENCE_ACWR, 'ACWR')
    : tagKnown
      ? cloneEvidence(EXPERT_EVIDENCE)
      : cloneEvidence(NO_DATA_EVIDENCE);
  const uncertainty = tagKnown
    ? {
        level: 'expert' as const,
        note: 'расписание/фокус дня — справочник приложения (day-types/split-patterns); не индивидуальная рекомендация',
      }
    : {
        level: 'no_data' as const,
        note: `тег сессии ${tag || '—'} отсутствует в SS_TAG_MUSCLES — фокус/мышцы не восстановлены`,
      };

  if (!tagKnown) dataGaps.push(`тег ${tag || '—'} отсутствует в SS_TAG_MUSCLES — мышцы/фокус неизвестны`);
  if (!selection)
    dataGaps.push(
      `decisionTrace.selections для недели ${weekNo}, дня ${day} отсутствует — почему выбран состав дня, не сохранено`,
    );
  if (!Array.isArray(session.exercises)) dataGaps.push('exercises сессии отсутствуют/не массив');
  if (ctx.trace?.truncated) dataGaps.push('decisionTrace помечен truncated');

  return {
    id,
    level: 'day',
    ref,
    title,
    summary,
    details,
    source: uniqStrings([
      'strength-sport-day-types.ts:6-35',
      'strength-sport-split-patterns.ts:26-140',
      ctx.cycle ? 'strength-sport-ss-cycle-to-plan.engine.ts:1057-1067' : 'strength-sport-builder.engine.ts:1329-1348',
      'strength-sport-labels.ts:7-27',
    ]),
    evidence,
    uncertainty,
    provenance: selection ? 'trace' : 'derived',
    dataGaps: uniqStrings(dataGaps),
  };
}

// ——— L3 · УПРАЖНЕНИЕ / СЛОТ ———

function setFactsText(ws: StrengthSportSet | undefined | null): string {
  if (!ws || !isObj(ws)) return 'сет: нет данных';
  const w = finiteNum(ws.weight);
  const reps = finiteNum(ws.reps);
  const rir = finiteNum(ws.rir);
  const pct = finiteNum((ws as any).pct);
  const parts = [
    `вес ${w !== null ? fmtKg(w) : 'нет данных'}`,
    `повторы ${reps !== null ? fmtNum(reps) : 'нет данных'}`,
    `RIR: ${rir !== null ? fmtNum(rir) : 'нет данных'}`,
    `pct: ${pct !== null ? `${fmtNum(pct)}%` : 'нет данных'}`,
  ];
  const dup = (ws as any).dupLabel;
  if (typeof dup === 'string' && dup) parts.push(`DUP ${dup}`);
  if ((ws as any).opener === true) parts.push('opener-сингл');
  return parts.join(', ');
}

function buildExerciseNode(
  ctx: ExplainContext,
  weekNo: number,
  day: number,
  wk: StrengthSportWeek,
  session: StrengthSportSession,
  ex: StrengthSportExercise,
  exerciseIndex: number,
  occurrence: number,
): StrengthSportExplanationNode {
  const { plan, snapshot } = ctx;
  const id = String(ex?.id ?? '');
  const nodeId = `ex:${weekNo}:${day}:${exerciseIndex}:${occurrence}`;
  const ref: StrengthSportExplanationRef = { week: weekNo, day, exerciseIndex, exerciseId: id, occurrence };
  const info = getExerciseInfo(ctx, id);
  const why = info.why;
  const instr = info.instr;
  const tag = String(session.sessionTag || '');
  const phase = String(wk.phase || 'accumulation');
  const exName = safeStr(ex.name, '') || safeStr(why?.name, '') || id || 'нет данных';
  const role = String(ex.role || 'accessory');
  const group = safeStr(ex.group, '') || why?.familyLabel || 'нет данных';
  const pattern = safeStr(ex.pattern, '') || 'нет данных';
  const character = String(ex.character || session.character || 'нет данных');
  const workSets = Array.isArray(ex.workSets) ? ex.workSets.filter(isObj) : [];
  const ws0 = workSets[0] || null;
  const details: string[] = [];
  const dataGaps: string[] = [];
  const sources: string[] = [
    'strength-sport-exercise-why.ts:22-260,337-389',
    'strength-sport-exercise-instructions.engine.ts:718-806',
    'strength-sport-pool.engine.ts:15-31,313-434,777+',
    'strength-sport-selection.ts',
    ctx.cycle
      ? 'strength-sport-ss-cycle-to-plan.engine.ts:705-848'
      : 'strength-sport-builder.engine.ts:802-819,1019-1029,1336',
  ];

  details.push(
    `Факт (слот): роль ${role} (primary/accessory), группа ${group}, паттерн ${pattern}, характер «${character}»${ex.isCompetitionLift ? ', соревновательное движение' : ''}; сетов ${plannedSetsOfExercise(ex)}, повторы «${safeStr(ex.reps, 'нет данных')}»; темп ${safeStr(ex.tempo, 'нет данных')}, отдых ${finiteNum(ex.restSeconds) !== null ? `${fmtNum(Number(ex.restSeconds))} с` : 'нет данных'}${safeStr(ex.comment, '') ? `; комментарий: ${ex.comment}` : ''}.`,
  );
  if (!ctx.cycle) {
    const primaryCount = tag === 'event_day' || tag === 'technique_day' ? 3 : 2;
    const expectedRole = exerciseIndex < primaryCount ? 'primary' : 'accessory';
    if (role === expectedRole) {
      details.push(
        `Факт (роль): индекс ${exerciseIndex} ${role === 'primary' ? `<` : '≥'} primaryCount=${primaryCount} для тега ${tag} (strength-sport-builder.engine.ts:809,1023).`,
      );
    } else {
      details.push(
        `Факт (роль): роль ${role} при индексе ${exerciseIndex} и primaryCount=${primaryCount} — порядок изменён методикой (${snapshot?.methodology || 'compound_first'} / orderByMethod, builder:136-142) или шаблоном.`,
      );
    }
  }

  if (why) {
    details.push(`Факт (exerciseWhy.what): ${why.what}`);
    details.push(`Факт (exerciseWhy.why): ${why.why}`);
    details.push(`Факт (exerciseWhy.mistakes): ${why.mistakes}`);
    details.push(`Факт (порядок/прогрессия, семейство ${why.familyLabel}): ${why.order}; ${why.progression}.`);
    if (why.source) sources.push(why.source);
  } else {
    details.push(
      `Пробел: exerciseWhy('${id}') = null — записи «что/зачем/ошибки» для этого id в справочнике нет (нет данных).`,
    );
    dataGaps.push(`exerciseWhy('${id}') отсутствует — what/why/mistakes нет данных`);
    sources.push('источник не указан');
  }

  if (instr && instr.source !== 'generic') {
    details.push(`Факт (техника, источник ${instr.source}): ${instr.steps.slice(0, 4).join(' → ') || 'нет данных'}.`);
    details.push(
      `Факт (cue/ошибки): ${instr.cues.slice(0, 3).join('; ') || 'нет данных'}${instr.mistakes?.length ? `; ошибки: ${instr.mistakes.slice(0, 3).join('; ')}` : ''}.`,
    );
    details.push(
      `Факт (инвентарь/альтернативы): ${instr.equipment.join(', ') || 'нет данных'}; альтернативы: ${instr.alternatives.slice(0, 8).join(', ') || 'нет данных'} (имена по паттерну/группе, без причин — instr:620-639).`,
    );
    details.push(`Факт (риски/безопасность): ${instr.safety?.join(' ') || 'нет данных'}.`);
    if (instr.biomech) {
      const b = instr.biomech;
      details.push(
        `Факт (биомеханика справочника): категория ${b.category ?? 'нет данных'}, риск-профиль ${b.riskProfile ?? 'нет данных'}, основные мышцы: ${(b.primaryMuscles || []).join(', ') || 'нет данных'}.`,
      );
    } else {
      details.push('Пробел: biomech — нет данных справочника для этого id (instr:644-663).');
      dataGaps.push('biomech: нет данных справочника');
    }
    if (instr.targetMuscle && (instr.targetMuscle.nameRu || instr.targetMuscle.group)) {
      details.push(
        `Факт (целевая мышца): ${instr.targetMuscle.nameRu || instr.targetMuscle.group}${instr.targetMuscle.mmc ? ` — ${instr.targetMuscle.mmc}` : ''} (справочник приложения; instr:666-676).`,
      );
    } else {
      details.push('Пробел: targetMuscle — нет данных справочника для этого id (instr:666-676).');
      dataGaps.push('targetMuscle: нет данных справочника');
    }
  } else {
    details.push(
      `Пробел: инструкция обобщённая (source: generic) — точечной техники/рисков/альтернатив для «${id}» в каталоге нет (нет данных; instr:779-806).`,
    );
    dataGaps.push('инструкция generic: точечная техника/риски/альтернативы — нет данных');
  }

  const selection = getSelection(ctx, weekNo, day);
  if (selection) {
    const chosen = Array.isArray(selection.chosen) ? selection.chosen : [];
    details.push(
      `Факт (decisionTrace.selections): тег ${selection.tag || tag}, пул ${selection.pool} → после фильтров ${selection.afterFilters} → выбрано: ${chosen.join(', ') || 'нет данных'}${selection.focus ? `; фокус: ${selection.focus}` : ''}${selection.weakPoints?.length ? `; слабые точки: ${selection.weakPoints.join(', ')}` : ''}.`,
    );
    if (id && chosen.length && !chosen.includes(id)) {
      dataGaps.push(
        `decisionTrace.selections не содержит выбранный id ${id} — состав мог измениться после трассировки`,
      );
    }
  } else {
    const poolIds = POOL_BY_TAG[tag] || POOL_BY_TAG.strength_day || [];
    details.push(
      `Пробел: decisionTrace.selections для недели ${weekNo}, дня ${day} отсутствует — упражнение выбрано движком из пула POOL_BY_TAG['${tag}'] (${poolIds.length} id) после фильтров tier/оборудование/травмы/мобильность и selectDiverse (builder:802-819; pool:313-434); точный ранг и «почему не альтернатива» не сохранены.`,
    );
    dataGaps.push(
      `decisionTrace.selections для недели ${weekNo}, дня ${day} отсутствует — почему выбрано упражнение, не восстановлено`,
    );
  }

  const weightLevelFacts = workSets.length
    ? `веса [${uniqStrings(workSets.map((s) => (finiteNum(s.weight) !== null ? fmtKg(Number(s.weight)) : 'нет данных'))).join(', ')}], pct [${uniqStrings(workSets.map((s) => (finiteNum((s as any).pct) !== null ? `${fmtNum(Number((s as any).pct))}%` : 'нет данных'))).join(', ')}], повторы [${uniqStrings(workSets.map((s) => (finiteNum(s.reps) !== null ? fmtNum(Number(s.reps)) : 'нет данных'))).join(', ')}], RIR [${uniqStrings(workSets.map((s) => (finiteNum(s.rir) !== null ? fmtNum(Number(s.rir)) : 'нет данных'))).join(', ')}]`
    : 'сеты отсутствуют — нет данных';
  details.push(
    `Факт (вес/интенсивность по сетам): ${weightLevelFacts}; вариант-коэффициент variantPmFactor('${id}') = ${variantPmFactor(id)}; basePmFor = ${fmtKg(basePmFor(id, workMaxFrom(ctx)))}${basePmFallbackKey(id, workMaxFrom(ctx)) ? ' (placeholder-фолбэк)' : ''} (подробная цепочка — L4/explainSet).`,
  );
  if (!ws0) dataGaps.push('workSets отсутствуют — вес/RIR сетов недоступны');

  if (snapshot) {
    const excluded = Array.isArray(snapshot.excludedExercises) ? snapshot.excludedExercises : [];
    if (excluded.some((x) => String(x).toLowerCase() === id.toLowerCase())) {
      details.push(
        `Предупреждение: «${id}» есть в excludedExercises входа — фильтр пула должен был его исключить; проверьте план.`,
      );
    }
    const gentle = gentleFactor(id, snapshot.injuries as any);
    if (gentle < 1) {
      details.push(
        `Предупреждение (травмы): gentleFactor('${id}') = ${gentle} — вес снижен, RIR повышен (pool:436-513,1130-1131); это эвристика приложения, не диагноз и не лечение.`,
      );
    }
  } else {
    details.push('Пробел: inputSnapshot отсутствует — gently/excluded/ПМ-контекст не проверены.');
    dataGaps.push('inputSnapshot отсутствует — safety-контекст/ПМ упражнения не проверены');
  }

  const instrKnown = !!instr && instr.source !== 'generic';
  const sourcesFinal = uniqStrings(sources);
  const evidence: StrengthSportExplanationEvidence =
    why && instrKnown
      ? instr!.evidence
        ? evidenceFromTag(instr!.evidence, instr!.source === 'ss-meta' ? 'ss-meta' : 'methodology')
        : cloneEvidence(EXPERT_EVIDENCE)
      : why
        ? cloneEvidence(EXPERT_EVIDENCE)
        : instrKnown
          ? cloneEvidence(EXPERT_EVIDENCE)
          : cloneEvidence(NO_DATA_EVIDENCE);
  const uncertainty =
    why || instrKnown
      ? {
          level: 'expert' as const,
          note: 'методика приложения (справочник упражнений); не персональная рекомендация; РКИ в соревновательной ТА нет',
        }
      : {
          level: 'no_data' as const,
          note: 'нет данных справочника: записи exerciseWhy/инструкции отсутствуют — общий ориентир, не персональная рекомендация',
        };

  const summary = why
    ? `${why.what}; зачем: ${why.why}${instrKnown ? '' : ' (техника: нет данных каталога)'}.`
    : `${exName}: нет данных «что/зачем» в справочнике (exerciseWhy=null)${instrKnown ? '' : '; инструкция обобщённая'}.`;

  if (ctx.trace?.truncated) dataGaps.push('decisionTrace помечен truncated');

  return {
    id: nodeId,
    level: 'exercise',
    ref,
    title: `${exName} · ${role} · ${tag || 'нет данных'}${occurrence > 0 ? ` · #${occurrence + 1}` : ''}`,
    summary,
    details,
    source: sourcesFinal,
    evidence: cloneEvidence(evidence),
    uncertainty,
    provenance: selection ? 'trace' : 'derived',
    dataGaps: uniqStrings(dataGaps),
  };
}

// ——— L4 · СЕТ / ВЕС ———

interface WeightChainResult {
  actual: number | null;
  expected: number | null;
  known: boolean;
  steps: string[];
  gaps: string[];
  chainShort: string | null;
  bodyweight: boolean;
  activeDup: boolean;
  isTaperWeek: boolean;
}

function cycleHasSpecialty(equipment: unknown): boolean {
  const eq = Array.isArray(equipment)
    ? equipment
        .map((s) =>
          String(s ?? '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean)
    : [];
  return eq.length === 0 || eq.includes('other') || eq.includes('specialty');
}

function computeWeightChain(
  ctx: ExplainContext,
  wk: StrengthSportWeek,
  session: StrengthSportSession,
  ex: StrengthSportExercise,
  ws: StrengthSportSet,
): WeightChainResult {
  const { plan, snapshot } = ctx;
  const id = String(ex.id ?? '');
  const actual = finiteNum((ws as any).weight);
  const steps: string[] = [];
  const gaps: string[] = [];
  const bodyweight = isBodyweightExerciseSS(id);
  const weekNo = finiteNum(wk.week) ?? 0;
  const phase = String(wk.phase || 'accumulation');
  const tag = String(session.sessionTag || '');
  const activeDup =
    plan.level !== 'beginner' &&
    !!((snapshot?.dupMode && snapshot.dupMode !== 'off') || snapshot?.blockModel === 'wave' || (ws as any).dupLabel);
  const isTaperWeek = wk.taper === true;
  if (
    plan.level === 'beginner' &&
    ((snapshot?.dupMode && snapshot.dupMode !== 'off') || snapshot?.blockModel === 'wave')
  ) {
    steps.push('Факт: DUP не применён — уровень beginner (strength-sport-dup.ts:38-40).');
  }

  if (bodyweight) {
    steps.push('Факт: вес 0 кг — собственный вес (isBodyweightExerciseSS, strength-sport-load-model; pool:1089).');
    return {
      actual: actual ?? 0,
      expected: 0,
      known: true,
      steps,
      gaps,
      chainShort: 'собственный вес (0 кг)',
      bodyweight: true,
      activeDup,
      isTaperWeek,
    };
  }
  if (actual === null) {
    gaps.push('weight сета отсутствует/не число — цепочка веса не рассчитана');
    return {
      actual: null,
      expected: null,
      known: false,
      steps,
      gaps,
      chainShort: null,
      bodyweight: false,
      activeDup,
      isTaperWeek,
    };
  }
  if (actual === 0) {
    steps.push(
      'Факт: вес 0 кг — внешний вес не назначен (собственный вес/кондиция/нулевой вес плана); расчёт по % ПМ не применялся.',
    );
    return {
      actual: 0,
      expected: null,
      known: false,
      steps,
      gaps,
      chainShort: '0 кг (внешний вес не задан)',
      bodyweight: false,
      activeDup,
      isTaperWeek,
    };
  }
  if (!snapshot) {
    gaps.push('inputSnapshot отсутствует — базовая цепочка веса (ПМ/вариант/прогрессия/pct) не пересчитана');
    steps.push(`Факт: вес сета ${fmtKg(actual)}; расчётная трассировка (decisionTrace) недоступна.`);
    return {
      actual,
      expected: null,
      known: false,
      steps,
      gaps,
      chainShort: null,
      bodyweight: false,
      activeDup,
      isTaperWeek,
    };
  }

  const wm = workMaxFrom(ctx);
  const base = basePmFor(id, wm);
  const fallbackKey = basePmFallbackKey(id, wm);
  const variant = variantPmFactor(id);
  const pmBase = base * variant;

  if (!ctx.cycle) {
    steps.push(
      `Формула (шаг 1, ПМ): basePmFor('${id}', workMax) = ${fmtKg(base)}${fallbackKey ? ` — placeholder-фолбэк по ключу «${fallbackKey}» (60/80/100/120; pool:691-702)` : ' (реальный ПМ или производный от реального; pool:691-702)'}; variantPmFactor('${id}') = ${variant} (pool:743-775); база = ${fmtKg(base)} × ${variant} = ${fmtNum(pmBase)} кг.`,
    );
    if (plan.mode === 'strongman' && tag === 'event_day' && phase !== 'deload') {
      gaps.push(
        'strongman event_day: conjugate-ротация меняет pct по неделе (builder:187-206) — базовая цепочка не пересчитывается; показаны фактические значения сета',
      );
      steps.push(
        `Факт: вес сета ${fmtKg(actual)}; pct=${finiteNum((ws as any).pct) !== null ? `${fmtNum(Number((ws as any).pct))}%` : 'нет данных'}; RIR: ${finiteNum((ws as any).rir) !== null ? fmtNum(Number((ws as any).rir)) : 'нет данных'}; расчётная трассировка (decisionTrace) недоступна.`,
      );
      return {
        actual,
        expected: null,
        known: false,
        steps,
        gaps,
        chainShort: null,
        bodyweight: false,
        activeDup,
        isTaperWeek,
      };
    }

    let pmWeek = 0;
    try {
      pmWeek = pmForWeek(pmBase, weekNo, snapshot, id);
    } catch {
      pmWeek = pmBase;
      gaps.push('pmForWeek не выполнилась — использована база без недельной прогрессии');
    }
    const pct = pctForSS(phase, String(plan.goal || 'strength'), tag);
    steps.push(
      `Формула (шаг 2, прогрессия/процент): pmForWeek(${fmtNum(pmBase)}, ${weekNo}, input, '${id}') = ${fmtKg(pmWeek)} (progression:83-95; k = 0.007 × LIFT_K_FACTOR для intermediate, enhanced = advanced; progression:8-16,65-77); pctForSS('${phase}', '${plan.goal}', '${tag}') = ${pct.toFixed(2)} (loading:9-14,56-61).`,
    );
    let w = round25(pmWeek * pct);
    steps.push(
      `Формула (шаг 3, база): round(${fmtKg(pmWeek)} × ${pct.toFixed(2)} / 2.5) × 2.5 = ${fmtKg(w)} (pool:1111).`,
    );

    if (!hasSpecialtyEquipment(snapshot.equipment) && isStrong(id)) {
      const coeff = (STRONG_FALLBACK_COEFF as any)[id] ?? 0.85;
      const prev = w;
      w = round25(w * coeff);
      steps.push(
        `Формула (без спецснарядов): STRONG_FALLBACK_COEFF['${id}'] = ${coeff} → round(${fmtKg(prev)} × ${coeff} / 2.5) × 2.5 = ${fmtKg(w)} (pool:1112-1116).`,
      );
    }
    if (snapshot.sex === 'female') {
      if (id.includes('press') || id.includes('ohp') || id.includes('log') || id === 'bench_bar') {
        const prev = w;
        w = round25(w * 0.88);
        steps.push(`Формула (female, жим/верх): ${fmtKg(prev)} × 0.88 → ${fmtKg(w)} (pool:1117-1119).`);
      } else if (
        isCarry(id) ||
        id.includes('farmers') ||
        id.includes('yoke') ||
        id.includes('carry') ||
        id.includes('husafell') ||
        id.includes('frame')
      ) {
        const prev = w;
        w = round25(w * 0.9);
        steps.push(`Формула (female, переноски): ${fmtKg(prev)} × 0.9 → ${fmtKg(w)} (pool:1120-1128).`);
      }
    }
    const gentle = gentleFactor(id, snapshot.injuries as any);
    if (gentle < 1) {
      const prev = w;
      w = round25(w * gentle);
      steps.push(
        `Формула (травмы): gentleFactor('${id}', injuries) = ${gentle} → round(${fmtKg(prev)} × ${gentle} / 2.5) × 2.5 = ${fmtKg(w)} (pool:436-513,1130-1131; эвристика приложения, не мед. рекомендация).`,
      );
    }

    let unknownReason: string | null = null;
    const contest = snapshot.contest as any;
    if (
      contest &&
      Array.isArray(contest.events) &&
      contest.events.some((e: any) => e && e.id === id && Number(e.weight) > 0 && !isVehicleWeightEvent(id))
    ) {
      unknownReason = 'контест-рампа к заявленному весу (builder:1101-1120)';
    }
    if (snapshot.competitionDate && snapshot.startDate) {
      unknownReason = unknownReason || 'дат-тейпер/cessation по дням до старта (builder:1040-1095; taper:264-292)';
    }
    if (activeDup)
      unknownReason = unknownReason || 'DUP/волна меняет вес после базовой цепочки (strength-sport-dup.ts:36-175)';
    if (snapshot.intensityTech && snapshot.intensityTech !== 'none') {
      // cluster меняет темп/повторы/RIR, вес не меняет — отмечаем фактом ниже при наличии
    }

    if (unknownReason) {
      gaps.push(
        `расчётная трассировка (decisionTrace) недоступна: ${unknownReason} — фактический вес ${fmtKg(actual)}, базовый расчёт до модификатора ${fmtKg(w)}`,
      );
      steps.push(
        `Факт: базовый расчёт по snapshot до модификатора = ${fmtKg(w)}; фактический вес сета = ${fmtKg(actual)}.`,
      );
      return {
        actual,
        expected: null,
        known: false,
        steps,
        gaps,
        chainShort: null,
        bodyweight: false,
        activeDup,
        isTaperWeek,
      };
    }

    const totalWeeks = finiteNum(plan.weeks) ?? planWeeksData(plan).length;
    const taperWeeksOuter = clampTaperWeeks(snapshot.taperWeeks ?? (plan.goal === 'peaking' ? 1 : 0));
    const weekFromEnd = totalWeeks - weekNo + 1;
    const isOuterTaper =
      taperWeeksOuter > 0 &&
      weekNo > totalWeeks - taperWeeksOuter &&
      (plan.goal === 'peaking' || phase === 'peaking' || phase === 'deload');
    if (isOuterTaper) {
      const tp = resolveTaperPlan(String(plan.mode || 'weightlifting'), weekFromEnd, snapshot.blockModel);
      const prev = w;
      w = round25(w * tp.intensityPctMult);
      steps.push(
        `Формула (тейпер): resolveTaperPlan('${plan.mode}', W-${weekFromEnd}${snapshot.blockModel ? `, '${snapshot.blockModel}'` : ''}) → вес ×${tp.intensityPctMult}, объём ×${tp.volumeMult}, assistance=${tp.assistance} → round(${fmtKg(prev)} × ${tp.intensityPctMult} / 2.5) × 2.5 = ${fmtKg(w)} (taper:94-127,203-214; builder:1085-1095).`,
      );
    } else if (wk.deload === true || phase === 'deload') {
      const prev = w;
      w = round25(w * 0.6);
      steps.push(
        `Формула (делод): вес ×0.6 → round(${fmtKg(prev)} × 0.6 / 2.5) × 2.5 = ${fmtKg(w)} (strength-sport-builder.engine.ts:1096-1099); pctForSS('deload', …) уже даёт ${pct.toFixed(2)}, поэтому множители применяются последовательно (≈${(pct * 0.6).toFixed(2)} от ПМ).`,
      );
    }

    if (id === 'tire_flip' && snapshot.tireFixedMass && Number((wm as any).tire) > 0) {
      const tireKg = Number((wm as any).tire);
      steps.push(`Формула (покрышка фиксированной массы): вес = ${fmtKg(tireKg)} (builder:1260-1267).`);
      w = tireKg;
    }

    const capRaw = Number((snapshot as any).rpeCap);
    const setRir = finiteNum((ws as any).rir);
    if (Number.isFinite(capRaw) && capRaw > 0 && ex.role === 'primary' && setRir !== null && setRir <= 1) {
      const rpeVal = finiteNum((ws as any).rpe) ?? 10 - setRir;
      const cut = applyRpeCap(w, rpeVal, capRaw);
      if (cut.cut) {
        const prev = w;
        w = cut.weight;
        steps.push(
          `Формула (RPE-cap ${capRaw}): топ-сингл RPE ${fmtNum(rpeVal)} ≥ cap → вес ×0.975 = round(${fmtKg(prev)} × 0.975 / 2.5) × 2.5 = ${fmtKg(w)} (applyRpeCap, planner-pro; builder:1133-1145).`,
        );
      }
    }

    const match = Math.abs(w - actual) < 1e-9;
    if (!match) {
      steps.push(
        `Факт: базовый расчёт по snapshot = ${fmtKg(w)}; фактический вес сета = ${fmtKg(actual)} — расхождение может быть ручной правкой или модификатором (тейпер/DUP/контест/калибровка/legacy-сборка).`,
      );
      gaps.push(
        `базовый расчёт ${fmtKg(w)} ≠ фактический вес ${fmtKg(actual)} — расхождение (ручная правка или несохранённый модификатор)`,
      );
      return {
        actual,
        expected: w,
        known: true,
        steps,
        gaps,
        chainShort: null,
        bodyweight: false,
        activeDup,
        isTaperWeek,
      };
    }

    const mods = [
      fallbackKey ? 'placeholder' : '',
      !hasSpecialtyEquipment(snapshot.equipment) && isStrong(id) ? 'strong fallback' : '',
      snapshot.sex === 'female' &&
      (id.includes('press') || id.includes('ohp') || id.includes('log') || id === 'bench_bar' || isCarry(id))
        ? 'female ×'
        : '',
      gentleFactor(id, snapshot.injuries as any) < 1 ? `gentle ×${gentleFactor(id, snapshot.injuries as any)}` : '',
      isOuterTaper
        ? `тейпер ×${resolveTaperPlan(String(plan.mode || 'weightlifting'), weekFromEnd, snapshot.blockModel).intensityPctMult}`
        : '',
      !isOuterTaper && (wk.deload === true || phase === 'deload') ? 'делод ×0.6' : '',
    ].filter(Boolean);
    const chainShort = `round(ПМ ${fmtKg(pmWeek)} × pct ${pct.toFixed(2)}${mods.length ? `; ${mods.join(', ')}` : ''} / 2.5) × 2.5 = ${fmtKg(w)}`;
    return { actual, expected: w, known: true, steps, gaps, chainShort, bodyweight: false, activeDup, isTaperWeek };
  }

  // ——— Цикл (faithful/adapt): база/проценты из шаблона ———
  const cycleMode = snapshot.cycleMode || 'faithful';
  const pctSet = finiteNum((ws as any).pct);
  steps.push(
    `Факт (цикл): интернет-цикл ${ctx.cycleId || plan.patternId}; режим ${cycleMode}; basePmFor('${id}', workMax) = ${fmtKg(base)}${fallbackKey ? ` (placeholder «${fallbackKey}»)` : ''}; variantPmFactor = ${variant}; pct сета = ${pctSet !== null ? `${fmtNum(pctSet)}%` : 'нет данных'} (в цикле % задаются шаблоном, а не pctForSS; strength-sport-ss-cycle-to-plan.engine.ts:746-772,1001-1007).`,
  );
  if (cycleMode === 'faithful' && pctSet !== null && pctSet > 0 && base > 0) {
    let w = round25((base * pctSet) / 100);
    const mods: string[] = [];
    if (!cycleHasSpecialty(snapshot.equipment) && isStrong(id)) {
      const coeff = (STRONG_FALLBACK_COEFF as any)[id] ?? 0.85;
      w = round25(w * coeff);
      mods.push(`STRONG_FALLBACK_COEFF=${coeff}`);
    }
    if (snapshot.sex === 'female') {
      if (id.includes('press') || id.includes('ohp') || id.includes('log') || id === 'bench_bar') {
        w = round25(w * 0.88);
        mods.push('female ×0.88');
      } else if (isCarry(id)) {
        w = round25(w * 0.9);
        mods.push('female ×0.9');
      }
    }
    const gentle = gentleFactor(id, snapshot.injuries as any);
    if (gentle < 1) {
      w = round25(w * gentle);
      mods.push(`gentle ×${gentle}`);
    }
    const dateTaperRisk = !!(snapshot.competitionDate && snapshot.startDate);
    const outerTaperRisk = isTaperWeek;
    const contestRisk = !!(
      snapshot.contest &&
      Array.isArray((snapshot.contest as any).events) &&
      (snapshot.contest as any).events.some((e: any) => e && e.id === id && Number(e.weight) > 0)
    );
    if (dateTaperRisk || outerTaperRisk || contestRisk) {
      steps.push(
        `Факт: базовая проверка цикла даёт ${fmtKg(w)}${mods.length ? ` (${mods.join(', ')})` : ''}; фактический вес ${fmtKg(actual)}.`,
      );
      gaps.push(
        `цикл: возможен ${dateTaperRisk ? 'дат-тейпер/cessation' : outerTaperRisk ? 'тейпер шаблона' : 'контест-рампа'} — точные множители не восстановлены без decisionTrace`,
      );
      return {
        actual,
        expected: null,
        known: false,
        steps,
        gaps,
        chainShort: null,
        bodyweight: false,
        activeDup,
        isTaperWeek,
      };
    }
    if (Math.abs(w - actual) < 1e-9) {
      steps.push(
        `Формула (цикл, проверка): round(basePmFor ${fmtKg(base)} × pct ${fmtNum(pctSet)}% / 2.5) × 2.5${mods.length ? ` [${mods.join(', ')}]` : ''} = ${fmtKg(w)} — совпадает с фактическим весом сета.`,
      );
      return {
        actual,
        expected: w,
        known: true,
        steps,
        gaps,
        chainShort: `цикл ${ctx.cycleId || plan.patternId} (${cycleMode}): round(${fmtKg(base)} × ${fmtNum(pctSet)}% / 2.5) × 2.5${mods.length ? `; ${mods.join(', ')}` : ''} = ${fmtKg(w)}`,
        bodyweight: false,
        activeDup,
        isTaperWeek,
      };
    }
    steps.push(`Факт: проверка по basePmFor × pct сета даёт ${fmtKg(w)}, фактический вес ${fmtKg(actual)}.`);
    gaps.push(
      `цикл: вес сета ${fmtKg(actual)} не совпал с базовой проверкой ${fmtKg(w)} — в шаблоне может быть задан base/baseMult/tmFactor или модификатор; расчётная трассировка (decisionTrace) недоступна`,
    );
    return {
      actual,
      expected: null,
      known: false,
      steps,
      gaps,
      chainShort: null,
      bodyweight: false,
      activeDup,
      isTaperWeek,
    };
  }

  gaps.push(
    `цикл (${cycleMode}): база/процент/множители шаблона (base/baseMult/tmFactor) не хранятся в снимке — расчётная трассировка (decisionTrace) недоступна; показаны фактические значения сета`,
  );
  steps.push(`Факт: вес сета ${fmtKg(actual)}; pct ${pctSet !== null ? `${fmtNum(pctSet)}%` : 'нет данных'}.`);
  return {
    actual,
    expected: null,
    known: false,
    steps,
    gaps,
    chainShort: null,
    bodyweight: false,
    activeDup,
    isTaperWeek,
  };
}

function buildSetNode(
  ctx: ExplainContext,
  weekNo: number,
  day: number,
  wk: StrengthSportWeek,
  session: StrengthSportSession,
  ex: StrengthSportExercise,
  exerciseIndex: number,
  occurrence: number,
  setIndex: number,
): StrengthSportExplanationNode {
  const { plan, snapshot } = ctx;
  const id = String(ex?.id ?? '');
  const nodeId = `set:${weekNo}:${day}:${exerciseIndex}:${occurrence}:${setIndex}`;
  const ref: StrengthSportExplanationRef = { week: weekNo, day, exerciseIndex, exerciseId: id, occurrence, setIndex };
  const workSets = Array.isArray(ex?.workSets) ? ex.workSets.filter(isObj) : [];
  const ws = workSets[setIndex] || null;
  if (!ws) {
    return missingNode(
      'set',
      nodeId,
      ref,
      `Сет ${setIndex + 1} · ${id || 'упражнение'} — нет данных`,
      `В упражнении «${id || 'нет данных'}» нет сета с индексом ${setIndex} (сетов: ${workSets.length}).`,
      `workSets[${setIndex}] отсутствует`,
    );
  }
  const phase = String(wk.phase || 'accumulation');
  const actual = finiteNum((ws as any).weight);
  const repsRaw = finiteNum((ws as any).reps);
  const rirRaw = finiteNum((ws as any).rir);
  const pctRaw = finiteNum((ws as any).pct);
  const rpeRaw = finiteNum((ws as any).rpe);
  const repsText = repsRaw !== null ? fmtNum(repsRaw) : 'нет данных';
  const rirText = rirRaw !== null ? fmtNum(rirRaw) : 'нет данных';
  const pctText = pctRaw !== null ? `${fmtNum(pctRaw)}%` : 'нет данных';
  const rpeText = rpeRaw !== null ? fmtNum(rpeRaw) : rirRaw !== null ? 'не записан' : 'нет данных';
  const weightText = actual !== null ? fmtKg(actual) : 'нет данных';
  const dupLabel = safeStr((ws as any).dupLabel, '');
  const opener = (ws as any).opener === true;
  const details: string[] = [];
  const dataGaps: string[] = [];

  const chain = computeWeightChain(ctx, wk, session, ex, ws);
  const traceModifiers = getModifiersFor(ctx, weekNo, day, id, occurrence);
  const manualMods = traceModifiers.filter((m) => m.kind === 'manual');
  const nonManualMods = traceModifiers.filter((m) => m.kind !== 'manual');
  const weightMismatch =
    chain.known && chain.expected !== null && actual !== null && Math.abs(chain.expected - actual) > 1e-9;

  let handEdited = false;
  const traceValid = !!ctx.trace;
  if (traceValid) {
    if (manualMods.length > 0) {
      handEdited = true;
    } else if (weightMismatch && nonManualMods.length === 0) {
      handEdited = true;
    }
  }

  let expectedForSummary: number | null = chain.expected;
  if (handEdited && expectedForSummary === null) {
    const mv = manualMods.find((m) => typeof m.value === 'number' && Number.isFinite(m.value));
    if (mv && typeof mv.value === 'number') expectedForSummary = mv.value;
  }

  details.push(
    `Факт (сет ${setIndex + 1} из ${workSets.length}): вес ${weightText}; повторы ${repsText}; RIR: ${rirText}; pct ${pctText}; RPE ${rpeText}; темп ${safeStr(ws.tempo, '') || safeStr(ex.tempo, 'нет данных')}; отдых ${finiteNum(ws.restSeconds) !== null ? `${fmtNum(Number(ws.restSeconds))} с` : finiteNum(ex.restSeconds) !== null ? `${fmtNum(Number(ex.restSeconds))} с` : 'нет данных'}${finiteNum((ws as any).distanceM) !== null ? `; дистанция ${fmtNum(Number((ws as any).distanceM))} м` : ''}${finiteNum((ws as any).timeCapS) !== null ? `; лимит ${fmtNum(Number((ws as any).timeCapS))} с` : ''}${dupLabel ? `; метка DUP «${dupLabel}»` : ''}${opener ? '; opener-сингл 90%' : ''}.`,
  );
  if (rirRaw === null) {
    details.push('Пробел: RIR отсутствует/не число — RIR/RPE не вычисляются и не выдумываются (нет данных).');
    dataGaps.push('rir сета отсутствует — RIR: нет данных');
  }
  if (pctRaw === null) {
    details.push('Пробел: pct сета отсутствует — цель % ПМ не записана (нет данных).');
    dataGaps.push('pct сета отсутствует — нет данных');
  }

  for (const s of chain.steps) details.push(s);
  for (const g of chain.gaps) dataGaps.push(g);

  if (traceModifiers.length) {
    for (const m of traceModifiers) {
      details.push(
        `Факт (decisionTrace.modifiers): kind=${m.kind}${m.value !== undefined ? `, value=${String(m.value)}` : ''} (week ${m.week}, day ${m.day}, ${m.exerciseId}${m.occurrence !== undefined ? `, occurrence ${m.occurrence}` : ''}).`,
      );
    }
  }

  if (handEdited) {
    const expectedText = expectedForSummary !== null ? `${fmtNum(expectedForSummary)} кг` : 'недоступно';
    details.push(
      `Предупреждение: ручная правка — фактический вес ${weightText} отличается от расчётного (${expectedText}); provenance=manual${manualMods.length ? '; в decisionTrace.modifiers есть kind=manual' : '; расхождение с расчётной цепочкой при наличии decisionTrace'}.`,
    );
    if (expectedForSummary === null) {
      dataGaps.push('ручная правка: расчётное значение в decisionTrace не указано');
    }
  } else if (traceValid && weightMismatch && chain.expected !== null) {
    details.push(
      `Факт: фактический вес ${weightText} отличается от базового расчёта ${fmtKg(chain.expected)} — в decisionTrace есть модификаторы (${nonManualMods.map((m) => m.kind).join(', ') || 'нет'}); ручная правка не утверждается.`,
    );
  }

  if (Array.isArray(ex.warmupSets) && ex.warmupSets.length) {
    const wu = ex.warmupSets[0];
    details.push(
      `Факт (разминка): warmupSets=${ex.warmupSets.length} подходов (warmupRampFor; strength-sport-warmup.ts), первый ${fmtKg(Number(finiteNum(wu?.weight) ?? 0))}.`,
    );
  }

  if (snapshot?.intensityTech === 'cluster') {
    details.push(
      'Факт (интенсив-техника): cluster — метка темпа/пауза 20с, вес не меняет (strength-sport-intensity.ts:9-31).',
    );
  }
  details.push(
    'Факт (что изменить): если тяжело/легко — изменить вес/ПМ или пересобрать план/калибровать ПМ; это эвристика приложения, не автоправка (запись намерения — на шаге плана/ПМ).',
  );

  if (!traceValid) {
    details.push(
      'Пробел (decisionTrace): расчётная трассировка (decisionTrace) недоступна — базовая цепочка веса восстановлена по inputSnapshot и чистым правилам движка; ручная правка без trace не утверждается.',
    );
  }
  if (ctx.trace?.truncated) dataGaps.push('decisionTrace помечен truncated');
  if (!ctx.hasSnapshot) dataGaps.push('inputSnapshot отсутствует — базовая цепочка веса не пересчитана');
  if (!traceValid) {
    dataGaps.push(
      'decisionTrace отсутствует — расчётная трассировка (decisionTrace) недоступна (базовая цепочка веса восстановлена по inputSnapshot/правилам движка)',
    );
  } else if (!chain.known) {
    dataGaps.push('decisionTrace есть, но базовая цепочка веса не восстановлена — см. факты сета и модификаторы trace');
  }

  let summary: string;
  if (handEdited) {
    const expectedText = expectedForSummary !== null ? `${fmtNum(expectedForSummary)} кг` : 'недоступно';
    summary = `Ручная правка: изменено вручную (расчётное ${expectedText}); фактический вес ${weightText}; повторы ${repsText}; RIR: ${rirText}.`;
  } else if (chain.bodyweight) {
    summary = `0 кг — собственный вес (без внешнего отягощения); повторы ${repsText}; RIR: ${rirText}; pct ${pctText}.`;
  } else if (chain.known && chain.chainShort && chain.expected !== null && actual !== null && !weightMismatch) {
    summary = `${weightText} = ${chain.chainShort}; повторы ${repsText}; RIR: ${rirText}; pct ${pctText}${dupLabel ? `; DUP ${dupLabel}` : ''}.`;
  } else if (actual !== null && actual === 0) {
    summary = `0 кг — внешний вес не задан (собственный вес/кондиция); повторы ${repsText}; RIR: ${rirText}.`;
  } else if (traceValid) {
    summary = `${weightText}; повторы ${repsText}; RIR: ${rirText}; pct ${pctText}; ${
      weightMismatch && chain.expected !== null
        ? `базовый расчёт ${fmtKg(chain.expected)} отличается — см. decisionTrace.modifiers`
        : 'цепочка веса — см. decisionTrace и факты сета'
    }.`;
  } else {
    summary = `${weightText}; повторы ${repsText}; RIR: ${rirText}; pct ${pctText}; расчётная трассировка (decisionTrace) недоступна — базовый расчёт не восстановлен${weightMismatch ? ' (вес ≠ базовому расчёту)' : ''}.`;
  }

  const evidence = chain.isTaperWeek
    ? evidenceFromTag(EVIDENCE_TAPER, 'TAPER')
    : chain.activeDup
      ? cloneEvidence(HEURISTIC_EVIDENCE)
      : actual === null
        ? cloneEvidence(NO_DATA_EVIDENCE)
        : cloneEvidence(EXPERT_EVIDENCE);
  const uncertainty = handEdited
    ? {
        level: 'derived' as const,
        note: 'значение изменено вручную; базовая цепочка — расчётная (не персональный прогноз)',
      }
    : actual === null
      ? { level: 'no_data' as const, note: 'вес сета отсутствует — нет данных' }
      : chain.activeDup
        ? { ...HEURISTIC_UNCERTAINTY }
        : { ...EXPERT_UNCERTAINTY };

  const sources = uniqStrings([
    'strength-sport-pool.engine.ts:436-513,691-702,743-775,1082-1133',
    'strength-sport-progression.ts:8-16,65-99',
    'strength-sport-loading.ts:9-14,56-61',
    'strength-sport-builder.engine.ts:1020-1145',
    'strength-sport-taper.engine.ts:94-127,203-214',
    'strength-sport-dup.ts:17-175',
    'strength-sport-aggregates.ts:129-155',
    ctx.cycle
      ? 'strength-sport-ss-cycle-to-plan.engine.ts:746-772,1001-1007'
      : 'strength-sport-planner-pro.engine.ts (applyRpeCap)',
    'strength-sport-warmup.ts',
  ]);

  return {
    id: nodeId,
    level: 'set',
    ref,
    title: `${actual !== null ? fmtKg(actual) : 'нет данных'} · ${id || 'упражнение'}${dupLabel ? ` · ${dupLabel}` : ''} · неделя ${weekNo} (${phaseRu(phase)})`,
    summary,
    details,
    source: sources,
    evidence: cloneEvidence(evidence),
    uncertainty,
    ...(handEdited ? { handEdited: true } : {}),
    provenance: handEdited ? 'manual' : traceValid ? 'trace' : 'derived',
    dataGaps: uniqStrings(dataGaps),
  };
}

// ——— Сборка узлов с контекстом ———

function buildPlanLevelNodes(ctx: ExplainContext, opts: ExplainContextOpts): StrengthSportExplanationNode[] {
  const nodes: StrengthSportExplanationNode[] = [];
  nodes.push(buildPlanNode(ctx));
  const sortedWeeks = [...ctx.weeksByNo.values()].sort((a, b) => (finiteNum(a.week) ?? 0) - (finiteNum(b.week) ?? 0));
  const weekNodes: StrengthSportExplanationNode[] = [];
  const dayNodes: StrengthSportExplanationNode[] = [];
  const exerciseNodes: StrengthSportExplanationNode[] = [];
  const setNodes: StrengthSportExplanationNode[] = [];

  for (const wk of sortedWeeks) {
    const weekNo = finiteNum(wk.week) ?? 0;
    weekNodes.push(buildWeekNode(ctx, weekNo));
    const sessions = Array.isArray(wk.sessions) ? wk.sessions.filter(isObj) : [];
    for (let si = 0; si < sessions.length; si++) {
      const sess = sessions[si];
      const dayNo = sessionDayNumber(sess, si);
      dayNodes.push(buildDayNode(ctx, weekNo, dayNo, wk, sess, si));
      const exs = Array.isArray(sess.exercises) ? sess.exercises.filter(isObj) : [];
      const occCount = new Map<string, number>();
      for (let ei = 0; ei < exs.length; ei++) {
        const ex = exs[ei];
        const exId = String(ex?.id ?? '');
        const occ = occCount.get(exId) ?? 0;
        occCount.set(exId, occ + 1);
        exerciseNodes.push(buildExerciseNode(ctx, weekNo, dayNo, wk, sess, ex, ei, occ));
        if (opts.includeSets) {
          const workSets = Array.isArray(ex?.workSets) ? ex.workSets.filter(isObj) : [];
          for (let siSet = 0; siSet < workSets.length; siSet++) {
            setNodes.push(buildSetNode(ctx, weekNo, dayNo, wk, sess, ex, ei, occ, siSet));
          }
        }
      }
    }
  }
  return [...nodes, ...weekNodes, ...dayNodes, ...exerciseNodes, ...setNodes];
}

interface ExplainContextOpts {
  includeSets: boolean;
}

function applyMaxNodes(
  nodes: StrengthSportExplanationNode[],
  maxNodes: number | undefined,
): StrengthSportExplanationNode[] {
  if (maxNodes === undefined || maxNodes === null) return nodes;
  const raw = Number(maxNodes);
  if (!Number.isFinite(raw)) return nodes;
  const limit = Math.max(0, Math.floor(raw));
  if (nodes.length <= limit) return nodes;
  if (limit === 0) return [];
  const kept = nodes.slice(0, limit);
  const last = kept[limit - 1];
  const note = `список пояснений обрезан по maxNodes (truncated): показано ${limit} из ${nodes.length} узлов`;
  kept[limit - 1] = {
    ...last,
    details: [...last.details, `Пробел: ${note}.`],
    dataGaps: uniqStrings([...(last.dataGaps || []), note]),
  };
  return kept;
}

// ——— Публичный API ———

export function explainPlan(
  plan: StrengthSportPlan,
  snapshot?: StrengthSportInput | null,
): StrengthSportExplanationNode {
  return buildPlanNode(createContext(plan, snapshot));
}

export function explainWeek(
  plan: StrengthSportPlan,
  week: number,
  snapshot?: StrengthSportInput | null,
): StrengthSportExplanationNode {
  const ctx = createContext(plan, snapshot);
  const weekNo = finiteNum(week);
  if (weekNo === null) {
    return missingNode(
      'week',
      `week:${String(week)}`,
      { week: Number(week) },
      'Неделя — нет данных',
      'Номер недели не число.',
      'некорректный номер недели',
    );
  }
  return buildWeekNode(ctx, weekNo);
}

export function explainDay(
  plan: StrengthSportPlan,
  week: number,
  day: number,
  snapshot?: StrengthSportInput | null,
): StrengthSportExplanationNode {
  const ctx = createContext(plan, snapshot);
  const weekNo = finiteNum(week);
  const dayNo = finiteNum(day);
  const fallbackRef: StrengthSportExplanationRef = { week: weekNo ?? undefined, day: dayNo ?? undefined };
  if (weekNo === null || dayNo === null) {
    return missingNode(
      'day',
      `day:${String(week)}:${String(day)}`,
      fallbackRef,
      'День — нет данных',
      'Номер недели/дня не число.',
      'некорректный номер недели/дня',
    );
  }
  const wk = ctx.weeksByNo.get(weekNo) || null;
  if (!wk) {
    return missingNode(
      'day',
      `day:${weekNo}:${dayNo}`,
      { week: weekNo, day: dayNo },
      `День ${dayNo} недели ${weekNo} — нет данных`,
      `Неделя ${weekNo} отсутствует в плане.`,
      `неделя ${weekNo} не найдена`,
    );
  }
  const sessions = Array.isArray(wk.sessions) ? wk.sessions.filter(isObj) : [];
  let session: StrengthSportSession | null = null;
  let sessionIndex = -1;
  for (let i = 0; i < sessions.length; i++) {
    if (finiteNum(sessions[i].day) === dayNo) {
      session = sessions[i];
      sessionIndex = i;
      break;
    }
  }
  if (!session) {
    return missingNode(
      'day',
      `day:${weekNo}:${dayNo}`,
      { week: weekNo, day: dayNo },
      `День ${dayNo} недели ${weekNo} — нет данных`,
      `В неделе ${weekNo} нет сессии с днём ${dayNo}.`,
      `сессия day=${dayNo} не найдена в неделе ${weekNo}`,
    );
  }
  return buildDayNode(ctx, weekNo, dayNo, wk, session, sessionIndex);
}

export function explainExercise(
  plan: StrengthSportPlan,
  week: number,
  day: number,
  exerciseIndex: number,
  snapshot?: StrengthSportInput | null,
): StrengthSportExplanationNode {
  const ctx = createContext(plan, snapshot);
  const weekNo = finiteNum(week);
  const dayNo = finiteNum(day);
  const exIdx = finiteNum(exerciseIndex);
  const safeRef: StrengthSportExplanationRef = {
    week: weekNo ?? undefined,
    day: dayNo ?? undefined,
    exerciseIndex: exIdx ?? undefined,
  };
  const fallbackId = `ex:${weekNo ?? String(week)}:${dayNo ?? String(day)}:${exIdx ?? String(exerciseIndex)}:0`;
  if (weekNo === null || dayNo === null || exIdx === null || exIdx < 0) {
    return missingNode(
      'exercise',
      fallbackId,
      safeRef,
      'Упражнение — нет данных',
      'Некорректный адрес упражнения.',
      'некорректные week/day/exerciseIndex',
    );
  }
  const wk = ctx.weeksByNo.get(weekNo) || null;
  const session = woSession(wk, dayNo);
  if (!wk || !session) {
    return missingNode(
      'exercise',
      fallbackId,
      safeRef,
      'Упражнение — нет данных',
      `День ${dayNo} недели ${weekNo} не найден в плане.`,
      `сессия week=${weekNo}, day=${dayNo} не найдена`,
    );
  }
  const exs = Array.isArray(session.exercises) ? session.exercises.filter(isObj) : [];
  const ex = exs[exIdx];
  if (!ex) {
    return missingNode(
      'exercise',
      fallbackId,
      safeRef,
      'Упражнение — нет данных',
      `В дне ${dayNo} недели ${weekNo} нет упражнения с индексом ${exIdx} (всего ${exs.length}).`,
      `упражнение exerciseIndex=${exIdx} не найдено`,
    );
  }
  const occ = occurrenceOfExercise(session, exIdx);
  return buildExerciseNode(ctx, weekNo, dayNo, wk, session, ex, exIdx, occ);
}

export function explainSet(
  plan: StrengthSportPlan,
  week: number,
  day: number,
  exerciseIndex: number,
  setIndex: number,
  snapshot?: StrengthSportInput | null,
): StrengthSportExplanationNode {
  const ctx = createContext(plan, snapshot);
  const weekNo = finiteNum(week);
  const dayNo = finiteNum(day);
  const exIdx = finiteNum(exerciseIndex);
  const setIdx = finiteNum(setIndex);
  const fallbackId = `set:${weekNo ?? String(week)}:${dayNo ?? String(day)}:${exIdx ?? String(exerciseIndex)}:0:${setIdx ?? String(setIndex)}`;
  if (weekNo === null || dayNo === null || exIdx === null || setIdx === null || exIdx < 0 || setIdx < 0) {
    return missingNode(
      'set',
      fallbackId,
      {
        week: weekNo ?? undefined,
        day: dayNo ?? undefined,
        exerciseIndex: exIdx ?? undefined,
        setIndex: setIdx ?? undefined,
      },
      'Сет — нет данных',
      'Некорректный адрес сета.',
      'некорректные week/day/exerciseIndex/setIndex',
    );
  }
  const wk = ctx.weeksByNo.get(weekNo) || null;
  const session = woSession(wk, dayNo);
  if (!wk || !session) {
    return missingNode(
      'set',
      fallbackId,
      { week: weekNo, day: dayNo, exerciseIndex: exIdx, setIndex: setIdx },
      'Сет — нет данных',
      `День ${dayNo} недели ${weekNo} не найден в плане.`,
      `сессия week=${weekNo}, day=${dayNo} не найдена`,
    );
  }
  const exs = Array.isArray(session.exercises) ? session.exercises.filter(isObj) : [];
  const ex = exs[exIdx];
  if (!ex) {
    return missingNode(
      'set',
      fallbackId,
      { week: weekNo, day: dayNo, exerciseIndex: exIdx, setIndex: setIdx },
      'Сет — нет данных',
      `В дне ${dayNo} недели ${weekNo} нет упражнения с индексом ${exIdx}.`,
      `упражнение exerciseIndex=${exIdx} не найдено`,
    );
  }
  const occ = occurrenceOfExercise(session, exIdx);
  const exId = String(ex.id ?? '');
  const ref: StrengthSportExplanationRef = {
    week: weekNo,
    day: dayNo,
    exerciseIndex: exIdx,
    exerciseId: exId,
    occurrence: occ,
    setIndex: setIdx,
  };
  const workSets = Array.isArray(ex.workSets) ? ex.workSets.filter(isObj) : [];
  if (!workSets[setIdx]) {
    return missingNode(
      'set',
      `set:${weekNo}:${dayNo}:${exIdx}:${occ}:${setIdx}`,
      ref,
      `Сет ${setIdx + 1} · ${exId || 'упражнение'} — нет данных`,
      `В упражнении «${exId || 'нет данных'}» нет сета с индексом ${setIdx} (сетов: ${workSets.length}).`,
      `workSets[${setIdx}] отсутствует`,
    );
  }
  return buildSetNode(ctx, weekNo, dayNo, wk, session, ex, exIdx, occ, setIdx);
}

function woSession(wk: StrengthSportWeek | null, dayNo: number): StrengthSportSession | null {
  return findSession(wk, dayNo);
}

export function buildStrengthPlanExplanations(
  plan: StrengthSportPlan,
  snapshot?: StrengthSportInput | null,
  opts?: StrengthSportExplanationOptions,
): StrengthSportExplanationNode[] {
  const ctx = createContext(plan, snapshot);
  const includeSets = opts?.includeSets === true;
  const all = buildPlanLevelNodes(ctx, { includeSets });
  const maxNodes = opts?.maxNodes === undefined || opts?.maxNodes === null ? 400 : opts.maxNodes;
  return applyMaxNodes(all, maxNodes);
}

// ——— Текстовый вывод ———

export function formatPlanExplanationsText(nodes: StrengthSportExplanationNode[]): string {
  const list = Array.isArray(nodes) ? nodes.filter(isObj) : [];
  if (!list.length) return '';
  const blocks: string[] = [];
  for (const node of list) {
    const lines: string[] = [];
    const lvl = LEVEL_LABEL[node.level] || String(node.level);
    lines.push(`[${lvl}] ${safeStr(node.title, '') || safeStr(node.id, '')}`);
    if (safeStr(node.summary, '')) lines.push(`  ${node.summary}`);
    for (const d of Array.isArray(node.details) ? node.details : []) {
      if (typeof d === 'string' && d.trim()) lines.push(`  • ${d}`);
    }
    if (node.handEdited === true) lines.push('  ⚠ изменено вручную');
    if (node.evidence && typeof node.evidence.level === 'string' && ALLOWED_EVIDENCE_LEVELS.has(node.evidence.level)) {
      lines.push(`  Уровень доказательности: ${evidenceLevelText(node.evidence.level)}`);
    }
    const src = Array.isArray(node.source) ? node.source.filter((s) => typeof s === 'string' && s.trim()) : [];
    if (src.length) lines.push(`  Источник: ${src.join('; ')}`);
    const gaps = Array.isArray(node.dataGaps) ? node.dataGaps.filter((s) => typeof s === 'string' && s.trim()) : [];
    if (gaps.length) lines.push(`  Пробелы: ${gaps.join('; ')}`);
    blocks.push(lines.join('\n'));
  }
  return blocks.join('\n\n');
}
