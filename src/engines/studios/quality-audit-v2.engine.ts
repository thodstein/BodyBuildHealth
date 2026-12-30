/**
 * quality-audit-v2.engine.ts — L-Q1 «Аудит программы v2».
 *
 * Чистый детерминированный слой (без DOM/UI-импортов): проверяет представительную
 * неделю UserProgram (первую не-делод; ББ/гибрид/arm/combat — `*.weeks`, ПЛ —
 * `pl.customWeeks`) по шести группам:
 *  - patterns  — покрытие паттернов squat/hinge/push/pull/carry/core/unilateral;
 *  - balance   — соотношение подходов push/pull (эвристика 0.5–2.0);
 *  - sfr       — средний SFR, доля lengthened и unilateral (bb-sfr-db / оценка по названию);
 *  - equipment — сверка оборудования упражнений с профилем зала (пустой профиль → skipped);
 *  - time      — оценка времени сессии против лимита training.minutesPerSession (дефолт 60);
 *  - injuries  — активные травмы/ограничения профиля (исключение мышцы, осевая нагрузка,
 *                repsCap, суставной синдром; volumePct честно skipped без базы объёма).
 *
 * Правила честности:
 *  - нет данных → check.status='skipped' и НЕТ issue (пустой профиль зала/травм не даёт
 *    ложных ошибок; упражнения не из каталога считаются unknown и не обвиняются);
 *  - > половины упражнений не классифицированы → покрытие паттернов skipped;
 *  - SFR/lengthened/unilateral и коридор push/pull — ориентир приложения (эвристики),
 *    а не медицинская/физиологическая норма;
 *  - никаких исключений на пустой/битой программе.
 *
 * Порядок issues стабильный: high → medium → low, затем по id.
 */
import type { Exercise } from '../../core/types';
import type { UserProgram } from '../user-program/user-program.types';
import { EXERCISE_CATALOG_FULL } from '../../core/exercise-catalog';
import { isIsoDate, localIsoDate } from '../../core/local-date';
import { derivePattern } from '../movement-pattern';
import { isAxialLoadExercise } from '../exercise-selector.engine';
import { getLabResistanceProfile } from '../lab-exercise-profile.engine';
import { isUnilateralExercise } from '../bb/bb-sfr-db';
import {
  expandInjuryMuscle,
  getActiveInjuries,
  getExcludedMuscles,
  getGradedInjuries,
  type Injury,
  type InjuryJointSyndrome,
} from '../manual-plan-builder';
import { isMobilityRestricted, resolveInjurySyndromeFilters } from '../bb/bb-mobility.engine';

export type QualityAuditV2Division = 'bb' | 'pl';
export type QualityAuditV2Group = 'patterns' | 'balance' | 'sfr' | 'equipment' | 'time' | 'injuries';
export type QualityAuditV2Status = 'ok' | 'warn' | 'issue' | 'skipped';
export type QualityAuditV2Severity = 'high' | 'medium' | 'low';
export type QualityAuditV2PatternBin = 'squat' | 'hinge' | 'push' | 'pull' | 'carry' | 'core' | 'unilateral';

export const QUALITY_AUDIT_V2_PATTERN_BINS: readonly QualityAuditV2PatternBin[] = [
  'squat',
  'hinge',
  'push',
  'pull',
  'carry',
  'core',
  'unilateral',
];

/** Порог push/pull — эвристика приложения (коридор допустимого соотношения подходов). */
export const PUSH_PULL_RATIO_MIN = 0.5;
export const PUSH_PULL_RATIO_MAX = 2.0;

/** Дефолтный лимит времени сессии, мин (training.minutesPerSession в he_profile_v2). */
export const DEFAULT_SESSION_LIMIT_MIN = 60;

export interface QualityAuditV2Input {
  program: UserProgram | null | undefined;
  division: QualityAuditV2Division;
  gymEquipment?: string[] | null;
  sessionLimitMin?: number;
  injuries?: Array<Record<string, unknown>>;
  avoidAxialLoad?: boolean;
  /** Календарная дата YYYY-MM-DD для фильтра активных травм; по умолчанию — сегодня (локально). */
  today?: string;
}

export interface QualityAuditV2Check {
  id: string;
  group: QualityAuditV2Group;
  label: string;
  status: QualityAuditV2Status;
  value: string;
  why: string;
}

export interface QualityAuditV2Issue {
  id: string;
  severity: QualityAuditV2Severity;
  message: string;
  why: string;
  group: QualityAuditV2Group;
}

export interface QualityAuditV2SessionTime {
  name: string;
  minutes: number;
  estimated: boolean;
  overLimit: boolean;
}

export interface QualityAuditV2Summary {
  totalExercises: number;
  totalSets: number;
  classified: number;
  unknown: number;
  /** Сеты по бинам паттернов; unilateral — дополнительный бин (может пересекаться с основным). */
  patternSets: Record<QualityAuditV2PatternBin, number>;
  presentPatterns: QualityAuditV2PatternBin[];
  missingPatterns: QualityAuditV2PatternBin[];
  pushSets: number;
  pullSets: number;
  pushPullRatio: number | null;
  sfrClassified: number;
  sfrUnknown: number;
  avgSfr: number | null;
  lengthenedShare: number | null;
  unilateralShare: number | null;
  equipmentChecked: boolean;
  equipmentMissing: string[];
  sessionLimitMin: number;
  sessionMinutes: QualityAuditV2SessionTime[];
  maxSessionMinutes: number | null;
  overLimitSessions: number;
  activeInjuries: number;
  avoidAxialLoad: boolean;
  issuesBySeverity: Record<QualityAuditV2Severity, number>;
}

export interface QualityAuditV2Result {
  checks: QualityAuditV2Check[];
  issues: QualityAuditV2Issue[];
  summary: QualityAuditV2Summary;
}

/* ───────────────────────────── Внутренние типы ───────────────────────────── */

interface FlatSet {
  reps: number | null;
  restSec: number | null;
}

interface FlatExercise {
  name: string;
  muscle: string;
  lift: string;
  sets: number;
  setDetails: FlatSet[];
  isLengthenedFlag: boolean;
  unilateralFlag: boolean;
  catalog: Exercise | null;
}

interface FlatSession {
  name: string;
  estimatedMin: number | null;
  exercises: FlatExercise[];
}

type PatternKind = 'compound' | 'isolation' | 'unknown';

interface EnrichedExercise extends FlatExercise {
  patternKind: PatternKind;
  patternBin: QualityAuditV2PatternBin | null;
  unilateral: boolean;
  lengthened: boolean;
  sfr: number | null;
  sfrKnown: boolean;
}

/* ───────────────────────────── Общие хелперы ───────────────────────────── */

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function normText(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function lowerText(value: unknown): string {
  return normText(value).toLowerCase();
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function positiveNumber(value: unknown): number | null {
  const n = finiteNumber(value);
  return n != null && n > 0 ? n : null;
}

function parseReps(value: unknown): number | null {
  const direct = finiteNumber(value);
  if (direct != null && direct > 0) return direct;
  if (typeof value === 'string') {
    const m = /(\d+(?:[.,]\d+)?)/.exec(value);
    if (m) {
      const n = Number(m[1].replace(',', '.'));
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Число для показа в русской строке (без NaN/Infinity; десятичная запятая). */
function fmtNum(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  return String(rounded).replace('.', ',');
}

function pctText(share: number | null): string {
  if (share == null || !Number.isFinite(share)) return '—';
  return `${fmtNum(share * 100)}%`;
}

function slugId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '_')
    .replace(/^_+|_+$/g, '');
}

// ── Каталог упражнений (точное совпадение по имени/id, без догадок) ──────────

interface CatalogIndex {
  byId: Map<string, Exercise>;
  byName: Map<string, Exercise>;
}

let catalogIndexCache: CatalogIndex | null = null;

function normalizeExerciseName(value: unknown): string {
  return lowerText(value).replace(/ё/g, 'е');
}

function getCatalogIndex(): CatalogIndex {
  if (catalogIndexCache) return catalogIndexCache;
  const byId = new Map<string, Exercise>();
  const byName = new Map<string, Exercise>();
  const list: readonly Exercise[] = Array.isArray(EXERCISE_CATALOG_FULL) ? EXERCISE_CATALOG_FULL : [];
  for (const ex of list) {
    if (!ex || typeof ex !== 'object') continue;
    const id = lowerText(ex.id);
    if (id && !byId.has(id)) byId.set(id, ex);
    const name = normalizeExerciseName(ex.name);
    if (name && !byName.has(name)) byName.set(name, ex);
  }
  catalogIndexCache = { byId, byName };
  return catalogIndexCache;
}

function findCatalogExercise(name: unknown): Exercise | null {
  const raw = lowerText(name);
  if (!raw) return null;
  const index = getCatalogIndex();
  const byId = index.byId.get(raw);
  if (byId) return byId;
  return index.byName.get(normalizeExerciseName(name)) ?? null;
}

// ── Мышцы ────────────────────────────────────────────────────────────────────

const MUSCLE_ALIASES: Record<string, string[]> = {
  chest_upper: ['chest'],
  chest_lower: ['chest'],
  back_width: ['back'],
  back_thickness: ['back'],
  delt_front: ['shoulders'],
  delt_mid: ['shoulders'],
  delt_rear: ['shoulders'],
  delts: ['shoulders'],
  shoulder: ['shoulders'],
  quad: ['quads'],
  quadriceps: ['quads'],
  hamstring: ['hamstrings'],
  glute: ['glutes'],
  calf: ['calves'],
  forearm: ['forearms'],
  bicep: ['biceps'],
  tricep: ['triceps'],
  trap: ['traps'],
  pec: ['chest'],
  pecs: ['chest'],
  lat: ['back'],
  lats: ['back'],
  lowerback: ['lower_back'],
  ab: ['abs'],
  abdominals: ['abs'],
};

function normalizeMuscleKey(value: unknown): string {
  const raw = lowerText(value);
  if (!raw) return '';
  return raw.replace(/[\s-]+/g, '_');
}

function muscleSetOf(value: unknown): Set<string> {
  const out = new Set<string>();
  const base = normalizeMuscleKey(value);
  if (!base) return out;
  const add = (key: string): void => {
    if (!key) return;
    out.add(key);
    for (const expanded of expandInjuryMuscle(key)) out.add(expanded);
  };
  add(base);
  for (const alias of MUSCLE_ALIASES[base] || []) add(alias);
  return out;
}

function muscleSetsIntersect(a: Set<string>, b: Set<string>): boolean {
  for (const key of a) {
    if (b.has(key)) return true;
  }
  return false;
}

// ── Извлечение представительной недели ───────────────────────────────────────

function bbWeeksOf(program: unknown): unknown[] {
  if (!isRecord(program)) return [];
  const bb = isRecord(program.bb) ? program.bb : null;
  if (bb && Array.isArray(bb.weeks) && bb.weeks.length > 0) return bb.weeks;
  const hybrid = isRecord(program.hybrid) ? program.hybrid : null;
  if (hybrid && Array.isArray(hybrid.bbWeeks) && hybrid.bbWeeks.length > 0) return hybrid.bbWeeks;
  const arm = isRecord(program.arm) ? program.arm : null;
  if (arm && Array.isArray(arm.weeks) && arm.weeks.length > 0) return arm.weeks;
  const combat = isRecord(program.combat) ? program.combat : null;
  if (combat && Array.isArray(combat.weeks) && combat.weeks.length > 0) return combat.weeks;
  return [];
}

function plWeeksOf(program: unknown): unknown[] {
  if (!isRecord(program)) return [];
  const pl = isRecord(program.pl) ? program.pl : null;
  return pl && Array.isArray(pl.customWeeks) ? pl.customWeeks : [];
}

function isDeloadWeek(week: unknown): boolean {
  return isRecord(week) && (week.deload === true || week.phase === 'deload');
}

/** Представительная неделя: первая не-делод (рабочая), иначе первая — как в quality-fix-program. */
function pickRepresentativeWeek(weeks: unknown[]): Record<string, unknown> | null {
  if (!Array.isArray(weeks) || weeks.length === 0) return null;
  const work = weeks.find((w) => isRecord(w) && !isDeloadWeek(w));
  const picked = work ?? weeks[0];
  return isRecord(picked) ? picked : null;
}

function liftFallbackMuscle(lift: string): string {
  if (lift === 'squat') return 'quads';
  if (lift === 'bench') return 'chest';
  if (lift === 'dead') return 'hamstrings';
  return '';
}

function flattenBbWeek(week: Record<string, unknown>): FlatSession[] {
  const rawSessions = Array.isArray(week.sessions) ? week.sessions : [];
  const sessions: FlatSession[] = [];
  rawSessions.forEach((rawSession, index) => {
    if (!isRecord(rawSession)) return;
    const estimatedMin = positiveNumber(rawSession.estimatedMin);
    const exercises: FlatExercise[] = [];
    const blocks = Array.isArray(rawSession.blocks) ? rawSession.blocks : [];
    for (const rawBlock of blocks) {
      if (!isRecord(rawBlock)) continue;
      // Разминочный активатор не рабочий подход и не входит в объём.
      if (rawBlock.warmupActivator === true) continue;
      const name = normText(rawBlock.exerciseName);
      if (!name) continue;
      const rawSets = Array.isArray(rawBlock.sets) ? rawBlock.sets : [];
      if (rawSets.length === 0) continue;
      const setDetails: FlatSet[] = rawSets.map((s) => {
        if (!isRecord(s)) return { reps: null, restSec: null };
        return { reps: parseReps(s.reps), restSec: positiveNumber(s.restSec) };
      });
      const catalog = findCatalogExercise(name);
      const muscle = normalizeMuscleKey(rawBlock.muscle) || normalizeMuscleKey(catalog?.group);
      exercises.push({
        name,
        muscle,
        lift: '',
        sets: setDetails.length,
        setDetails,
        isLengthenedFlag: rawBlock.isLengthened === true,
        unilateralFlag: rawBlock.unilateral === true,
        catalog,
      });
    }
    const name = normText(rawSession.name) || `Сессия ${index + 1}`;
    if (exercises.length > 0 || estimatedMin != null) {
      sessions.push({ name, estimatedMin, exercises });
    }
  });
  return sessions;
}

function flattenPlWeek(week: Record<string, unknown>): FlatSession[] {
  const rawDays = Array.isArray(week.days) ? week.days : [];
  const sessions: FlatSession[] = [];
  rawDays.forEach((rawDay, index) => {
    if (!isRecord(rawDay)) return;
    const estimatedMin = positiveNumber(rawDay.estimatedMin);
    const exercises: FlatExercise[] = [];
    const rawExercises = Array.isArray(rawDay.exercises) ? rawDay.exercises : [];
    for (const rawEx of rawExercises) {
      if (!isRecord(rawEx)) continue;
      const name = normText(rawEx.name);
      if (!name) continue;
      const rawSets = Array.isArray(rawEx.sets) ? rawEx.sets : [];
      const setDetails: FlatSet[] = [];
      for (const rawSet of rawSets) {
        if (!isRecord(rawSet)) continue;
        const count = Math.floor(finiteNumber(rawSet.sets) ?? 0);
        if (!(count > 0)) continue;
        const reps = parseReps(rawSet.reps);
        for (let k = 0; k < count; k += 1) setDetails.push({ reps, restSec: null });
      }
      if (setDetails.length === 0) continue;
      const lift = lowerText(rawEx.lift);
      const catalog = findCatalogExercise(name);
      const muscle = normalizeMuscleKey(rawEx.muscle) || normalizeMuscleKey(catalog?.group) || liftFallbackMuscle(lift);
      exercises.push({
        name,
        muscle,
        lift,
        sets: setDetails.length,
        setDetails,
        isLengthenedFlag: false,
        unilateralFlag: false,
        catalog,
      });
    }
    const name = normText(rawDay.name) || `День ${index + 1}`;
    if (exercises.length > 0 || estimatedMin != null) {
      sessions.push({ name, estimatedMin, exercises });
    }
  });
  return sessions;
}

function flattenProgram(program: unknown, division: QualityAuditV2Division): FlatSession[] {
  try {
    const weeks = division === 'pl' ? plWeeksOf(program) : bbWeeksOf(program);
    const week = pickRepresentativeWeek(weeks);
    if (!week) return [];
    return division === 'pl' ? flattenPlWeek(week) : flattenBbWeek(week);
  } catch {
    return [];
  }
}

// ── Классификация паттернов ──────────────────────────────────────────────────

function mapRawPattern(raw: string): { kind: PatternKind; bin: QualityAuditV2PatternBin | null } {
  switch (raw) {
    case 'squat':
    case 'lunge':
      return { kind: 'compound', bin: 'squat' };
    // glute_squat в derivePattern — ягодичный мост / hip thrust (разгибание бедра).
    case 'hinge':
    case 'glute_squat':
      return { kind: 'compound', bin: 'hinge' };
    case 'horizontal_push':
    case 'vertical_push':
    case 'incline_push':
    case 'dip_push':
    case 'decline_push':
      return { kind: 'compound', bin: 'push' };
    case 'horizontal_pull':
    case 'vertical_pull':
      return { kind: 'compound', bin: 'pull' };
    case 'carry':
      return { kind: 'compound', bin: 'carry' };
    case 'core':
    case 'anti_rotation':
    case 'rotation':
      return { kind: 'compound', bin: 'core' };
    case 'isolation_chest':
    case 'isolation_shoulders':
    case 'isolation_back':
    case 'isolation_arms':
    case 'isolation_legs_quad':
    case 'isolation_legs_ham':
    case 'isolation_calves':
    case 'isolation_glutes':
    case 'adduction':
      return { kind: 'isolation', bin: null };
    default:
      return { kind: 'unknown', bin: null };
  }
}

function classifyPattern(exercise: FlatExercise): { kind: PatternKind; bin: QualityAuditV2PatternBin | null } {
  const lift = exercise.lift;
  if (lift === 'squat') return { kind: 'compound', bin: 'squat' };
  if (lift === 'bench') return { kind: 'compound', bin: 'push' };
  if (lift === 'dead') return { kind: 'compound', bin: 'hinge' };
  let raw = '';
  try {
    if (exercise.catalog) {
      raw =
        typeof exercise.catalog.movementPattern === 'string' && exercise.catalog.movementPattern
          ? exercise.catalog.movementPattern
          : derivePattern(exercise.catalog);
    } else {
      raw = derivePattern({
        name: exercise.name,
        group: '',
        targetMuscle: exercise.muscle,
        type: '',
      });
    }
  } catch {
    raw = 'unknown';
  }
  return mapRawPattern(String(raw || 'unknown').toLowerCase());
}

function enrichExercise(exercise: FlatExercise): EnrichedExercise {
  const pattern = classifyPattern(exercise);
  let profile: { profile: string; source: string; sfr: number | null; unilateral: boolean } = {
    profile: 'mid',
    source: 'estimated',
    sfr: null,
    unilateral: false,
  };
  try {
    const ident = exercise.catalog ? { id: exercise.catalog.id, name: exercise.name } : { name: exercise.name };
    profile = getLabResistanceProfile(ident);
  } catch {
    /* сломанное упражнение — профиль остаётся пустым, без исключения наружу */
  }
  const sfr = typeof profile.sfr === 'number' && Number.isFinite(profile.sfr) ? profile.sfr : null;
  const sfrKnown = profile.source === 'data' || sfr != null;
  let unilateralByHelper = false;
  try {
    unilateralByHelper = isUnilateralExercise(
      exercise.catalog ? { id: exercise.catalog.id, name: exercise.name } : { name: exercise.name },
    );
  } catch {
    unilateralByHelper = false;
  }
  const unilateral = exercise.unilateralFlag || profile.unilateral || unilateralByHelper;
  const lengthened = exercise.isLengthenedFlag || profile.profile === 'lengthened';
  return {
    ...exercise,
    patternKind: pattern.kind,
    patternBin: pattern.bin,
    unilateral,
    lengthened,
    sfr,
    sfrKnown,
  };
}

// ── Оборудование ─────────────────────────────────────────────────────────────

const GYM_EQUIPMENT_ALIASES: Record<string, string[]> = {
  barbell: ['barbell'],
  barbells: ['barbell'],
  'e-z curl bar': ['barbell'],
  'ez bar': ['barbell'],
  'e-z bar': ['barbell'],
  dumbbell: ['dumbbell'],
  dumbbells: ['dumbbell'],
  db: ['dumbbell'],
  // «Тренажёры» в профиле зала — обобщённый класс: включает блочные и Смит-станок.
  machine: ['machine', 'cable', 'smith'],
  machines: ['machine', 'cable', 'smith'],
  cable: ['cable'],
  cables: ['cable'],
  'cable machine': ['cable', 'machine'],
  bodyweight: ['bodyweight'],
  'body only': ['bodyweight'],
  bw: ['bodyweight'],
  kettlebell: ['kettlebell'],
  kettlebells: ['kettlebell'],
  band: ['band'],
  bands: ['band'],
  plate: ['plate'],
  plates: ['plate'],
  smith: ['smith'],
  'smith machine': ['smith'],
  suspension: ['suspension'],
  trx: ['suspension'],
  rope: ['rope'],
  'medicine ball': ['other'],
  'exercise ball': ['other'],
  'foam roll': ['other'],
  other: ['other'],
  штанга: ['barbell'],
  гантель: ['dumbbell'],
  гантели: ['dumbbell'],
  тренажер: ['machine', 'cable', 'smith'],
  тренажеры: ['machine', 'cable', 'smith'],
  блок: ['cable'],
  'свой вес': ['bodyweight'],
  гиря: ['kettlebell'],
  гири: ['kettlebell'],
  резинка: ['band'],
  резинки: ['band'],
  блины: ['plate'],
};

const CATALOG_EQUIPMENT_CANON: Record<string, string> = {
  barbell: 'barbell',
  'e-z curl bar': 'barbell',
  'ez bar': 'barbell',
  dumbbell: 'dumbbell',
  dumbbells: 'dumbbell',
  bodyweight: 'bodyweight',
  'body only': 'bodyweight',
  cable: 'cable',
  machine: 'machine',
  plate: 'plate',
  smith: 'smith',
  suspension: 'suspension',
  band: 'band',
  bands: 'band',
  kettlebell: 'kettlebell',
  kettlebells: 'kettlebell',
  rope: 'rope',
  other: 'other',
};

const EQUIPMENT_LABELS_RU: Record<string, string> = {
  barbell: 'штанга',
  dumbbell: 'гантели',
  machine: 'тренажёр',
  cable: 'блок/кабель',
  bodyweight: 'свой вес',
  kettlebell: 'гиря',
  band: 'резинка',
  plate: 'блины',
  smith: 'Смит',
  suspension: 'петли/подвес',
  rope: 'канат',
  other: 'прочее',
};

function normalizeEquipmentKey(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/_/g, ' ').replace(/\s+/g, ' ');
}

function catalogEquipmentRequirements(value: unknown): string[] {
  const rawList: unknown[] = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  const out = new Set<string>();
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const key = normalizeEquipmentKey(item);
    const canon = CATALOG_EQUIPMENT_CANON[key];
    if (canon) out.add(canon);
  }
  return Array.from(out);
}

interface GymEquipmentInfo {
  raw: string[];
  available: Set<string>;
  recognized: number;
}

function parseGymEquipment(value: unknown): GymEquipmentInfo | null {
  if (!Array.isArray(value)) return null;
  const raw: string[] = [];
  const available = new Set<string>();
  let recognized = 0;
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    raw.push(trimmed);
    const mapped = GYM_EQUIPMENT_ALIASES[normalizeEquipmentKey(trimmed)];
    if (mapped) {
      recognized += 1;
      for (const token of mapped) available.add(token);
    }
  }
  if (raw.length === 0) return null;
  return { raw, available, recognized };
}

// ── Время сессии ─────────────────────────────────────────────────────────────

interface TimeEstimate {
  minutes: number;
  exactMinutes: number;
  estimated: boolean;
}

/**
 * Оценка времени сессии: estimatedMin из программы, иначе документированная эвристика
 * «сет × (повторы × 3с + отдых restSec либо 90с)». Ориентир, не секундомер.
 */
function estimateSessionTime(session: FlatSession): TimeEstimate | null {
  const provided = positiveNumber(session.estimatedMin);
  if (provided != null) return { minutes: round1(provided), exactMinutes: provided, estimated: false };
  let seconds = 0;
  let anySet = false;
  for (const exercise of session.exercises) {
    for (const set of exercise.setDetails) {
      anySet = true;
      const reps = set.reps != null && set.reps > 0 ? set.reps : 8;
      const rest = set.restSec != null && set.restSec > 0 ? set.restSec : 90;
      seconds += reps * 3 + rest;
    }
  }
  if (!anySet) return null;
  const exactMinutes = seconds / 60;
  return { minutes: round1(exactMinutes), exactMinutes, estimated: true };
}

// ── Травмы ───────────────────────────────────────────────────────────────────

const JOINT_SYNDROMES: readonly InjuryJointSyndrome[] = [
  'lower_back',
  'shoulder_impingement',
  'knee_patellar',
  'elbow_epicondylitis',
  'wrist',
];

function normalizeInjuries(raw: unknown): Injury[] {
  if (!Array.isArray(raw)) return [];
  const out: Injury[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const muscle = normalizeMuscleKey(item.muscle);
    if (!muscle) continue;
    const from = typeof item.from === 'string' ? item.from.trim() : '';
    const to = typeof item.to === 'string' && item.to.trim() ? item.to.trim() : undefined;
    const injury: Injury = { muscle, from };
    if (to) injury.to = to;
    if (item.exclude === true) injury.exclude = true;
    else if (item.exclude === false) injury.exclude = false;
    const weightPct = finiteNumber(item.weightPct);
    if (weightPct != null) injury.weightPct = weightPct;
    const volumePct = finiteNumber(item.volumePct);
    if (volumePct != null) injury.volumePct = volumePct;
    const repsCap = finiteNumber(item.repsCap);
    if (repsCap != null) injury.repsCap = repsCap;
    if (typeof item.jointSyndrome === 'string' && (JOINT_SYNDROMES as readonly string[]).includes(item.jointSyndrome)) {
      injury.jointSyndrome = item.jointSyndrome as InjuryJointSyndrome;
    }
    if (item.severity === 'mild' || item.severity === 'moderate' || item.severity === 'severe') {
      injury.severity = item.severity;
    }
    out.push(injury);
  }
  return out;
}

function injuryBrief(injury: Injury): string {
  const tags: string[] = [];
  if (injury.jointSyndrome) tags.push(`синдром ${injury.jointSyndrome}`);
  if (injury.exclude === false) tags.push('щадящий режим');
  else tags.push('исключение');
  if (injury.repsCap != null) tags.push(`repsCap ${injury.repsCap}`);
  return `${injury.muscle} (${tags.join(', ')})`;
}

/** Минимальный Exercise-объект для isAxialLoadExercise, когда карточки каталога нет. */
function axialStub(name: string, catalog: Exercise | null): Exercise {
  if (catalog) return catalog;
  return {
    id: '',
    name,
    group: '',
    type: '',
    equipment: '',
    difficulty: '',
    jointStress: '',
    fatigueCost: 0,
  };
}

function namesPreview(names: string[], max = 3): string {
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} и ещё ${names.length - max}`;
}

const SEVERITY_RANK: Record<QualityAuditV2Severity, number> = { high: 0, medium: 1, low: 2 };

function sortIssues(issues: QualityAuditV2Issue[]): QualityAuditV2Issue[] {
  return [...issues].sort((a, b) => {
    const bySeverity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (bySeverity !== 0) return bySeverity;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

/* ───────────────────────────── Основная функция ───────────────────────────── */

export function buildQualityAuditV2(input: QualityAuditV2Input): QualityAuditV2Result {
  const safeInput: Partial<QualityAuditV2Input> = isRecord(input) ? input : {};
  const division: QualityAuditV2Division = safeInput.division === 'pl' ? 'pl' : 'bb';
  const program = safeInput.program ?? null;
  const rawToday = typeof safeInput.today === 'string' ? safeInput.today.trim() : '';
  // Невалидная календарная дата (`2026-02-31`, мусор) ломала бы сравнение from ≤ today ≤ to.
  const today = isIsoDate(rawToday) ? rawToday : localIsoDate();
  const parsedLimit = positiveNumber(safeInput.sessionLimitMin);
  const sessionLimitMin = parsedLimit != null ? parsedLimit : DEFAULT_SESSION_LIMIT_MIN;

  const sessions = flattenProgram(program, division);
  const allExercises: EnrichedExercise[] = [];
  for (const session of sessions) {
    for (const exercise of session.exercises) {
      allExercises.push(enrichExercise(exercise));
    }
  }

  const checks: QualityAuditV2Check[] = [];
  const issues: QualityAuditV2Issue[] = [];
  const usedIssueIds = new Set<string>();
  const addCheck = (
    id: string,
    group: QualityAuditV2Group,
    label: string,
    status: QualityAuditV2Status,
    value: string,
    why: string,
  ): void => {
    checks.push({ id, group, label, status, value, why });
  };
  const addIssue = (issue: QualityAuditV2Issue): void => {
    let id = issue.id;
    let suffix = 2;
    while (usedIssueIds.has(id)) {
      id = `${issue.id}_${suffix}`;
      suffix += 1;
    }
    usedIssueIds.add(id);
    issues.push({ ...issue, id });
  };

  // ── 1. Паттерны ────────────────────────────────────────────────────────────
  const patternSets: Record<QualityAuditV2PatternBin, number> = {
    squat: 0,
    hinge: 0,
    push: 0,
    pull: 0,
    carry: 0,
    core: 0,
    unilateral: 0,
  };
  let totalExercises = 0;
  let totalSets = 0;
  let classified = 0;
  let unknown = 0;
  let sfrClassified = 0;
  let sfrUnknown = 0;
  let sfrWeighted = 0;
  let sfrSets = 0;
  let lengthenedSets = 0;
  let unilateralSets = 0;

  for (const exercise of allExercises) {
    const sets = exercise.sets > 0 ? exercise.sets : 0;
    totalExercises += 1;
    totalSets += sets;
    if (exercise.patternKind === 'unknown') unknown += 1;
    else classified += 1;
    if (exercise.patternBin) patternSets[exercise.patternBin] += sets;
    if (exercise.unilateral) {
      patternSets.unilateral += sets;
      unilateralSets += sets;
    }
    if (exercise.lengthened) lengthenedSets += sets;
    if (exercise.sfrKnown) sfrClassified += 1;
    else sfrUnknown += 1;
    if (exercise.sfr != null) {
      sfrWeighted += exercise.sfr * sets;
      sfrSets += sets;
    }
  }

  const presentPatterns = QUALITY_AUDIT_V2_PATTERN_BINS.filter((bin) => patternSets[bin] > 0);
  const missingPatterns = QUALITY_AUDIT_V2_PATTERN_BINS.filter((bin) => patternSets[bin] <= 0);
  const hasExercises = totalExercises > 0;
  const patternsReliable = hasExercises && unknown <= totalExercises / 2;

  const PATTERN_LABEL: Record<QualityAuditV2PatternBin, string> = {
    squat: 'приседание (squat)',
    hinge: 'наклон / задняя цепь (hinge)',
    push: 'жим (push)',
    pull: 'тяга (pull)',
    carry: 'переноска (carry)',
    core: 'кор (core)',
    unilateral: 'односторонние (unilateral)',
  };

  if (!hasExercises) {
    addCheck(
      'patterns_coverage',
      'patterns',
      'Покрытие паттернов',
      'skipped',
      'нет упражнений',
      'В представительной неделе нет упражнений с подходами — покрытие паттернов не оценивается.',
    );
  } else if (!patternsReliable) {
    addCheck(
      'patterns_coverage',
      'patterns',
      'Покрытие паттернов',
      'skipped',
      `распознано ${classified} из ${totalExercises}`,
      `Больше половины упражнений (${unknown} из ${totalExercises}) не найдены в каталоге и не распознаны — покрытие паттернов не оценивается, ложных ошибок нет.`,
    );
  } else if (missingPatterns.length === 0) {
    addCheck(
      'patterns_coverage',
      'patterns',
      'Покрытие паттернов',
      'ok',
      `покрыты все ${presentPatterns.length}: ${presentPatterns.join(', ')}`,
      `Среди ${classified} классифицированных упражнений найдены все бины: squat, hinge, push, pull, carry, core, unilateral.`,
    );
  } else {
    addCheck(
      'patterns_coverage',
      'patterns',
      'Покрытие паттернов',
      'issue',
      `нет: ${missingPatterns.join(', ')}`,
      `Проверено ${classified} классифицированных упражнений (каталог / derivePattern); отсутствуют бины: ${missingPatterns.join(', ')}.`,
    );
    for (const bin of missingPatterns) {
      addIssue({
        id: `pattern_missing_${bin}`,
        severity: 'medium',
        group: 'patterns',
        message: `Нет упражнений паттерна «${PATTERN_LABEL[bin]}»`,
        why: `Среди ${classified} классифицированных упражнений представительной недели не найдено движений паттерна ${bin}; добавьте движение этого паттерна или проверьте названия упражнений.`,
      });
    }
  }

  // ── 2. Баланс push/pull ────────────────────────────────────────────────────
  const pushSets = patternSets.push;
  const pullSets = patternSets.pull;
  let pushPullRatio: number | null = null;
  if (!hasExercises || (pushSets === 0 && pullSets === 0)) {
    addCheck(
      'balance_push_pull',
      'balance',
      'Баланс push/pull',
      'skipped',
      `push ${pushSets} · pull ${pullSets}`,
      'Нет классифицированных push/pull-упражнений — соотношение не оценивается.',
    );
  } else if (pushSets === 0 || pullSets === 0) {
    addCheck(
      'balance_push_pull',
      'balance',
      'Баланс push/pull',
      'skipped',
      `push ${pushSets} · pull ${pullSets}`,
      'Один из паттернов отсутствует — дисбаланс push/pull не дублирует покрытие паттернов.',
    );
  } else {
    pushPullRatio = round2(pushSets / pullSets);
    const inRange = pushPullRatio >= PUSH_PULL_RATIO_MIN && pushPullRatio <= PUSH_PULL_RATIO_MAX;
    const why = `Эвристика приложения (не физиологическая норма): доля подходов push/pull в коридоре ${PUSH_PULL_RATIO_MIN}–${PUSH_PULL_RATIO_MAX}.`;
    if (inRange) {
      addCheck(
        'balance_push_pull',
        'balance',
        'Баланс push/pull',
        'ok',
        `push ${pushSets} · pull ${pullSets} · ${fmtNum(pushPullRatio)}`,
        why,
      );
    } else {
      addCheck(
        'balance_push_pull',
        'balance',
        'Баланс push/pull',
        'issue',
        `push ${pushSets} · pull ${pullSets} · ${fmtNum(pushPullRatio)}`,
        why,
      );
      addIssue({
        id: 'push_pull_imbalance',
        severity: 'low',
        group: 'balance',
        message: `Дисбаланс push/pull: push ${pushSets} / pull ${pullSets} = ${fmtNum(pushPullRatio)} (коридор ${PUSH_PULL_RATIO_MIN}–${PUSH_PULL_RATIO_MAX})`,
        why,
      });
    }
  }

  // ── 3. SFR / lengthened / unilateral ───────────────────────────────────────
  const lengthenedShare = totalSets > 0 ? round4(lengthenedSets / totalSets) : null;
  const unilateralShare = totalSets > 0 ? round4(unilateralSets / totalSets) : null;
  const avgSfr = sfrSets > 0 ? round2(sfrWeighted / sfrSets) : null;
  const SFR_WHY =
    'SFR/профиль — ориентир (bb-sfr-db / оценка по названию), не диагноз и не норматив; средний SFR считается по подходам, доли — по подходам.';

  if (!hasExercises) {
    addCheck('sfr_avg', 'sfr', 'Средний SFR', 'skipped', 'нет упражнений', SFR_WHY);
    addCheck('sfr_lengthened', 'sfr', 'Растянутая позиция (lengthened)', 'skipped', 'нет упражнений', SFR_WHY);
    addCheck('sfr_unilateral', 'sfr', 'Односторонние (unilateral)', 'skipped', 'нет упражнений', SFR_WHY);
  } else {
    if (avgSfr == null) {
      addCheck(
        'sfr_avg',
        'sfr',
        'Средний SFR',
        'skipped',
        'нет данных SFR',
        `${SFR_WHY} Ни одно упражнение не получило числовой SFR.`,
      );
    } else {
      addCheck('sfr_avg', 'sfr', 'Средний SFR', 'ok', `${fmtNum(avgSfr)} / 5 (по ${sfrSets} подходам)`, SFR_WHY);
    }

    if (lengthenedShare == null) {
      addCheck('sfr_lengthened', 'sfr', 'Растянутая позиция (lengthened)', 'skipped', 'нет подходов', SFR_WHY);
    } else if (lengthenedSets > 0) {
      addCheck(
        'sfr_lengthened',
        'sfr',
        'Растянутая позиция (lengthened)',
        'ok',
        `${pctText(lengthenedShare)} подходов (${lengthenedSets} из ${totalSets})`,
        SFR_WHY,
      );
    } else if (sfrUnknown === 0) {
      addCheck(
        'sfr_lengthened',
        'sfr',
        'Растянутая позиция (lengthened)',
        'issue',
        `0% (распознано ${sfrClassified} из ${totalExercises})`,
        `${SFR_WHY} Все упражнения распознаны, но ни одно не имеет lengthened-профиля.`,
      );
      addIssue({
        id: 'sfr_no_lengthened',
        severity: 'low',
        group: 'sfr',
        message: 'Нет упражнений с растянутой позицией (lengthened)',
        why: `${SFR_WHY} Доля lengthened 0% среди ${totalExercises} распознанных упражнений — для гипертрофии полезно добавить движение с растянутой позицией.`,
      });
    } else {
      addCheck(
        'sfr_lengthened',
        'sfr',
        'Растянутая позиция (lengthened)',
        'warn',
        `0% (распознано ${sfrClassified} из ${totalExercises})`,
        `${SFR_WHY} Не все упражнения распознаны в SFR-справочнике (не распознано ${sfrUnknown}) — вывод об отсутствии lengthened не делаем.`,
      );
    }

    if (unilateralShare == null) {
      addCheck('sfr_unilateral', 'sfr', 'Односторонние (unilateral)', 'skipped', 'нет подходов', SFR_WHY);
    } else if (unilateralSets > 0) {
      addCheck(
        'sfr_unilateral',
        'sfr',
        'Односторонние (unilateral)',
        'ok',
        `${pctText(unilateralShare)} подходов (${unilateralSets} из ${totalSets})`,
        `${SFR_WHY} Односторонность: флаг exercise.unilateral, isUnilateralExercise или название.`,
      );
    } else {
      addCheck(
        'sfr_unilateral',
        'sfr',
        'Односторонние (unilateral)',
        'warn',
        `0% (${totalSets} подходов)`,
        `${SFR_WHY} Односторонних упражнений нет — это ориентир (помогают асимметрии), а не ошибка.`,
      );
    }
  }

  // ── 4. Оборудование зала ───────────────────────────────────────────────────
  const gym = parseGymEquipment(safeInput.gymEquipment);
  let equipmentChecked = false;
  const equipmentMissing: string[] = [];

  if (!gym) {
    addCheck(
      'equipment_gym',
      'equipment',
      'Оборудование зала',
      'skipped',
      'профиль зала не задан',
      'Пустой профиль оборудования — проверка пропускается, ложных ошибок нет.',
    );
  } else if (gym.recognized === 0) {
    addCheck(
      'equipment_gym',
      'equipment',
      'Оборудование зала',
      'skipped',
      `оборудование не распознано: ${gym.raw.join(', ')}`,
      'Ни одно значение профиля зала не сопоставлено со словарём оборудования — проверка пропускается, ложных ошибок нет.',
    );
  } else if (!hasExercises) {
    addCheck(
      'equipment_gym',
      'equipment',
      'Оборудование зала',
      'skipped',
      'нет упражнений',
      'В представительной неделе нет упражнений — оборудование не проверяется.',
    );
  } else {
    const missingByName = new Map<string, string[]>();
    let checkable = 0;
    for (const exercise of allExercises) {
      if (!exercise.catalog) continue; // нет карточки каталога — не обвиняем
      const requirements = catalogEquipmentRequirements(exercise.catalog.equipment);
      if (requirements.length === 0) continue;
      const relevant = requirements.filter((token) => token !== 'bodyweight' && token !== 'other');
      if (relevant.length === 0) continue;
      checkable += 1;
      for (const token of relevant) {
        let satisfied = gym.available.has(token);
        if (!satisfied && token === 'plate' && gym.available.has('barbell')) satisfied = true;
        if (satisfied) continue;
        const list = missingByName.get(token) || [];
        if (!list.includes(exercise.name)) list.push(exercise.name);
        missingByName.set(token, list);
      }
    }
    if (checkable === 0) {
      addCheck(
        'equipment_gym',
        'equipment',
        'Оборудование зала',
        'skipped',
        'нет упражнений с карточкой каталога',
        'Упражнения не найдены в каталоге или у них не указано оборудование — проверка пропускается, ложных ошибок нет.',
      );
    } else {
      equipmentChecked = true;
      const missingTokens = Array.from(missingByName.keys()).sort();
      for (const token of missingTokens) equipmentMissing.push(token);
      if (missingTokens.length === 0) {
        addCheck(
          'equipment_gym',
          'equipment',
          'Оборудование зала',
          'ok',
          `всё доступно (проверено ${checkable} упр.)`,
          `Сверка поля equipment каталога с профилем зала (${gym.raw.join(', ')}); упражнения без карточки каталога не учитываются.`,
        );
      } else {
        const summaryValue = missingTokens
          .map((token) => `${token} (${(missingByName.get(token) || []).length})`)
          .join(', ');
        addCheck(
          'equipment_gym',
          'equipment',
          'Оборудование зала',
          'issue',
          `недоступно: ${summaryValue}`,
          `В профиле зала указано: ${gym.raw.join(', ')}. Проверка по полю equipment каталога; упражнения без карточки каталога не учитываются.`,
        );
        for (const token of missingTokens) {
          const names = missingByName.get(token) || [];
          const label = EQUIPMENT_LABELS_RU[token] || token;
          addIssue({
            id: `equipment_missing_${slugId(token)}`,
            severity: 'medium',
            group: 'equipment',
            message: `Нет оборудования «${label} (${token})» для: ${namesPreview(names)}`,
            why: `Профиль зала (${gym.raw.join(', ')}): упражнения требуют «${token}» по каталогу упражнений. Упражнения без карточки каталога не учитываются.`,
          });
        }
      }
    }
  }

  // ── 5. Время сессии ────────────────────────────────────────────────────────
  const sessionTimes: QualityAuditV2SessionTime[] = [];
  const sessionTimeIssues: QualityAuditV2Issue[] = [];
  let anyEstimated = false;
  sessions.forEach((session) => {
    const time = estimateSessionTime(session);
    if (!time) return;
    if (time.estimated) anyEstimated = true;
    const overLimit = time.exactMinutes > sessionLimitMin + 1e-9;
    const entry: QualityAuditV2SessionTime = {
      name: session.name,
      minutes: time.minutes,
      estimated: time.estimated,
      overLimit,
    };
    const index = sessionTimes.length;
    sessionTimes.push(entry);
    if (overLimit) {
      const estNote = time.estimated ? ' (оценка по подходам)' : '';
      sessionTimeIssues.push({
        id: `session_time_over_${index}`,
        severity: 'medium',
        group: 'time',
        message: `Сессия «${session.name}»: ${fmtNum(time.minutes)} мин > лимит ${fmtNum(sessionLimitMin)} мин${estNote}`,
        why: 'Оценка времени сессии: estimatedMin из программы либо сеты × (повторы×3с + отдых restSec/90с). Лимит — training.minutesPerSession профиля (по умолчанию 60 мин); это ориентир, а не секундомер.',
      });
    }
  });
  const maxSessionMinutes = sessionTimes.length > 0 ? Math.max(...sessionTimes.map((s) => s.minutes)) : null;
  const overLimitSessions = sessionTimes.filter((s) => s.overLimit).length;

  if (sessionTimes.length === 0 || maxSessionMinutes == null) {
    addCheck(
      'session_time',
      'time',
      'Время сессии',
      'skipped',
      'нет данных',
      'Ни одна сессия не содержит estimatedMin или подходов — время оценить нечем, ложных ошибок нет.',
    );
  } else {
    const estSuffix = anyEstimated ? ' (оценка по подходам)' : '';
    const over = overLimitSessions > 0;
    addCheck(
      'session_time',
      'time',
      'Время сессии',
      over ? 'issue' : 'ok',
      `макс ${fmtNum(maxSessionMinutes)} мин ${over ? '>' : '≤'} лимит ${fmtNum(sessionLimitMin)} мин${estSuffix}`,
      `Лимит ${fmtNum(sessionLimitMin)} мин — training.minutesPerSession профиля (дефолт 60). Оценка: estimatedMin сессии либо сеты × (повторы×3с + отдых restSec/90с).`,
    );
    for (const issue of sessionTimeIssues) addIssue(issue);
  }

  // ── 6. Травмы и ограничения ────────────────────────────────────────────────
  const injuries = normalizeInjuries(safeInput.injuries);
  const activeInjuries = getActiveInjuries(injuries, today);
  const excludedMuscles = getExcludedMuscles(activeInjuries, today);
  const gradedInjuries = getGradedInjuries(activeInjuries, today);
  let syndromeFilters: {
    mobilityRestrictions: string[];
    syndromeBannedNeedles: string[];
    avoidAxialLoad: boolean;
  } = { mobilityRestrictions: [], syndromeBannedNeedles: [], avoidAxialLoad: false };
  try {
    syndromeFilters = resolveInjurySyndromeFilters(activeInjuries, today, []);
  } catch {
    syndromeFilters = { mobilityRestrictions: [], syndromeBannedNeedles: [], avoidAxialLoad: false };
  }
  const effectiveAvoidAxial = safeInput.avoidAxialLoad === true || syndromeFilters.avoidAxialLoad;

  if (activeInjuries.length === 0 && !effectiveAvoidAxial) {
    addCheck(
      'injuries_profile',
      'injuries',
      'Ограничения профиля',
      'skipped',
      'травм и ограничений нет',
      'В профиле тренированности нет активных травм/ограничений на сегодня — проверка не требуется, ложных ошибок нет.',
    );
  } else {
    const activeSummary = activeInjuries.length > 0 ? activeInjuries.map(injuryBrief).join('; ') : 'нет';
    addCheck(
      'injuries_profile',
      'injuries',
      'Ограничения профиля',
      'ok',
      `активных травм: ${activeInjuries.length}${effectiveAvoidAxial ? ' · запрет осевой: да' : ''}`,
      `Активные травмы (from ≤ ${today} ≤ to) из профиля тренированности: ${activeSummary}${
        effectiveAvoidAxial ? '; ограничение осевой нагрузки (флаг avoidAxialLoad или травма/синдром поясницы)' : ''
      }.`,
    );

    // Исключённые мышцы (exclude !== false)
    const excludedEntries = activeInjuries.filter((inj) => inj.exclude !== false);
    if (excludedEntries.length > 0) {
      const violated: string[] = [];
      for (const entry of excludedEntries) {
        const wanted = muscleSetOf(entry.muscle);
        const matched = allExercises.filter((ex) => muscleSetsIntersect(muscleSetOf(ex.muscle), wanted));
        if (matched.length === 0) continue;
        const names = Array.from(new Set(matched.map((ex) => ex.name)));
        violated.push(`${entry.muscle}: ${namesPreview(names)}`);
        addIssue({
          id: `injury_excluded_${slugId(entry.muscle)}`,
          severity: 'high',
          group: 'injuries',
          message: `Исключённая мышца в программе: ${entry.muscle} — ${namesPreview(names)}`,
          why: `Активная травма с exclude=true (полное исключение) запрещает упражнения мышцы ${entry.muscle}; в представительной неделе найдено ${matched.length} упр.: ${names.join(', ')}.`,
        });
      }
      if (violated.length > 0) {
        addCheck(
          'injuries_excluded',
          'injuries',
          'Исключённые мышцы',
          'issue',
          `нарушено: ${violated.join('; ')}`,
          `Травмы с exclude=true исключают мышцы (${Array.from(excludedMuscles).join(', ') || excludedEntries.map((e) => e.muscle).join(', ')}); проверка по мышце блока/упражнения с раскрытием зонных ключей.`,
        );
      } else {
        addCheck(
          'injuries_excluded',
          'injuries',
          'Исключённые мышцы',
          'ok',
          `нарушений нет (${Array.from(excludedMuscles).join(', ') || excludedEntries.map((e) => e.muscle).join(', ')})`,
          'Исключённые травмой мышцы (exclude=true) отсутствуют в представительной неделе; зонные ключи раскрыты (legs/arms/core).',
        );
      }
    }

    // Осевая нагрузка
    if (effectiveAvoidAxial) {
      const axialHits = allExercises.filter((ex) => {
        try {
          return isAxialLoadExercise(axialStub(ex.name, ex.catalog));
        } catch {
          return false;
        }
      });
      if (axialHits.length > 0) {
        const names = Array.from(new Set(axialHits.map((ex) => ex.name)));
        addCheck(
          'injuries_axial',
          'injuries',
          'Осевая нагрузка',
          'issue',
          `осевых упражнений: ${axialHits.length}`,
          'При ограничении осевой нагрузки (avoidAxialLoad или травма поясницы) упражнения с компрессией позвоночника не рекомендуются.',
        );
        addIssue({
          id: 'injury_axial_load',
          severity: 'high',
          group: 'injuries',
          message: `Осевая нагрузка при ограничении: ${namesPreview(names)}`,
          why: 'Включён запрет осевой нагрузки (профиль/травма поясницы); isAxialLoadExercise помечает присед, становую, жим стоя, тяги в наклоне и т.п.',
        });
      } else {
        addCheck(
          'injuries_axial',
          'injuries',
          'Осевая нагрузка',
          'ok',
          'осевых упражнений нет',
          'При запрете осевой нагрузки isAxialLoadExercise не нашёл осевых упражнений в представительной неделе.',
        );
      }
    }

    // Лимит повторений (repsCap) для щадящего режима (exclude === false)
    const gradedWithCap = activeInjuries.filter(
      (inj) => inj.exclude === false && inj.repsCap != null && (inj.repsCap as number) > 0,
    );
    if (gradedWithCap.length > 0) {
      const violations: string[] = [];
      for (const entry of gradedWithCap) {
        const cap = entry.repsCap as number;
        const wanted = muscleSetOf(entry.muscle);
        const matched = allExercises.filter((ex) => muscleSetsIntersect(muscleSetOf(ex.muscle), wanted));
        for (const ex of matched) {
          let maxReps: number | null = null;
          for (const set of ex.setDetails) {
            if (set.reps != null && Number.isFinite(set.reps) && set.reps > cap) {
              maxReps = maxReps == null ? set.reps : Math.max(maxReps, set.reps);
            }
          }
          if (maxReps == null) continue;
          violations.push(`${entry.muscle}: ${ex.name} (${fmtNum(maxReps)} > ${fmtNum(cap)})`);
          addIssue({
            id: `injury_repscap_${slugId(entry.muscle)}`,
            severity: 'medium',
            group: 'injuries',
            message: `Превышен лимит повторений ${fmtNum(cap)} при травме ${entry.muscle}: ${ex.name} — ${fmtNum(maxReps)} повт.`,
            why: `Щадящий режим травмы (exclude=false) ограничивает повторы мышцы ${entry.muscle} (repsCap=${fmtNum(cap)}); в сете найдено ${fmtNum(maxReps)} повторений.`,
          });
        }
      }
      if (violations.length > 0) {
        addCheck(
          'injuries_reps_cap',
          'injuries',
          'Лимит повторений (repsCap)',
          'issue',
          `нарушено: ${violations.slice(0, 3).join('; ')}${violations.length > 3 ? ` и ещё ${violations.length - 3}` : ''}`,
          'Проверка repsCap из щадящего режима травмы (exclude=false) по сетам соответствующей мышцы.',
        );
      } else {
        addCheck(
          'injuries_reps_cap',
          'injuries',
          'Лимит повторений (repsCap)',
          'ok',
          `лимиты соблюдены (${gradedWithCap.map((e) => `${e.muscle} ≤ ${fmtNum(e.repsCap as number)}`).join(', ')})`,
          'Проверка repsCap из щадящего режима травмы (exclude=false) по сетам соответствующей мышцы.',
        );
      }
    }

    // Объёмная градация (volumePct < 100): честно skipped — базы объёма до травмы нет.
    const gradedVolume = gradedInjuries.filter(
      (inj) => typeof inj.volumePct === 'number' && Number.isFinite(inj.volumePct) && inj.volumePct < 1,
    );
    if (gradedVolume.length > 0) {
      const volumeText = Array.from(
        new Set(gradedVolume.map((inj) => `${inj.muscle}: ${fmtNum((inj.volumePct as number) * 100)}%`)),
      ).join(', ');
      addCheck(
        'injuries_volume',
        'injuries',
        'Градация объёма (volumePct)',
        'skipped',
        `volumePct < 100%: ${volumeText} — нет базы для сравнения`,
        'Базовый объём до травмы в профиле не хранится — объёмную градацию честно не сравнить; ложных ошибок нет (volumePct — ориентир для генератора плана).',
      );
    }

    // Суставные синдромы: ограничения мобильности / запрещённые движения
    const activeSyndromes = activeInjuries.filter((inj) => !!inj.jointSyndrome);
    if (activeSyndromes.length > 0) {
      const restrictions = syndromeFilters.mobilityRestrictions;
      const banned = syndromeFilters.syndromeBannedNeedles.map((n) => n.toLowerCase());
      const restricted = allExercises.filter((ex) => {
        const hay = `${ex.name} ${ex.catalog?.id ?? ''}`.toLowerCase();
        if (banned.some((needle) => needle && hay.includes(needle))) return true;
        try {
          return isMobilityRestricted({ name: ex.name, id: ex.catalog?.id ?? '' }, restrictions);
        } catch {
          return false;
        }
      });
      const synList = Array.from(new Set(activeSyndromes.map((inj) => `${inj.muscle}:${inj.jointSyndrome}`))).join(
        ', ',
      );
      if (restricted.length > 0) {
        const names = Array.from(new Set(restricted.map((ex) => ex.name)));
        addCheck(
          'injuries_joint_syndrome',
          'injuries',
          'Суставной синдром',
          'issue',
          `ограничено: ${namesPreview(names)}`,
          `Активный суставной синдром (${synList}) задаёт ограничения мобильности/запрещённые движения (isMobilityRestricted / resolveInjurySyndromeFilters).`,
        );
        addIssue({
          id: 'injury_syndrome_restricted',
          severity: 'medium',
          group: 'injuries',
          message: `Суставной синдром (${synList}): ограниченные упражнения — ${namesPreview(names)}`,
          why: 'Активный суставной синдром ограничивает движения через isMobilityRestricted / resolveInjurySyndromeFilters — упражнения стоит заменить безопасными аналогами.',
        });
      } else {
        addCheck(
          'injuries_joint_syndrome',
          'injuries',
          'Суставной синдром',
          'ok',
          'ограниченных упражнений нет',
          `Активный суставной синдром (${synList}) проверен через isMobilityRestricted / resolveInjurySyndromeFilters — нарушений нет.`,
        );
      }
    }
  }

  // ── Сортировка и summary ───────────────────────────────────────────────────
  const sortedIssues = sortIssues(issues);
  const issuesBySeverity: Record<QualityAuditV2Severity, number> = { high: 0, medium: 0, low: 0 };
  for (const issue of sortedIssues) issuesBySeverity[issue.severity] += 1;

  return {
    checks,
    issues: sortedIssues,
    summary: {
      totalExercises,
      totalSets,
      classified,
      unknown,
      patternSets,
      presentPatterns,
      missingPatterns,
      pushSets,
      pullSets,
      pushPullRatio,
      sfrClassified,
      sfrUnknown,
      avgSfr,
      lengthenedShare,
      unilateralShare,
      equipmentChecked,
      equipmentMissing,
      sessionLimitMin,
      sessionMinutes: sessionTimes,
      maxSessionMinutes,
      overLimitSessions,
      activeInjuries: activeInjuries.length,
      avoidAxialLoad: effectiveAvoidAxial,
      issuesBySeverity,
    },
  };
}
