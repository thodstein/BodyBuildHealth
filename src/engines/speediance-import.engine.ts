/**
 * speediance-import.engine.ts — офлайн-импорт истории Speediance (JSON) в формат дневника.
 *
 * Формат экспорта Speediance официально не документирован, поэтому движок принимает
 * несколько вариантов структуры:
 *  • массив записей в корне или поля `workouts` / `history` / `sessions` / `records`
 *    (в т.ч. внутри объекта `data`);
 *  • силовые упражнения в `exercises` / `actionList` / `actions` / `detail[]`, подходы в
 *    `sets` / `finishedReps` / `setList` (Speediance-формы: `trainingInfoDetail`, `summary`);
 *  • кардио/гребля: сводка (`totalDistance`, `totalEnergy`, `trainingTime`, `calorie`, `rpe`)
 *    и интервалы/блоки (`blocks`, `pointDataList`, `finishedReps` с `time`/`distance`/`spm`).
 *
 * Принципы (см. docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md, P1-3):
 *  • без сети и без обращений к текущему времени/случайности — результат детерминирован;
 *  • никогда не бросает наружу: невалидный JSON / нет массива → пустой результат + errors;
 *  • RIR/RPE не выдумываются: без явного RIR/RPE подход получает `rir: 0` + `rirMissing: true`;
 *  • `timed` / `level` / `side` из исходника остаются в полях/заметках (`holdSec`, `level`,
 *    `side`, `notes`), а не теряются;
 *  • единицы веса: Speediance хранит вес в единицах профиля (логина). Числовые коды не
 *    угадываем; строковая единица (`kg`/`lb`) учитывается, `lb` явно пересчитывается в кг;
 *    без единицы вес пишется как есть + предупреждение + `weightUnit: 'unknown'`;
 *  • неизвестные упражнения не теряются: остаются в тренировке с исходным именем и
 *    попадают в `unmatched` (с числом подходов/объёмом для ручного маппинга);
 *  • дедуп: стабильный id = `trainingId` (если есть) или детерминированный хэш; дубли
 *    внутри файла и против существующего дневника (`existingWorkouts` / `existingCardio`)
 *    пропускаются со счётчиками.
 *
 * Формы ответов Speediance (finishedReps/setList/pointDataList, правила side-массивов и
 * kind_of) сверены с MIT-тестами `labatt/speediance-mcp` (commit 8956b013..., MIT,
 * Copyright (c) 2025 hbui3, Copyright (c) 2026 labatt) — только как описание формата,
 * без переноса Python-кода.
 */
import type { StrengthLogEntry, WorkoutLog } from '../core/types';
import type { CardioLogEntry, CardioSport } from './lms/cardio-diary.engine';
import { sanitizeCardioSport } from './lms/cardio-diary.engine';
import { KG_PER_LB } from '../core/profile-units';
import { isIsoDate } from '../core/local-date';
import { EXERCISE_CATALOG } from '../core/exercise-catalog';
import { resolveExerciseAlias } from './exercise-aliases';
import { EXERCISE_NAME_RU } from './exercise-name-translate';
import { epley1RM } from './e1rm';
import { getISOWeekNumber, workoutContentSignature } from './workout-logger.engine';

type Obj = Record<string, unknown>;
type PrimitiveId = string | number;
type WeightUnit = 'kg' | 'lb' | 'unknown';

export const SPEEDIANCE_PROVENANCE = 'speediance' as const;
export const SPEEDIANCE_IMPORT_FORMAT = 'speediance' as const;

export type SpeedianceExerciseKind = 'reps' | 'timed' | 'level';

/** Подход силового упражнения + поля Speediance, которым нет места в базовом типе. */
export type SpeedianceStrengthSet = StrengthLogEntry['sets'][number] & {
  /** Заметка подхода из исходника (`timed 45s`, `level 12`, `side left`). */
  notes?: string;
  /** Секунды подхода из исходника (`time`: TUT или длительность удержания). */
  seconds?: number;
  /** Уровень нагрузки (Vita / `level`). */
  level?: number;
  /** Сторона одностороннего подхода: 1 — левая, 2 — правая (Speediance `leftRight`). */
  side?: 1 | 2;
  /** Пиковый пульс подхода (0 в исходнике = нет часов → не пишем). */
  maxHeartRate?: number;
};

export type SpeedianceStrengthEntry = Omit<StrengthLogEntry, 'sets'> & {
  sets: SpeedianceStrengthSet[];
  /** Группа/библиотека Speediance (`actionLibraryGroupId` / `groupId`). */
  sourceGroupId?: PrimitiveId;
  /** Тип подхода: повторы / время / уровень (Vita). */
  kind?: SpeedianceExerciseKind;
};

export type SpeedianceWorkoutLog = Omit<WorkoutLog, 'exercises'> & {
  exercises: SpeedianceStrengthEntry[];
  /** Внешний id записи Speediance (если был в JSON). */
  trainingId?: string;
  /** Единица веса исходника для этой записи (unknown — значения записаны как есть). */
  weightUnit?: WeightUnit;
};

export interface SpeedianceCardioBlock {
  block?: number;
  startSec?: number;
  endSec?: number;
  seconds?: number;
  workSec?: number;
  restSec?: number;
  distanceM?: number;
  avgHr?: number;
  avgPowerWatts?: number;
  maxPowerWatts?: number;
  avgStrokeRate?: number;
  maxStrokeRate?: number;
  pace500?: number;
  bestPace500?: number;
  targetStrokeRate?: string;
  targetResistance?: string;
  inTargetPercent?: number;
  /** Блок реально выполнен (были рабочие сэмплы/секунды). */
  done?: boolean;
}

export type SpeedianceCardioEntry = CardioLogEntry & {
  trainingId?: string;
  provenanceSource?: typeof SPEEDIANCE_PROVENANCE;
  /** Интервалы/блоки из `blocks` / `pointDataList` / интервальных строк. */
  blocks?: SpeedianceCardioBlock[];
};

export interface SpeedianceUnmatchedExercise {
  workoutId: string;
  trainingId?: string;
  date: string;
  /** Исходное имя упражнения Speediance. */
  name: string;
  /** Дубликат `name` для единообразия с полями дневника. */
  exerciseName: string;
  normalizedName: string;
  groupId?: PrimitiveId;
  kind: SpeedianceExerciseKind;
  /** Число выполненных подходов. */
  sets: number;
  topWeight?: number;
  totalVolume: number;
  reason: string;
}

export interface SpeedianceImportStats {
  /** Всего записей в исходном массиве. */
  records: number;
  workouts: number;
  cardio: number;
  exercises: number;
  sets: number;
  skippedSets: number;
  skippedRecords: number;
  unmatchedExercises: number;
  duplicates: number;
  /** Дубли внутри самого JSON. */
  duplicateRecords: number;
  /** Тренировки, уже существующие в дневнике (`existingWorkouts`). */
  duplicateWorkouts: number;
  /** Кардио, уже существующее в дневнике (`existingCardio`). */
  duplicateCardio: number;
  rirMissingSets: number;
  rirFromRpeSets: number;
  timedSets: number;
  levelSets: number;
  sideSets: number;
  convertedFromLbSets: number;
  weightUnit: WeightUnit;
}

export interface SpeedianceImportResult {
  format: typeof SPEEDIANCE_IMPORT_FORMAT;
  workouts: SpeedianceWorkoutLog[];
  cardio: SpeedianceCardioEntry[];
  unmatched: SpeedianceUnmatchedExercise[];
  /** Уникальные имена несопоставленных упражнений (порядок появления). */
  unknownExercises: string[];
  errors: string[];
  warnings: string[];
  stats: SpeedianceImportStats;
}

export interface SpeedianceParseOptions {
  /** Уже существующие тренировки дневника — для дедупликации. */
  existingWorkouts?: WorkoutLog[];
  /** Уже существующее кардио дневника — для дедупликации. */
  existingCardio?: CardioLogEntry[];
  /**
   * Единица веса исходника, если в JSON её нет: `'auto'` (по умолчанию) — искать строковую
   * единицу в JSON, иначе «unknown» (не конвертировать молча); `'kg'`/`'lb'` — явно задать.
   */
  weightUnit?: 'auto' | 'kg' | 'lb';
}

export interface SpeedianceDiarySnapshot {
  workouts?: WorkoutLog[];
  cardio?: CardioLogEntry[];
}

export interface SpeedianceDiaryImportResult extends SpeedianceImportResult {
  /** Существующие тренировки + новые (без дублей). */
  mergedWorkouts: WorkoutLog[];
  /** Существующее кардио + новое (без дублей). */
  mergedCardio: CardioLogEntry[];
}

export interface SpeedianceResolvedExercise {
  id: string;
  name: string;
  isCompound: boolean;
}

// ═══════════════════════════════════════════════════════════════════════════
// Примитивы
// ═══════════════════════════════════════════════════════════════════════════

function isObj(v: unknown): v is Obj {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clampNum(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function numOf(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string') {
    const s = v.trim().replace(',', '.');
    if (!s || s === 'null' || s === 'undefined') return undefined;
    const n = Number(s);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function strOf(v: unknown): string | undefined {
  if (typeof v === 'string') {
    const s = v.trim();
    return s ? s : undefined;
  }
  return undefined;
}

function idOf(v: unknown): PrimitiveId | undefined {
  if (typeof v === 'string') return v.trim() ? v.trim() : undefined;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return undefined;
}

function positiveNum(v: unknown): number | undefined {
  const n = numOf(v);
  return n !== undefined && n > 0 ? n : undefined;
}

function nonNegNum(v: unknown): number | undefined {
  const n = numOf(v);
  return n !== undefined && n >= 0 ? n : undefined;
}

function readString(o: Obj, keys: readonly string[]): string | undefined {
  for (const k of keys) {
    const s = strOf(o[k]);
    if (s !== undefined) return s;
  }
  return undefined;
}

function readPositive(o: Obj, keys: readonly string[]): number | undefined {
  for (const k of keys) {
    const n = positiveNum(o[k]);
    if (n !== undefined) return n;
  }
  return undefined;
}

function readNonNeg(o: Obj, keys: readonly string[]): number | undefined {
  for (const k of keys) {
    const n = nonNegNum(o[k]);
    if (n !== undefined) return n;
  }
  return undefined;
}

function pick<T>(sources: Obj[], reader: (o: Obj) => T | undefined): T | undefined {
  for (const source of sources) {
    try {
      const value = reader(source);
      if (value !== undefined) return value;
    } catch {
      /* неожиданное поле — пропускаем источник */
    }
  }
  return undefined;
}

function pickPositive(sources: Obj[], keys: readonly string[]): number | undefined {
  return pick(sources, (o) => readPositive(o, keys));
}

function pickString(sources: Obj[], keys: readonly string[]): string | undefined {
  return pick(sources, (o) => readString(o, keys));
}

/** Детерминированный FNV-1a (8 hex) — не зависит от времени и случайности. */
function hashHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function normalizeName(name: unknown): string {
  return String(name ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/['’`]/g, '')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyName(name: string): string {
  const slug = normalizeName(name)
    .replace(/[^a-zа-я0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'exercise';
}

// ═══════════════════════════════════════════════════════════════════════════
// Даты и длительности
// ═══════════════════════════════════════════════════════════════════════════

const DATE_KEYS = [
  'startTime',
  'start_time',
  'date',
  'startDate',
  'start_date',
  'beginTime',
  'begin_time',
  'endTime',
  'end_time',
] as const;

/** Дата → локальный ISO `YYYY-MM-DD` (строки режутся без пересчёта в UTC). */
function parseDateLike(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // epoch: секунды/мс; для чисел используем UTC-дату (локальный пояс источника неизвестен)
    const ms = Math.abs(raw) > 1e11 ? raw : raw * 1000;
    const d = new Date(ms);
    if (!Number.isFinite(d.getTime())) return null;
    const iso = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    return isIsoDate(iso) ? iso : null;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) {
    const iso = `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;
    return isIsoDate(iso) ? iso : null;
  }
  m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(s);
  if (m) {
    const iso = `${m[3]}-${pad2(Number(m[2]))}-${pad2(Number(m[1]))}`;
    return isIsoDate(iso) ? iso : null;
  }
  return null;
}

function dateOf(sources: Obj[]): string | null {
  const raw = pick(sources, (o) => {
    for (const k of DATE_KEYS) {
      if (o[k] !== undefined) return o[k];
    }
    return undefined;
  });
  return parseDateLike(raw);
}

/** Силовая длительность в минутах (0 — если в исходнике не указана). */
function durationMinFromSources(sources: Obj[]): number {
  const min = pickPositive(sources, ['durationMin', 'durationMinutes', 'duration_min', 'duration_minutes']);
  if (min !== undefined) return Math.max(0, Math.round(min));
  const sec = pickPositive(sources, [
    'durationSec',
    'durationSeconds',
    'duration_sec',
    'duration_seconds',
    'trainingTime',
    'training_time',
  ]);
  if (sec !== undefined) return Math.max(0, Math.round(sec / 60));
  const dur = pickPositive(sources, ['duration']);
  if (dur !== undefined) return Math.max(0, dur > 300 ? Math.round(dur / 60) : Math.round(dur));
  return 0;
}

/** Кардио-длительность в секундах (Speediance `trainingTime` — секунды). */
function durationSecFromSources(sources: Obj[]): number | undefined {
  const sec = pickPositive(sources, [
    'durationSec',
    'durationSeconds',
    'duration_sec',
    'duration_seconds',
    'trainingTime',
    'training_time',
  ]);
  if (sec !== undefined) return sec;
  const min = pickPositive(sources, ['durationMin', 'durationMinutes', 'duration_min', 'duration_minutes']);
  if (min !== undefined) return min * 60;
  const dur = pickPositive(sources, ['duration']);
  if (dur !== undefined) return dur > 300 ? dur : dur * 60;
  return undefined;
}

// ═══════════════════════════════════════════════════════════════════════════
// Единицы веса
// ═══════════════════════════════════════════════════════════════════════════

function unitFromValue(v: unknown): 'kg' | 'lb' | null {
  // Числовые коды (например, Speediance profile.weightUnit: 0/1) не угадываем.
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (!s) return null;
  if (/(?:^|[^a-z])(?:lb|lbs|pound|pounds)(?:[^a-z]|$)/i.test(s) || /фунт/i.test(s)) return 'lb';
  if (/(?:^|[^a-z])(?:kg|kgs|kilogram|kilograms)(?:[^a-z]|$)/i.test(s) || /кг|килограмм/i.test(s)) return 'kg';
  return null;
}

const WEIGHT_UNIT_KEYS = ['weightUnit', 'weight_unit', 'weightUnits', 'weight_units', 'unit', 'units'] as const;

function detectWeightUnit(sources: Obj[], override: 'auto' | 'kg' | 'lb' | undefined): WeightUnit {
  if (override === 'kg' || override === 'lb') return override;
  for (const source of sources) {
    for (const key of WEIGHT_UNIT_KEYS) {
      const unit = unitFromValue(source[key]);
      if (unit) return unit;
    }
  }
  return 'unknown';
}

// ═══════════════════════════════════════════════════════════════════════════
// Резолвер имён упражнений → каталог
// ═══════════════════════════════════════════════════════════════════════════

const CATALOG_BY_ID = new Map<string, SpeedianceResolvedExercise>();
const CATALOG_BY_NAME = new Map<string, SpeedianceResolvedExercise>();

for (const ex of EXERCISE_CATALOG as Array<{ id?: string; name?: string; type?: string }>) {
  if (!ex?.id || !ex?.name) continue;
  // keep-first, как в каноническом каталоге приложения
  let entry = CATALOG_BY_ID.get(ex.id);
  if (!entry) {
    entry = { id: ex.id, name: ex.name, isCompound: ex.type === 'compound' };
    CATALOG_BY_ID.set(entry.id, entry);
  }
  const norm = normalizeName(entry.name);
  if (norm && !CATALOG_BY_NAME.has(norm)) CATALOG_BY_NAME.set(norm, entry);
}

/** Английские имена из словаря приложения → русские (для точного поиска по каталогу). */
const RU_BY_EN_NAME = new Map<string, string>();
for (const [en, ru] of Object.entries(EXERCISE_NAME_RU)) {
  const key = normalizeName(en);
  if (key && !RU_BY_EN_NAME.has(key)) RU_BY_EN_NAME.set(key, ru);
}

/**
 * Частые английские имена Speediance-библиотеки → id нашего каталога.
 * Только однозначные соответствия; всё остальное честно уходит в `unmatched`.
 */
const SPEEDIANCE_NAME_ALIASES: Record<string, string> = {
  'barbell bent over row': 'row_bar',
  'bent over row': 'row_bar',
  'barbell row': 'row_bar',
  'seated barbell row': 'seated_row',
  'seated cable row': 'seated_row',
  'cable row': 'seated_row',
  'single arm cable row': 'row_cable_single',
  'lat pulldown': 'pulldown',
  'seated barbell lat pulldown': 'pulldown',
  'cable fly': 'cable_fly',
  'cable flye': 'cable_fly',
  'pec deck fly': 'pec_deck',
  'standing barbell biceps curl': 'curl_bar',
  'standing barbell curl': 'curl_bar',
  'standing dumbbell curl': 'curl_db',
  'dumbbell curl': 'curl_db',
  'barbell curl': 'curl_bar',
  'dumbbell bench press': 'bench_db',
  'barbell bench press': 'bench_bar',
  'incline bench press': 'incline_bar',
  'incline dumbbell press': 'incline_db',
  'barbell squat': 'squat',
  'back squat': 'squat',
  squat: 'squat',
  'barbell deadlift': 'deadlift',
  'romanian deadlift': 'rdl',
  'overhead press': 'ohp',
  'leg press': 'leg_press',
  'leg extension': 'leg_ext',
  'leg curl': 'leg_curl',
  'lateral raise': 'lateral_raise',
  'face pull': 'face_pull',
  'hip thrust': 'hip_thrust',
  plank: 'plank',
  't bar row': 'row_tbar',
  'pull up': 'pullup',
  pullup: 'pullup',
  'preacher curl': 'preacher_curl',
  'hammer curl': 'hammer_curl',
  'skull crusher': 'skullcrusher',
  'tricep pushdown': 'tricep_cable',
};

/** Canonical id из `exercise-aliases.ts`, которых нет среди id каталога (keep-first). */
const ALIAS_ID_TO_CATALOG: Record<string, string> = {
  pull_up: 'pullup',
  dumbbell_fly: 'fly_db',
  dips: 'dips_chest',
  bicep_curl: 'curl_bar',
  tricep_pushdown: 'tricep_cable',
  skull_crusher: 'skullcrusher',
  front_raise: 'front_raise_db',
  shrug: 'shrug_bar',
  bulgarian_squat: 'bulgarian_split',
  hip_adduction: 'adductor',
  hip_abduction: 'abductor',
  hanging_leg_raise: 'hanging_leg',
  chest_dip: 'dips_chest',
  incline_curl: 'incline_db_curl',
  concentration_curl: 'curl_concentration',
  tricep_overhead: 'overhead_tricep_ext',
  barbell_row_underhand: 'row_bar',
  chest_press_machine: 'machine_chest_press',
  reverse_fly: 'rear_delt_fly',
  t_bar_row: 'row_tbar',
  chest_fly_machine: 'machine_fly',
  smith_machine_squat: 'squat_smith',
  smith_machine_bench: 'bench_smith',
  preacher_machine: 'preacher_curl',
  lat_pulldown_close: 'pulldown',
  lat_pulldown_wide: 'pulldown_wide',
  cable_pullover: 'cable_pullover_rope',
  barbell_pullover: 'pullover_bar',
};

function resolveAliasToCatalog(rawName: string): SpeedianceResolvedExercise | null {
  for (const candidate of [rawName.trim(), normalizeName(rawName)]) {
    if (!candidate) continue;
    const aliasId = resolveExerciseAlias(candidate);
    if (!aliasId) continue;
    const direct = CATALOG_BY_ID.get(aliasId);
    if (direct) return direct;
    const bridgedId = ALIAS_ID_TO_CATALOG[aliasId];
    const bridged = bridgedId ? CATALOG_BY_ID.get(bridgedId) : undefined;
    if (bridged) return bridged;
    // Алиас знает упражнение, но в каталоге его id нет — оставляем канонический id.
    return { id: aliasId, name: rawName.trim(), isCompound: false };
  }
  return null;
}

function resolveExercise(rawName: string): SpeedianceResolvedExercise | null {
  const trimmed = String(rawName ?? '').trim();
  if (!trimmed) return null;
  const norm = normalizeName(trimmed);
  const byId = CATALOG_BY_ID.get(trimmed);
  if (byId) return byId;
  const byName = CATALOG_BY_NAME.get(norm);
  if (byName) return byName;
  const curatedId = SPEEDIANCE_NAME_ALIASES[norm];
  if (curatedId) {
    const curated = CATALOG_BY_ID.get(curatedId);
    if (curated) return curated;
  }
  const alias = resolveAliasToCatalog(trimmed);
  if (alias) return alias;
  const ru = RU_BY_EN_NAME.get(norm);
  if (ru) {
    const ruNorm = normalizeName(ru);
    const ruEntry = CATALOG_BY_NAME.get(ruNorm) ?? CATALOG_BY_ID.get(ru.trim());
    if (ruEntry) return ruEntry;
    const ruAlias = resolveAliasToCatalog(ru);
    if (ruAlias) return ruAlias;
  }
  return null;
}

/** Сопоставить имя упражнения Speediance/JSON с каталогом (чистая функция, без сети). */
export function resolveSpeedianceExerciseName(rawName: string): SpeedianceResolvedExercise | null {
  return resolveExercise(rawName);
}

// ═══════════════════════════════════════════════════════════════════════════
// Извлечение записи: обёртки, действия, подходы
// ═══════════════════════════════════════════════════════════════════════════

const NESTED_SUMMARY_KEYS = [
  'summary',
  'session',
  'workout',
  'info',
  'record',
  'history',
  'data',
  'detail',
  'details',
] as const;

/** Запись + вложенные объекты-обёртки (без массивов), в порядке приоритета. */
function summarySources(raw: Obj): Obj[] {
  const out: Obj[] = [raw];
  const seen = new Set<Obj>([raw]);
  const visit = (obj: Obj, depth: number) => {
    if (depth >= 3) return;
    for (const key of NESTED_SUMMARY_KEYS) {
      const v = obj[key];
      if (isObj(v) && !seen.has(v)) {
        seen.add(v);
        out.push(v);
        visit(v, depth + 1);
      }
    }
  };
  visit(raw, 0);
  return out;
}

const ACTION_SET_KEYS = ['sets', 'finishedReps', 'setList'] as const;
const ACTION_ARRAY_KEYS = ['exercises', 'exerciseList', 'actionList', 'actions'] as const;

function actionNameOf(action: Obj): string | undefined {
  const direct = readString(action, ['actionLibraryName', 'exerciseName', 'actionName', 'name', 'title']);
  if (direct) return direct;
  for (const key of ['exercise', 'actionLibrary', 'action']) {
    const nested = action[key];
    if (isObj(nested)) {
      const name = readString(nested, ['name', 'title', 'actionLibraryName']);
      if (name) return name;
    }
  }
  return undefined;
}

function actionGroupIdOf(action: Obj): PrimitiveId | undefined {
  for (const key of ['actionLibraryGroupId', 'actionLibraryGroupID', 'groupId', 'group_id', 'actionLibraryId', 'id']) {
    const id = idOf(action[key]);
    if (id !== undefined) return id;
  }
  return undefined;
}

type ActionSetsSource = 'sets' | 'finishedReps' | 'setList';

function setsSourceOfAction(action: Obj): { source: ActionSetsSource; rows: unknown[] } {
  if (Array.isArray(action.sets)) return { source: 'sets', rows: action.sets };
  if (Array.isArray(action.finishedReps)) return { source: 'finishedReps', rows: action.finishedReps };
  if (Array.isArray(action.setList)) return { source: 'setList', rows: action.setList };
  return { source: 'sets', rows: [] };
}

/** Собрать действия из записи и вложенных объектов/массивов (`detail[]`, `data`, ...). */
function collectActions(raw: Obj): Obj[] {
  const actions: Obj[] = [];
  const seenActions = new Set<Obj>();
  const seenArrays = new Set<unknown[]>();
  const seenObjects = new Set<Obj>();
  const addAction = (a: Obj) => {
    if (!seenActions.has(a)) {
      seenActions.add(a);
      actions.push(a);
    }
  };
  const addActionArray = (arr: unknown[]) => {
    if (seenArrays.has(arr)) return;
    seenArrays.add(arr);
    for (const item of arr) if (isObj(item)) addAction(item);
  };
  const isActionObject = (o: Obj): boolean => {
    const hasRows = ACTION_SET_KEYS.some((k) => Array.isArray(o[k]));
    if (!hasRows) return false;
    if (actionNameOf(o) !== undefined) return true;
    // Безымянное действие с подходами (MIT-пример {"completionMethod":1,"finishedReps":[]})
    // отличается от контейнера: у контейнера элементы `finishedReps` сами похожи на действия.
    if (Array.isArray(o.finishedReps)) {
      const first = o.finishedReps.find(isObj);
      if (
        first &&
        (Array.isArray(first.finishedReps) || Array.isArray(first.setList) || actionNameOf(first) !== undefined)
      ) {
        return false;
      }
    }
    return true;
  };

  const visit = (obj: Obj, depth: number) => {
    if (seenObjects.has(obj) || depth > 3) return;
    seenObjects.add(obj);
    if (isActionObject(obj)) {
      addAction(obj);
      return;
    }
    for (const key of ACTION_ARRAY_KEYS) {
      const v = obj[key];
      if (Array.isArray(v)) addActionArray(v);
    }
    for (const key of ['detail', 'details', 'data', 'items', 'finishedReps'] as const) {
      const v = obj[key];
      if (Array.isArray(v)) {
        const objs = v.filter(isObj);
        if (key === 'finishedReps') {
          const looksLikeActions = objs.some(
            (it) => Array.isArray(it.finishedReps) || Array.isArray(it.setList) || actionNameOf(it) !== undefined,
          );
          if (looksLikeActions) addActionArray(v);
        } else if (objs.some((it) => isActionObject(it))) {
          addActionArray(v);
        } else {
          for (const item of objs) visit(item, depth + 1);
        }
      } else if (isObj(v)) {
        visit(v, depth + 1);
      }
    }
  };
  visit(raw, 0);
  return actions;
}

// ── Подходы ───────────────────────────────────────────────────────────────

interface ParsedRawSet {
  kind: SpeedianceExerciseKind;
  skipped: boolean;
  weight: number | null;
  reps: number;
  seconds: number | null;
  level: number | null;
  side: 1 | 2 | null;
  targetReps: number | null;
  maxHeartRate: number | null;
  rir: number | null;
  rpe: number | null;
  distanceM: number | null;
  pace: number | null;
  spm: number | null;
}

interface RawSetFields {
  done: number | null;
  weight: number | null;
  seconds: number | null;
  level: number | null;
  side: 1 | 2 | null;
  targetReps: number | null;
  maxHeartRate: number | null;
  rir: number | null;
  rpe: number | null;
  distanceM: number | null;
  pace: number | null;
  spm: number | null;
  skippedFlag: boolean;
  kindHint: SpeedianceExerciseKind | null;
}

/** Строковый/массивный список чисел (Speediance `weights`, `leftWeights`, `level`). */
function nums(value: unknown): number[] {
  if (Array.isArray(value)) {
    const out: number[] = [];
    for (const part of value) {
      const n = numOf(part);
      if (n !== undefined) out.push(n);
    }
    return out;
  }
  if (typeof value === 'string') {
    const out: number[] = [];
    for (const part of value.split(',')) {
      const n = numOf(part);
      if (n !== undefined) out.push(n);
    }
    return out;
  }
  const n = numOf(value);
  return n !== undefined ? [n] : [];
}

function parseSide(v: unknown): 1 | 2 | null {
  const n = numOf(v);
  if (n === 1 || n === 2) return n === 1 ? 1 : 2;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'left' || s === 'l' || s === 'левая' || s === 'лево' || s === 'л') return 1;
    if (s === 'right' || s === 'r' || s === 'правая' || s === 'право' || s === 'п') return 2;
  }
  return null;
}

function parseMaxLevel(v: unknown): number | null {
  const list = nums(v);
  if (list.length === 0) return null;
  return Math.max(0, Math.round(Math.max(...list)));
}

function validRir(v: unknown): number | null {
  const n = numOf(v);
  return n !== undefined && n >= 0 && n <= 10 ? round2(n) : null;
}

function validRpe(v: unknown): number | null {
  const n = numOf(v);
  return n !== undefined && n > 0 && n <= 10 ? round2(n) : null;
}

/**
 * Нагрузка подхода из `trainingInfoDetail`:
 *  • закреплённая сторона (1/2) — только её массив;
 *  • оба массива кабелей заполнены — max(left) + max(right) (не zip: массивы разной длины);
 *  • иначе fallback: weights[] / скаляр weight.
 */
function loadFromDetail(detail: Obj | undefined, side: 1 | 2 | null): number | null {
  if (!detail) return null;
  const left = nums(detail.leftWeights ?? detail.left_weights ?? detail.leftWeight ?? detail.left);
  const right = nums(detail.rightWeights ?? detail.right_weights ?? detail.rightWeight ?? detail.right);
  if (side === 1 && left.length > 0) return round1(Math.max(...left));
  if (side === 2 && right.length > 0) return round1(Math.max(...right));
  if (left.length > 0 && right.length > 0) return round1(Math.max(...left) + Math.max(...right));
  if (left.length > 0 || right.length > 0) return round1(Math.max(...(left.length > 0 ? left : right)));
  const scalar = readNonNeg(detail, ['weight', 'weightKg', 'weight_kg', 'load']);
  if (scalar !== undefined) return round1(scalar);
  const weights = nums(detail.weights ?? detail.weightsKg ?? detail.weight_list);
  if (weights.length > 0) return round1(Math.max(...weights));
  return null;
}

function finishRawSet(f: RawSetFields): ParsedRawSet {
  let kind = f.kindHint;
  if (!kind) {
    if (f.level !== null && (f.done === null || f.done <= 0)) kind = 'level';
    else if ((f.done === null || f.done <= 0) && f.seconds !== null && f.seconds > 0) kind = 'timed';
    else kind = 'reps';
  }
  const skipped =
    f.skippedFlag ||
    (kind === 'timed'
      ? f.seconds === null || f.seconds <= 0
      : kind === 'level'
        ? (f.done === null || f.done <= 0) && (f.seconds === null || f.seconds <= 0)
        : f.done === null || f.done <= 0);
  const reps = kind === 'timed' ? 0 : Math.max(0, Math.round(f.done ?? 0));
  return {
    kind,
    skipped,
    weight: f.weight,
    reps,
    seconds: f.seconds,
    level: f.level,
    side: f.side,
    targetReps: f.targetReps,
    maxHeartRate: f.maxHeartRate,
    rir: f.rir,
    rpe: f.rpe,
    distanceM: f.distanceM,
    pace: f.pace,
    spm: f.spm,
  };
}

function kindFromAction(action: Obj): SpeedianceExerciseKind | null {
  const method = numOf(action.completionMethod ?? action.completion_method);
  const stat = numOf(action.dataStatType ?? action.data_stat_type);
  if (method === 5 || stat === 6) return 'level';
  if (method === 0 || method === 2) return 'timed';
  if (method !== undefined) return 'reps';
  return null;
}

/** Строка `finishedReps` (списки/курсы/AI/freeTrainingDetail). */
function parseFinishedRepRow(row: Obj, kindHint: SpeedianceExerciseKind | null): ParsedRawSet {
  const detail = isObj(row.trainingInfoDetail) ? row.trainingInfoDetail : isObj(row.detail) ? row.detail : undefined;
  const done = numOf(row.finishedCount ?? row.reps ?? row.repetitions ?? row.count);
  const target = numOf(row.targetCount ?? row.targetReps);
  const seconds = numOf(row.time ?? row.seconds ?? row.durationSec ?? row.duration_sec);
  const side = parseSide(
    row.leftRight ?? row.left_right ?? row.side ?? detail?.leftRight ?? detail?.left_right ?? detail?.side,
  );
  const mhrRaw = numOf(row.maxHeartRate ?? row.max_hr ?? row.heartRate);
  const level = parseMaxLevel(row.level ?? detail?.level);
  const rir = validRir(row.rir ?? detail?.rir);
  const rpe = validRpe(row.rpe ?? detail?.rpe ?? row.RPE);
  const distanceM = positiveNum(row.distance ?? row.distanceM ?? row.distance_m ?? detail?.distance);
  const pace = positiveNum(row.pace ?? detail?.pace);
  const spm = positiveNum(row.spm ?? row.strokeRate ?? detail?.spm);
  const weight =
    loadFromDetail(detail, side) ?? nonNegNum(row.weight ?? row.weightKg ?? row.weight_kg ?? row.load) ?? null;
  const skippedFlag = row.skipped === true || row.completed === false || row.done === false || row.isSkipped === true;
  return finishRawSet({
    done: done ?? null,
    weight,
    seconds: seconds ?? null,
    level,
    side,
    targetReps: target !== undefined && target > 0 ? Math.round(target) : null,
    maxHeartRate: mhrRaw !== undefined && mhrRaw > 0 ? Math.round(mhrRaw) : null,
    rir,
    rpe,
    distanceM: distanceM ?? null,
    pace: pace ?? null,
    spm: spm ?? null,
    skippedFlag,
    kindHint,
  });
}

/** Строка `setList` (freeTraining: `summary` + `rawRepList`). */
function parseSetListRow(row: Obj, kindHint: SpeedianceExerciseKind | null): ParsedRawSet {
  const summary = isObj(row.summary) ? row.summary : row;
  const done = numOf(summary.finishedCount ?? summary.reps ?? row.finishedCount ?? row.reps);
  const weightRaw = nonNegNum(
    summary.weight ?? summary.weightKg ?? summary.weight_kg ?? summary.load ?? row.weight ?? row.weightKg,
  );
  const seconds = numOf(summary.time ?? summary.seconds ?? summary.durationSec ?? row.time);
  const side = parseSide(
    summary.leftRight ?? summary.left_right ?? summary.side ?? row.leftRight ?? row.left_right ?? row.side,
  );
  const mhrRaw = numOf(summary.maxHeartRate ?? summary.max_hr ?? row.maxHeartRate);
  const level = parseMaxLevel(summary.level ?? row.level);
  const rir = validRir(summary.rir ?? row.rir);
  const rpe = validRpe(summary.rpe ?? row.rpe);
  const target = numOf(summary.targetCount ?? summary.targetReps ?? row.targetCount);
  const distanceM = positiveNum(summary.distance ?? row.distance);
  const pace = positiveNum(summary.pace ?? row.pace);
  const spm = positiveNum(summary.spm ?? summary.strokeRate ?? row.spm);
  const skippedFlag =
    summary.skipped === true || row.skipped === true || row.completed === false || summary.completed === false;
  return finishRawSet({
    done: done ?? null,
    weight: weightRaw ?? null,
    seconds: seconds ?? null,
    level,
    side,
    targetReps: target !== undefined && target > 0 ? Math.round(target) : null,
    maxHeartRate: mhrRaw !== undefined && mhrRaw > 0 ? Math.round(mhrRaw) : null,
    rir,
    rpe,
    distanceM: distanceM ?? null,
    pace: pace ?? null,
    spm: spm ?? null,
    skippedFlag,
    kindHint,
  });
}

/** Обычный подход (`sets: [{ weight, reps, ... }]`). */
function parseGenericSetRow(row: Obj, kindHint: SpeedianceExerciseKind | null): ParsedRawSet {
  const done = numOf(row.reps ?? row.repetitions ?? row.rep ?? row.count ?? row.finishedCount ?? row.finishedReps);
  const weight = nonNegNum(row.weight ?? row.weightKg ?? row.weight_kg ?? row.kg ?? row.load);
  const seconds = numOf(row.time ?? row.seconds ?? row.durationSec ?? row.duration_sec ?? row.holdSec ?? row.hold_sec);
  const level = parseMaxLevel(row.level ?? row.resistanceLevel ?? row.resistance_level);
  const side = parseSide(row.side ?? row.leftRight ?? row.left_right);
  const target = numOf(row.targetReps ?? row.targetCount ?? row.plannedReps);
  const mhrRaw = numOf(row.maxHeartRate ?? row.max_hr ?? row.heartRate);
  const rir = validRir(row.rir ?? row.RIR);
  const rpe = validRpe(row.rpe ?? row.RPE);
  const skippedFlag = row.skipped === true || row.completed === false || row.done === false || row.isSkipped === true;
  return finishRawSet({
    done: done ?? null,
    weight: weight ?? null,
    seconds: seconds ?? null,
    level,
    side,
    targetReps: target !== undefined && target > 0 ? Math.round(target) : null,
    maxHeartRate: mhrRaw !== undefined && mhrRaw > 0 ? Math.round(mhrRaw) : null,
    rir,
    rpe,
    distanceM: positiveNum(row.distance ?? row.distanceM ?? row.distance_m) ?? null,
    pace: positiveNum(row.pace) ?? null,
    spm: positiveNum(row.spm ?? row.strokeRate) ?? null,
    skippedFlag,
    kindHint,
  });
}

interface ParsedRawAction {
  name: string;
  groupId?: PrimitiveId;
  kind: SpeedianceExerciseKind | null;
  sets: ParsedRawSet[];
}

function extractAction(action: Obj): ParsedRawAction {
  const name = actionNameOf(action) ?? 'Упражнение без названия';
  const groupId = actionGroupIdOf(action);
  const kind = kindFromAction(action);
  const { source, rows } = setsSourceOfAction(action);
  const sets: ParsedRawSet[] = [];
  for (const rawRow of rows) {
    if (!isObj(rawRow)) continue;
    let parsed: ParsedRawSet;
    if (source === 'setList' || isObj(rawRow.summary)) parsed = parseSetListRow(rawRow, kind);
    else if (
      source === 'finishedReps' ||
      rawRow.trainingInfoDetail !== undefined ||
      rawRow.finishedCount !== undefined ||
      rawRow.targetCount !== undefined
    ) {
      parsed = parseFinishedRepRow(rawRow, kind);
    } else {
      parsed = parseGenericSetRow(rawRow, kind);
    }
    sets.push(parsed);
  }
  return { name, groupId, kind, sets };
}

// ═══════════════════════════════════════════════════════════════════════════
// Кардио/гребля: блоки, интервалы, поля
// ═══════════════════════════════════════════════════════════════════════════

function findArrayInSources(sources: Obj[], keys: readonly string[]): unknown[] | undefined {
  for (const source of sources) {
    for (const key of keys) {
      const v = source[key];
      if (Array.isArray(v) && v.length > 0) return v;
    }
  }
  return undefined;
}

function formatRange(v: unknown, minRaw?: unknown, maxRaw?: unknown): string | undefined {
  if (typeof v === 'string' && v.trim()) return v.trim();
  const single = numOf(v);
  if (single !== undefined) return String(single);
  const min = numOf(minRaw);
  const max = numOf(maxRaw);
  if (min !== undefined && max !== undefined) return `${Math.round(min)}-${Math.round(max)}`;
  return undefined;
}

function normalizeCardioBlock(raw: Obj, index: number): SpeedianceCardioBlock | null {
  const startSec = nonNegNum(raw.startSec ?? raw.start_sec ?? raw.start);
  const endSec = nonNegNum(raw.endSec ?? raw.end_sec ?? raw.end);
  const secondsRaw = positiveNum(raw.seconds ?? raw.durationSec ?? raw.duration_seconds ?? raw.duration ?? raw.time);
  const seconds =
    secondsRaw ?? (startSec !== undefined && endSec !== undefined && endSec > startSec ? endSec - startSec : undefined);
  const workSec = positiveNum(raw.workSec ?? raw.workingSec ?? raw.working_sec ?? raw.work_sec ?? raw.workSeconds);
  const restSec = positiveNum(raw.restSec ?? raw.rest_sec ?? raw.restSeconds ?? raw.rest_seconds);
  const avgPowerRaw = readNonNeg(raw, [
    'avgPowerWatts',
    'avg_power_watts',
    'avgWatts',
    'avg_watts',
    'avgPower',
    'avg_power',
    'averagePower',
    'power',
    'watts',
  ]);
  const avgPowerWatts = avgPowerRaw !== undefined ? Math.round(clampNum(avgPowerRaw, 0, 1000)) : undefined;
  const maxPowerWatts = positiveNum(raw.maxPowerWatts ?? raw.max_power_watts ?? raw.maxWatts ?? raw.maxPower);
  const avgHrRaw = readNonNeg(raw, [
    'avgHr',
    'avgHR',
    'avg_hr',
    'avgHeartRate',
    'avg_heart_rate',
    'averageHeartRate',
    'average_heart_rate',
  ]);
  const avgHr = avgHrRaw !== undefined && avgHrRaw >= 20 && avgHrRaw <= 260 ? Math.round(avgHrRaw) : undefined;
  const distanceKmRaw = positiveNum(raw.distanceKm ?? raw.distance_km);
  const distanceM =
    distanceKmRaw !== undefined
      ? distanceKmRaw * 1000
      : (positiveNum(raw.distanceM ?? raw.distance_m ?? raw.distanceMeters ?? raw.distance_meters) ??
        (() => {
          const bare = positiveNum(raw.distance);
          return bare !== undefined && bare >= 100 ? bare : undefined;
        })());
  const avgStrokeRate = positiveNum(raw.avgStrokeRate ?? raw.avg_stroke_rate ?? raw.strokeRate ?? raw.spm);
  const maxStrokeRate = positiveNum(raw.maxStrokeRate ?? raw.max_stroke_rate);
  const pace500 = positiveNum(raw.pace500 ?? raw.avgPace500 ?? raw.avg_pace500 ?? raw.pace);
  const bestPace500 = positiveNum(raw.bestPace500 ?? raw.best_pace500);
  const targetStrokeRate = formatRange(
    raw.targetStrokeRate ?? raw.target_stroke_rate,
    raw.minSpm ?? raw.min_spm,
    raw.maxSpm ?? raw.max_spm,
  );
  const targetResistance = formatRange(
    raw.targetResistance ?? raw.target_resistance,
    raw.minResistance ?? raw.min_resistance,
    raw.maxResistance ?? raw.max_resistance,
  );
  const inTargetRaw = numOf(raw.inTargetPercent ?? raw.in_target_percent ?? raw.inTargetPct);
  const inTargetPercent =
    inTargetRaw !== undefined && inTargetRaw >= 0 && inTargetRaw <= 100 ? round1(inTargetRaw) : undefined;
  const explicitDone =
    typeof raw.done === 'boolean' ? raw.done : raw.completed === false || raw.skipped === true ? false : undefined;
  const done = explicitDone ?? (workSec !== undefined ? workSec > 0 : seconds !== undefined ? seconds > 0 : undefined);
  const blockNoRaw = positiveNum(raw.block ?? raw.blockNumber ?? raw.index);

  const block: SpeedianceCardioBlock = {
    block: blockNoRaw !== undefined ? Math.round(blockNoRaw) : index + 1,
    ...(startSec !== undefined ? { startSec: round1(startSec) } : {}),
    ...(endSec !== undefined ? { endSec: round1(endSec) } : {}),
    ...(seconds !== undefined ? { seconds: round1(seconds) } : {}),
    ...(workSec !== undefined ? { workSec: round1(workSec) } : {}),
    ...(restSec !== undefined ? { restSec: round1(restSec) } : {}),
    ...(distanceM !== undefined ? { distanceM: round1(distanceM) } : {}),
    ...(avgHr !== undefined ? { avgHr } : {}),
    ...(avgPowerWatts !== undefined ? { avgPowerWatts } : {}),
    ...(maxPowerWatts !== undefined ? { maxPowerWatts: Math.round(maxPowerWatts) } : {}),
    ...(avgStrokeRate !== undefined ? { avgStrokeRate: round1(avgStrokeRate) } : {}),
    ...(maxStrokeRate !== undefined ? { maxStrokeRate: round1(maxStrokeRate) } : {}),
    ...(pace500 !== undefined ? { pace500: round1(pace500) } : {}),
    ...(bestPace500 !== undefined ? { bestPace500: round1(bestPace500) } : {}),
    ...(targetStrokeRate ? { targetStrokeRate } : {}),
    ...(targetResistance ? { targetResistance } : {}),
    ...(inTargetPercent !== undefined ? { inTargetPercent } : {}),
    ...(done !== undefined ? { done } : {}),
  };
  const meaningful = Object.keys(block).some((k) => k !== 'block' && k !== 'done');
  return meaningful ? block : null;
}

interface RowSample {
  time: number;
  strokeRate: number;
  pace500?: number;
  power?: number;
  minSpm?: number;
  maxSpm?: number;
  minRes?: number;
  maxRes?: number;
}

/** `pointDataList` телеметрии гребли/лыж → блоки по смене целевой зоны (как в MIT-парсере). */
function blocksFromPointData(points: unknown[]): SpeedianceCardioBlock[] {
  const samples: RowSample[] = [];
  for (const item of points) {
    if (!isObj(item)) continue;
    const time = numOf(item.time);
    if (time === undefined) continue;
    const power = nonNegNum(item.power ?? item.watts ?? item.avgPowerWatts);
    const pace = positiveNum(item.pace ?? item.pace500);
    const sample: RowSample = {
      time,
      strokeRate: numOf(item.spm ?? item.strokeRate) ?? 0,
    };
    if (pace !== undefined) sample.pace500 = pace;
    if (power !== undefined) sample.power = power;
    const minSpm = numOf(item.minSpm ?? item.min_spm);
    const maxSpm = numOf(item.maxSpm ?? item.max_spm);
    const minRes = numOf(item.minResistance ?? item.min_resistance);
    const maxRes = numOf(item.maxResistance ?? item.max_resistance);
    if (minSpm !== undefined) sample.minSpm = minSpm;
    if (maxSpm !== undefined) sample.maxSpm = maxSpm;
    if (minRes !== undefined) sample.minRes = minRes;
    if (maxRes !== undefined) sample.maxRes = maxRes;
    samples.push(sample);
  }
  if (samples.length === 0) return [];
  samples.sort((a, b) => a.time - b.time);
  const gaps: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const gap = samples[i].time - samples[i - 1].time;
    if (gap > 0) gaps.push(gap);
  }
  const sampleSec = gaps.length > 0 ? Math.min(...gaps) : 0;

  interface Group {
    key: string;
    first: RowSample;
    members: RowSample[];
  }
  const groups: Group[] = [];
  for (const sample of samples) {
    const key = [sample.minSpm, sample.maxSpm, sample.minRes, sample.maxRes]
      .map((v) => (v === undefined ? '' : String(v)))
      .join('|');
    const last = groups[groups.length - 1];
    if (!last || last.key !== key) groups.push({ key, first: sample, members: [sample] });
    else last.members.push(sample);
  }

  return groups.map((group, idx) => {
    const members = group.members;
    const working = members.filter((p) => p.strokeRate > 0);
    const rates = working.map((p) => p.strokeRate);
    const paces = working.map((p) => p.pace500).filter((v): v is number => v !== undefined && v > 0);
    const powers = working.map((p) => p.power).filter((v): v is number => v !== undefined);
    const seconds = sampleSec > 0 ? members.length * sampleSec : 0;
    const workSec = sampleSec > 0 ? working.length * sampleSec : 0;
    const hasBand = group.first.minSpm !== undefined && group.first.maxSpm !== undefined;
    const inBand =
      hasBand && working.length > 0
        ? working.filter(
            (p) => p.strokeRate >= (group.first.minSpm as number) && p.strokeRate <= (group.first.maxSpm as number),
          ).length
        : 0;
    const block: SpeedianceCardioBlock = {
      block: idx + 1,
      startSec: round1(members[0].time),
      endSec: round1(members[members.length - 1].time + sampleSec),
      seconds: round1(seconds),
      ...(sampleSec > 0 ? { workSec: round1(workSec) } : {}),
      ...(rates.length > 0 ? { avgStrokeRate: round1(rates.reduce((s, v) => s + v, 0) / rates.length) } : {}),
      ...(rates.length > 0 ? { maxStrokeRate: round1(Math.max(...rates)) } : {}),
      ...(paces.length > 0 ? { pace500: round1(paces.reduce((s, v) => s + v, 0) / paces.length) } : {}),
      ...(paces.length > 0 ? { bestPace500: round1(Math.min(...paces)) } : {}),
      ...(powers.length > 0 ? { avgPowerWatts: Math.round(powers.reduce((s, v) => s + v, 0) / powers.length) } : {}),
      ...(powers.length > 0 ? { maxPowerWatts: Math.round(Math.max(...powers)) } : {}),
      ...(group.first.minSpm !== undefined && group.first.maxSpm !== undefined
        ? { targetStrokeRate: `${Math.round(group.first.minSpm)}-${Math.round(group.first.maxSpm)}` }
        : {}),
      ...(group.first.minRes !== undefined && group.first.maxRes !== undefined
        ? { targetResistance: `${Math.round(group.first.minRes)}-${Math.round(group.first.maxRes)}` }
        : {}),
      ...(hasBand && working.length > 0 ? { inTargetPercent: round1((100 * inBand) / working.length) } : {}),
      done: working.length > 0,
    };
    return block;
  });
}

/** Интервальные строки из действий (`AEROBIC_INTERVALS`, `finishedReps` с time/distance/spm). */
function blocksFromActions(actions: Obj[]): SpeedianceCardioBlock[] {
  const blocks: SpeedianceCardioBlock[] = [];
  for (const action of actions) {
    const { rows } = setsSourceOfAction(action);
    for (const rawRow of rows) {
      if (!isObj(rawRow)) continue;
      const summary = isObj(rawRow.summary) ? rawRow.summary : rawRow;
      const detail = isObj(rawRow.trainingInfoDetail) ? rawRow.trainingInfoDetail : undefined;
      const seconds = positiveNum(summary.time ?? summary.seconds ?? summary.durationSec ?? rawRow.time);
      if (seconds === undefined) continue;
      const distanceKmRaw = positiveNum(summary.distanceKm ?? summary.distance_km);
      const distanceM =
        distanceKmRaw !== undefined
          ? distanceKmRaw * 1000
          : positiveNum(summary.distanceM ?? summary.distance_m ?? summary.distance ?? detail?.distance);
      const spm = positiveNum(summary.spm ?? summary.strokeRate ?? summary.stroke_rate ?? detail?.spm);
      const pace500 = positiveNum(summary.pace ?? summary.pace500 ?? detail?.pace);
      const avgHrRaw = nonNegNum(summary.avgHr ?? summary.avg_hr ?? summary.avgHeartRate ?? summary.heartRate);
      const avgHr = avgHrRaw !== undefined && avgHrRaw >= 20 && avgHrRaw <= 260 ? Math.round(avgHrRaw) : undefined;
      if (distanceM === undefined && spm === undefined && pace500 === undefined && avgHr === undefined) continue;
      const skipped = summary.skipped === true || summary.completed === false || summary.done === false;
      blocks.push({
        block: blocks.length + 1,
        seconds: round1(seconds),
        ...(distanceM !== undefined ? { distanceM: round1(distanceM) } : {}),
        ...(spm !== undefined ? { avgStrokeRate: round1(spm) } : {}),
        ...(pace500 !== undefined ? { pace500: round1(pace500) } : {}),
        ...(avgHr !== undefined ? { avgHr } : {}),
        done: !skipped,
      });
    }
  }
  return blocks;
}

function extractCardioBlocks(sources: Obj[], actions: Obj[]): SpeedianceCardioBlock[] {
  const explicitArr = findArrayInSources(sources, ['blocks', 'intervals', 'segments', 'laps']);
  if (explicitArr) {
    const blocks = explicitArr
      .filter(isObj)
      .map((b, i) => normalizeCardioBlock(b, i))
      .filter((b): b is SpeedianceCardioBlock => b !== null);
    if (blocks.length > 0) return blocks;
  }
  const pointsArr = findArrayInSources(sources, ['pointDataList', 'point_data_list']);
  if (pointsArr) {
    const blocks = blocksFromPointData(pointsArr);
    if (blocks.length > 0) return blocks;
  }
  return blocksFromActions(actions);
}

function blocksWeightedAvg(blocks: SpeedianceCardioBlock[], key: 'avgPowerWatts' | 'avgHr'): number | undefined {
  let sum = 0;
  let weight = 0;
  for (const block of blocks) {
    const value = block[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const w = positiveNum(block.workSec ?? block.seconds) ?? 1;
    sum += value * w;
    weight += w;
  }
  return weight > 0 ? sum / weight : undefined;
}

function distanceUnitFromValue(v: unknown): 'm' | 'km' | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (['m', 'meter', 'meters', 'metre', 'metres', 'метр', 'метры', 'м'].includes(s)) return 'm';
  if (['km', 'kilometer', 'kilometers', 'километр', 'километры', 'км'].includes(s)) return 'km';
  return null;
}

function readCardioDistanceKm(
  sources: Obj[],
  blocks: SpeedianceCardioBlock[],
  ctx: ParseContext,
  label: string,
): number | undefined {
  let km: number | undefined;
  const explicitKm = pickPositive(sources, ['distanceKm', 'distance_km', 'totalDistanceKm', 'total_distance_km']);
  if (explicitKm !== undefined) km = explicitKm;
  if (km === undefined) {
    const explicitM = pickPositive(sources, [
      'distanceM',
      'distance_m',
      'distanceMeters',
      'distance_meters',
      'totalDistance',
      'total_distance',
    ]);
    if (explicitM !== undefined) km = explicitM / 1000;
  }
  if (km === undefined) {
    const bare = pickPositive(sources, ['distance']);
    if (bare !== undefined) {
      const unitRaw = pick(sources, (o) => o.distanceUnit ?? o.distance_unit ?? o.distanceUnits);
      const unit = distanceUnitFromValue(unitRaw);
      if (unit === 'm') km = bare / 1000;
      else if (unit === 'km') km = bare;
      else {
        const looksMeters =
          bare >= 100 ||
          pick(sources, (o) =>
            positiveNum(o.pace) !== undefined || positiveNum(o.spm) !== undefined ? true : undefined,
          ) === true;
        km = looksMeters ? bare / 1000 : bare;
        ctx.warnings.push(
          `${label}: поле distance без единицы — интерпретировано как ${looksMeters ? 'метры' : 'км'}.`,
        );
      }
    }
  }
  if (km === undefined && blocks.length > 0) {
    const sumM = blocks.reduce((sum, b) => sum + (b.distanceM !== undefined && b.distanceM > 0 ? b.distanceM : 0), 0);
    if (sumM > 0) km = sumM / 1000;
  }
  if (km === undefined || !Number.isFinite(km) || km <= 0) return undefined;
  if (km > 200) {
    ctx.warnings.push(`${label}: дистанция ${round2(km)} км > 200 — обрезана до 200.`);
    km = 200;
  }
  return round2(km);
}

const CARDIO_TYPE_VALUES: readonly CardioLogEntry['type'][] = ['zone2', 'hiit', 'miss', 'recovery'];

function readExplicitCardioType(sources: Obj[]): CardioLogEntry['type'] | undefined {
  for (const source of sources) {
    for (const key of ['cardioType', 'cardio_type', 'type', 'activityType', 'activity_type']) {
      const v = source[key];
      // Числовые коды Speediance (type: 1/2/5/7) не угадываем.
      if (typeof v !== 'string') continue;
      const s = v.trim().toLowerCase();
      if ((CARDIO_TYPE_VALUES as readonly string[]).includes(s)) return s as CardioLogEntry['type'];
    }
  }
  return undefined;
}

function inferCardioType(sources: Obj[], title: string | undefined, notes: string | undefined): CardioLogEntry['type'] {
  const explicit = readExplicitCardioType(sources);
  if (explicit) return explicit;
  const text = `${title ?? ''} ${notes ?? ''}`.toLowerCase();
  if (/hiit|interval|интервал|табат|кроссфит|circuit/.test(text)) return 'hiit';
  if (/recover|восстан|легк|recovery|cool\s*down|заминк/.test(text)) return 'recovery';
  if (/tempo|threshold|порог|miss|средн|moderate|steady/.test(text)) return 'miss';
  // Дефолт — zone2 (как в кардио-импорте): ровная аэробная работа.
  return 'zone2';
}

function inferCardioSport(sources: Obj[], title: string | undefined, notes: string | undefined): CardioSport {
  for (const source of sources) {
    for (const key of [
      'sport',
      'discipline',
      'activity',
      'activityType',
      'activity_type',
      'type',
      'workoutType',
      'workout_type',
    ]) {
      const raw = source[key];
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const sport = sanitizeCardioSport(raw);
      if (sport !== 'other') return sport;
      // Поле type часто несёт тип сессии (hiit/interval), а не дисциплину — идём дальше по названию.
      if (key !== 'type' && key !== 'workoutType' && key !== 'workout_type') return sport;
    }
  }
  const typeText = pickString(sources, ['type', 'workoutType', 'workout_type']);
  const text = `${title ?? ''} ${notes ?? ''} ${typeText ?? ''}`.toLowerCase();
  if (/ski|лыж/.test(text)) return 'other';
  if (/rowing|row\s*&\s*ski|\brow\b|rower|\berg\b|греб/.test(text)) return 'row';
  if (/bike|cycl|вело/.test(text)) return 'bike';
  if (/\brun\b|\brunning\b|\bjog\b|бег/.test(text)) return 'run';
  const boating = pick(sources, (o) =>
    o.existBoatingSkiDataGraph === true || o.exist_boating_ski_data_graph === true ? true : undefined,
  );
  if (boating === true) return 'row';
  return 'other';
}

// ═══════════════════════════════════════════════════════════════════════════
// Вспомогательные поля записи
// ═══════════════════════════════════════════════════════════════════════════

const TRAINING_ID_KEYS = [
  'trainingId',
  'training_id',
  'workoutId',
  'workout_id',
  'sessionId',
  'session_id',
  'activityId',
  'activity_id',
  'id',
] as const;

function trainingIdOf(sources: Obj[]): string | undefined {
  const value = pick(sources, (o) => {
    for (const key of TRAINING_ID_KEYS) {
      const raw = o[key];
      if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
      if (typeof raw === 'string' && raw.trim()) return raw.trim();
    }
    return undefined;
  });
  return value || undefined;
}

function titleOf(sources: Obj[]): string | undefined {
  return pickString(sources, [
    'title',
    'workoutName',
    'workout_name',
    'workoutTitle',
    'trainingName',
    'training_name',
    'name',
  ]);
}

function sourceNotesOf(sources: Obj[]): string | undefined {
  const text = pickString(sources, ['notes', 'note', 'comment', 'comments', 'description', 'remarks']);
  return text ? text.slice(0, 300) : undefined;
}

function explicitRpeOf(sources: Obj[]): number | undefined {
  const rpe = pick(sources, (o) => {
    for (const key of ['rpe', 'overallRpe', 'overallRPE', 'overall_rpe', 'perceivedExertion']) {
      const n = numOf(o[key]);
      if (n !== undefined && n > 0 && n <= 10) return n;
    }
    return undefined;
  });
  return rpe !== undefined ? round1(rpe) : undefined;
}

function recoveryBeforeOf(sources: Obj[]): number | undefined {
  const value = pick(sources, (o) => {
    for (const key of ['recoveryBefore', 'recovery_before', 'recovery']) {
      const n = numOf(o[key]);
      if (n !== undefined && n >= 0 && n <= 10) return n;
    }
    return undefined;
  });
  return value !== undefined ? round1(value) : undefined;
}

function recordHint(sources: Obj[]): string {
  const id = trainingIdOf(sources);
  const title = titleOf(sources);
  const parts: string[] = [];
  if (id) parts.push(`id ${id}`);
  if (title) parts.push(`«${title.slice(0, 60)}»`);
  return parts.length > 0 ? ` (${parts.join(', ')})` : '';
}

// ═══════════════════════════════════════════════════════════════════════════
// Классификация записи: сила / кардио / пусто
// ═══════════════════════════════════════════════════════════════════════════

function isCardioLikeAction(action: Obj): boolean {
  const { rows } = setsSourceOfAction(action);
  const objs = rows.filter(isObj);
  const name = actionNameOf(action) ?? '';
  let sawCardioRow = false;
  for (const row of objs) {
    const summary = isObj(row.summary) ? row.summary : row;
    const detail = isObj(row.trainingInfoDetail) ? row.trainingInfoDetail : undefined;
    const distance = positiveNum(summary.distance ?? summary.distanceM ?? summary.distance_m ?? detail?.distance);
    const pace = positiveNum(summary.pace ?? detail?.pace);
    const spm = positiveNum(summary.spm ?? summary.strokeRate ?? detail?.spm);
    const weight = nonNegNum(summary.weight ?? summary.weightKg ?? summary.weight_kg ?? summary.load ?? detail?.weight);
    const reps = positiveNum(summary.finishedCount ?? summary.reps ?? summary.repetitions);
    const level = parseMaxLevel(summary.level ?? row.level ?? detail?.level);
    if ((weight !== undefined && weight > 0) || reps !== undefined || level !== null) return false;
    if (distance !== undefined || pace !== undefined || spm !== undefined) sawCardioRow = true;
  }
  if (sawCardioRow) return true;
  // Название «Rowing / Row & Ski / аэробная гребля» без силовых полей — кардио-действие.
  if (/rowing|row\s*&\s*ski|аэробн/i.test(name)) return true;
  return false;
}

function hasCardioSignal(sources: Obj[]): boolean {
  const totalDistance = pickPositive(sources, [
    'totalDistance',
    'total_distance',
    'distanceM',
    'distance_m',
    'distanceKm',
    'distance_km',
  ]);
  if (totalDistance !== undefined) return true;
  const totalEnergy = pickPositive(sources, ['totalEnergy', 'total_energy', 'energyJ', 'energy_j']);
  if (totalEnergy !== undefined) return true;
  const boating = pick(sources, (o) =>
    o.existBoatingSkiDataGraph === true || o.exist_boating_ski_data_graph === true ? true : undefined,
  );
  if (boating === true) return true;
  const courseType = pick(sources, (o) => numOf(o.courseType ?? o.course_type));
  return courseType === 2;
}

const TITLE_CARDIO_RE =
  /\browing\b|row\s*&\s*ski|aerobic|\bcardio\b|\bhiit\b|\binterval\b|\brunning\b|\bjog\b|\bwalk\b|\bwalking\b|\bbiking\b|\bcycling\b|гребл|бег|ходьб|вело|кардио/i;

function titleIsCardio(sources: Obj[]): boolean {
  const title = titleOf(sources);
  return title ? TITLE_CARDIO_RE.test(title) : false;
}

function classifyRecord(sources: Obj[], actions: Obj[]): 'strength' | 'cardio' | 'empty' {
  if (actions.length > 0) {
    if (actions.every(isCardioLikeAction)) return 'cardio';
    return 'strength';
  }
  if (hasCardioSignal(sources) || titleIsCardio(sources)) return 'cardio';
  return 'empty';
}

// ═══════════════════════════════════════════════════════════════════════════
// Дедупликация
// ═══════════════════════════════════════════════════════════════════════════

interface DedupIndex {
  ids: Set<string>;
  externalIds: Set<string>;
  signatures: Set<string>;
}

function makeDedupIndex(): DedupIndex {
  return { ids: new Set(), externalIds: new Set(), signatures: new Set() };
}

/** `speediance:5001` / `speediance:auto:abcd1234` / `5001` → внешний id `5001` / `abcd1234`. */
function externalIdOfId(id: string): string {
  return String(id ?? '')
    .replace(/^speediance:(?:cardio:)?(?:auto:)?/, '')
    .trim();
}

function safeWorkoutSignature(w: WorkoutLog): string {
  try {
    return workoutContentSignature(w);
  } catch {
    return '';
  }
}

function safeCardioSignature(entry: CardioLogEntry): string {
  return `${entry.date}|${entry.type}|${entry.durationMin}|${entry.distanceKm ?? ''}`;
}

function addWorkoutToIndex(index: DedupIndex, workout: WorkoutLog, trainingId?: string, signature?: string): void {
  const id = String(workout?.id ?? '');
  if (id) {
    index.ids.add(id);
    const ext = externalIdOfId(id);
    if (ext) index.externalIds.add(ext);
  }
  if (trainingId) index.externalIds.add(trainingId);
  const sig = signature ?? safeWorkoutSignature(workout);
  if (sig) index.signatures.add(sig);
}

function addCardioToIndex(index: DedupIndex, entry: CardioLogEntry, trainingId?: string, signature?: string): void {
  const id = String(entry?.id ?? '');
  if (id) {
    index.ids.add(id);
    const ext = externalIdOfId(id);
    if (ext) index.externalIds.add(ext);
  }
  if (trainingId) index.externalIds.add(trainingId);
  const sig = signature ?? safeCardioSignature(entry);
  if (sig) index.signatures.add(sig);
}

function workoutIndexHas(index: DedupIndex, id: string, trainingId: string | undefined, signature: string): boolean {
  if (!id) return false;
  if (index.ids.has(id)) return true;
  if (trainingId && index.externalIds.has(trainingId)) return true;
  const ext = externalIdOfId(id);
  if (ext && index.externalIds.has(ext)) return true;
  return !!signature && index.signatures.has(signature);
}

function cardioIndexHas(index: DedupIndex, id: string, trainingId: string | undefined, signature: string): boolean {
  return workoutIndexHas(index, id, trainingId, signature);
}

// ═══════════════════════════════════════════════════════════════════════════
// Контекст разбора
// ═══════════════════════════════════════════════════════════════════════════

interface ParseContext {
  opts: SpeedianceParseOptions;
  globalSources: Obj[];
  stats: SpeedianceImportStats;
  errors: string[];
  warnings: string[];
  existingWorkouts: DedupIndex;
  existingCardio: DedupIndex;
  unitsSeen: Set<WeightUnit>;
}

function emptyStats(): SpeedianceImportStats {
  return {
    records: 0,
    workouts: 0,
    cardio: 0,
    exercises: 0,
    sets: 0,
    skippedSets: 0,
    skippedRecords: 0,
    unmatchedExercises: 0,
    duplicates: 0,
    duplicateRecords: 0,
    duplicateWorkouts: 0,
    duplicateCardio: 0,
    rirMissingSets: 0,
    rirFromRpeSets: 0,
    timedSets: 0,
    levelSets: 0,
    sideSets: 0,
    convertedFromLbSets: 0,
    weightUnit: 'unknown',
  };
}

function emptyResult(errors: string[] = [], warnings: string[] = []): SpeedianceImportResult {
  return {
    format: SPEEDIANCE_IMPORT_FORMAT,
    workouts: [],
    cardio: [],
    unmatched: [],
    unknownExercises: [],
    errors: [...errors],
    warnings: [...warnings],
    stats: emptyStats(),
  };
}

function pushError(ctx: ParseContext, message: string): void {
  // как в CSV-импорте: не раздуваем отчёт на гигантских файлах
  if (ctx.errors.length < 100) ctx.errors.push(message);
}

function createContext(opts: SpeedianceParseOptions, globalSources: Obj[]): ParseContext {
  const existingWorkouts = makeDedupIndex();
  for (const w of Array.isArray(opts.existingWorkouts) ? opts.existingWorkouts : []) {
    if (!w || typeof w !== 'object') continue;
    addWorkoutToIndex(existingWorkouts, w, undefined, safeWorkoutSignature(w));
  }
  const existingCardio = makeDedupIndex();
  for (const c of Array.isArray(opts.existingCardio) ? opts.existingCardio : []) {
    if (!c || typeof c !== 'object') continue;
    addCardioToIndex(existingCardio, c, undefined, safeCardioSignature(c));
  }
  return {
    opts,
    globalSources,
    stats: emptyStats(),
    errors: [],
    warnings: [],
    existingWorkouts,
    existingCardio,
    unitsSeen: new Set(),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Сборка силовой тренировки
// ═══════════════════════════════════════════════════════════════════════════

interface BuiltWorkout {
  workout: SpeedianceWorkoutLog;
  trainingId?: string;
  unmatched: SpeedianceUnmatchedExercise[];
  counters: {
    exercises: number;
    sets: number;
    skippedSets: number;
    rirMissingSets: number;
    rirFromRpeSets: number;
    timedSets: number;
    levelSets: number;
    sideSets: number;
    convertedFromLbSets: number;
  };
}

function applyWorkoutCounters(ctx: ParseContext, built: BuiltWorkout): void {
  const c = built.counters;
  ctx.stats.workouts += 1;
  ctx.stats.exercises += c.exercises;
  ctx.stats.sets += c.sets;
  ctx.stats.skippedSets += c.skippedSets;
  ctx.stats.rirMissingSets += c.rirMissingSets;
  ctx.stats.rirFromRpeSets += c.rirFromRpeSets;
  ctx.stats.timedSets += c.timedSets;
  ctx.stats.levelSets += c.levelSets;
  ctx.stats.sideSets += c.sideSets;
  ctx.stats.convertedFromLbSets += c.convertedFromLbSets;
}

function buildStrengthWorkout(
  _rec: Obj,
  index: number,
  sources: Obj[],
  actions: Obj[],
  ctx: ParseContext,
): BuiltWorkout | null {
  const label = `Запись ${index + 1}${recordHint(sources)}`;
  const date = dateOf(sources);
  if (!date) {
    pushError(ctx, `${label}: дата не распознана — пропущено.`);
    return null;
  }
  const strengthActions = actions.filter((a) => !isCardioLikeAction(a));
  if (strengthActions.length === 0) {
    pushError(ctx, `${label}: нет силовых упражнений — пропущено.`);
    return null;
  }

  const title = titleOf(sources) ?? 'Тренировка';
  const trainingId = trainingIdOf(sources);
  const duration = durationMinFromSources(sources);
  const unit = detectWeightUnit([...sources, ...ctx.globalSources], ctx.opts.weightUnit);
  ctx.unitsSeen.add(unit);

  const parsedActions = strengthActions.map((action) => extractAction(action));
  const anyWorked = parsedActions.some((pa) => pa.sets.some((s) => !s.skipped));
  if (!anyWorked) {
    pushError(ctx, `${label}: нет выполненных подходов — пропущено.`);
    return null;
  }

  // Детерминированный id: trainingId, иначе хэш содержимого (без времени/случайности).
  let workoutId = trainingId;
  if (!workoutId) {
    const sigParts: string[] = [date, title];
    for (const pa of parsedActions) {
      const worked = pa.sets.filter((s) => !s.skipped);
      if (worked.length === 0) continue;
      sigParts.push(
        `${pa.name}:${worked
          .map((s) => `${s.weight ?? ''}/${s.reps}/${s.kind}/${s.seconds ?? ''}/${s.level ?? ''}/${s.side ?? ''}`)
          .join(';')}`,
      );
    }
    workoutId = `speediance:auto:${hashHex(sigParts.join('|'))}`;
  }

  const exercises: SpeedianceStrengthEntry[] = [];
  const unmatched: SpeedianceUnmatchedExercise[] = [];
  const counters: BuiltWorkout['counters'] = {
    exercises: 0,
    sets: 0,
    skippedSets: 0,
    rirMissingSets: 0,
    rirFromRpeSets: 0,
    timedSets: 0,
    levelSets: 0,
    sideSets: 0,
    convertedFromLbSets: 0,
  };

  let exerciseIndex = 0;
  for (const pa of parsedActions) {
    const worked = pa.sets.filter((s) => !s.skipped);
    const skippedHere = pa.sets.length - worked.length;
    counters.skippedSets += skippedHere;
    if (worked.length === 0) continue;

    const originalName = pa.name;
    const resolved = resolveExercise(originalName);
    const exerciseId = resolved ? resolved.id : `spd_${slugifyName(originalName)}`;
    const exerciseName = resolved ? resolved.name : originalName;
    const isCompound = resolved ? resolved.isCompound : false;
    const exerciseNoteParts: string[] = [];
    if (resolved) {
      if (normalizeName(resolved.name) !== normalizeName(originalName)) {
        exerciseNoteParts.push(`Speediance: ${originalName}`);
      }
    } else {
      exerciseNoteParts.push(`не сопоставлено с каталогом (Speediance: ${originalName})`);
    }

    const sets: SpeedianceStrengthSet[] = [];
    const kindsSeen = new Set<SpeedianceExerciseKind>();
    const levelsSeen = new Set<number>();
    const sidesSeen = new Set<1 | 2>();
    let exerciseVolume = 0;
    let exercise1RM = 0;
    let topWeight = 0;

    for (const s of worked) {
      const rawWeight = s.weight !== null && Number.isFinite(s.weight) ? Math.max(0, s.weight) : 0;
      let weight = round2(rawWeight);
      if (unit === 'lb') {
        weight = round2(rawWeight * KG_PER_LB);
        if (rawWeight > 0) counters.convertedFromLbSets++;
      }
      const reps = Math.max(0, Math.round(s.reps));
      const setNoteParts: string[] = [];

      let rir = 0;
      let rirMissing = false;
      let rpe: number | undefined;
      if (s.rir !== null) {
        rir = round2(s.rir);
      } else if (s.rpe !== null && s.rpe > 0) {
        // Явный RPE из исходника (Speediance его не отдаёт) — RIR = 10 − RPE, как в CSV-импорте.
        rpe = s.rpe;
        rir = round2(clampNum(10 - s.rpe, 0, 10));
        counters.rirFromRpeSets++;
      } else {
        // RIR не выдумываем: 0 — заполнитель обязательного поля + rirMissing.
        rir = 0;
        rirMissing = true;
        counters.rirMissingSets++;
      }

      let holdSec: number | undefined;
      let seconds: number | undefined;
      if (s.seconds !== null && s.seconds > 0) {
        seconds = Math.round(s.seconds);
        if (s.kind === 'timed') {
          holdSec = Math.round(clampNum(s.seconds, 1, 600));
          setNoteParts.push(`timed ${seconds}s`);
          counters.timedSets++;
        }
      }
      let level: number | undefined;
      if (s.level !== null) {
        level = Math.max(0, Math.round(s.level));
        levelsSeen.add(level);
        setNoteParts.push(`level ${level}`);
        counters.levelSets++;
      }
      let side: 1 | 2 | undefined;
      if (s.side !== null) {
        side = s.side;
        sidesSeen.add(side);
        setNoteParts.push(side === 1 ? 'side left' : 'side right');
        counters.sideSets++;
      }
      kindsSeen.add(s.kind);

      const plannedReps = s.targetReps !== null && s.targetReps > 0 ? Math.round(s.targetReps) : undefined;
      const setObj: SpeedianceStrengthSet = {
        weight,
        reps,
        rir,
        ...(rpe !== undefined ? { rpe } : {}),
        ...(rirMissing ? { rirMissing: true } : {}),
        ...(holdSec !== undefined ? { holdSec } : {}),
        ...(seconds !== undefined ? { seconds } : {}),
        ...(level !== undefined ? { level } : {}),
        ...(side !== undefined ? { side } : {}),
        ...(s.maxHeartRate !== null && s.maxHeartRate > 0 ? { maxHeartRate: Math.round(s.maxHeartRate) } : {}),
        ...(plannedReps !== undefined ? { plannedReps } : {}),
        ...(setNoteParts.length > 0 ? { notes: setNoteParts.join('; ') } : {}),
      };
      sets.push(setObj);

      exerciseVolume += weight * reps;
      if (weight > 0 && reps > 0) exercise1RM = Math.max(exercise1RM, epley1RM(weight, reps));
      if (weight > topWeight) topWeight = weight;
    }

    if (kindsSeen.has('timed') && !exerciseNoteParts.some((p) => p.includes('timed'))) {
      exerciseNoteParts.push('timed');
    }
    if (levelsSeen.size > 0) {
      exerciseNoteParts.push(`level ${[...levelsSeen].sort((a, b) => a - b).join(', ')}`);
    }
    if (sidesSeen.size > 0) {
      exerciseNoteParts.push(
        `side ${[...sidesSeen]
          .sort((a, b) => a - b)
          .map((v) => (v === 1 ? 'left' : 'right'))
          .join(', ')}`,
      );
    }
    if (skippedHere > 0) exerciseNoteParts.push(`пропущено подходов: ${skippedHere}`);

    const onlyKind = kindsSeen.size === 1 ? [...kindsSeen][0] : undefined;
    const entry: SpeedianceStrengthEntry = {
      id: `${workoutId}:ex:${exerciseIndex}`,
      date,
      exerciseId,
      exerciseName,
      sets,
      totalVolume: round2(exerciseVolume),
      estimated1RM: round1(exercise1RM),
      isCompound,
      source: 'import',
      provenanceSource: SPEEDIANCE_PROVENANCE,
      ...(onlyKind ? { kind: onlyKind } : {}),
      ...(pa.groupId !== undefined ? { sourceGroupId: pa.groupId } : {}),
      ...(exerciseNoteParts.length > 0 ? { note: exerciseNoteParts.join('; ') } : {}),
    };
    exercises.push(entry);
    exerciseIndex++;
    counters.exercises++;
    counters.sets += sets.length;

    if (!resolved) {
      unmatched.push({
        workoutId,
        ...(trainingId ? { trainingId } : {}),
        date,
        name: originalName,
        exerciseName: originalName,
        normalizedName: normalizeName(originalName),
        ...(pa.groupId !== undefined ? { groupId: pa.groupId } : {}),
        kind: onlyKind ?? worked[0]?.kind ?? 'reps',
        sets: sets.length,
        ...(topWeight > 0 ? { topWeight } : {}),
        totalVolume: round2(exerciseVolume),
        reason: 'Упражнение не сопоставлено с каталогом',
      });
    }
  }

  if (exercises.length === 0) {
    pushError(ctx, `${label}: нет выполненных упражнений — пропущено.`);
    return null;
  }

  const notes = sourceNotesOf(sources);
  const overallRpe = explicitRpeOf(sources);
  const recoveryBefore = recoveryBeforeOf(sources);
  const workout: SpeedianceWorkoutLog = {
    id: workoutId,
    date,
    duration: Math.max(0, Math.round(duration)),
    exercises,
    overallRPE: overallRpe ?? 0,
    recoveryBefore: recoveryBefore ?? 0,
    split: title,
    weekNumber: getISOWeekNumber(date),
    source: 'import',
    provenanceSource: SPEEDIANCE_PROVENANCE,
    ...(notes ? { notes } : {}),
    ...(trainingId ? { trainingId } : {}),
    weightUnit: unit,
  };
  return { workout, ...(trainingId ? { trainingId } : {}), unmatched, counters };
}

// ═══════════════════════════════════════════════════════════════════════════
// Сборка кардио/гребли
// ═══════════════════════════════════════════════════════════════════════════

interface BuiltCardio {
  entry: SpeedianceCardioEntry;
  trainingId?: string;
}

function buildCardioEntry(
  _rec: Obj,
  index: number,
  sources: Obj[],
  actions: Obj[],
  ctx: ParseContext,
): BuiltCardio | null {
  const label = `Запись ${index + 1}${recordHint(sources)}`;
  const date = dateOf(sources);
  if (!date) {
    pushError(ctx, `${label}: дата не распознана — пропущено.`);
    return null;
  }
  const title = titleOf(sources);
  const trainingId = trainingIdOf(sources);
  const blocks = extractCardioBlocks(sources, actions);

  let durationSec = durationSecFromSources(sources);
  if ((durationSec === undefined || durationSec <= 0) && blocks.length > 0) {
    const sum = blocks.reduce((acc, b) => acc + (b.seconds !== undefined && b.seconds > 0 ? b.seconds : 0), 0);
    if (sum > 0) durationSec = sum;
  }
  if (durationSec === undefined || durationSec <= 0) {
    pushError(ctx, `${label}: не указана длительность кардио — пропущено.`);
    return null;
  }
  let durationMin = Math.round(durationSec / 60);
  if (durationMin < 1) durationMin = 1;
  if (durationMin > 600) {
    ctx.warnings.push(`${label}: длительность ${durationMin} мин > 600 — обрезана до 600.`);
    durationMin = 600;
  }

  const distanceKm = readCardioDistanceKm(sources, blocks, ctx, label);

  let avgHr = pick(sources, (o) =>
    readPositive(o, [
      'avgHr',
      'avgHR',
      'avg_hr',
      'averageHr',
      'averageHR',
      'averageHeartRate',
      'average_heart_rate',
      'avgHeartRate',
      'avg_heart_rate',
      'heartRate',
      'heart_rate',
      'pulse',
    ]),
  );
  if (avgHr === undefined) avgHr = blocksWeightedAvg(blocks, 'avgHr');
  if (avgHr !== undefined) {
    if (!Number.isFinite(avgHr) || avgHr < 20 || avgHr > 260) {
      ctx.warnings.push(`${label}: средний пульс ${Math.round(avgHr)} вне 20–260 — проигнорирован.`);
      avgHr = undefined;
    } else {
      avgHr = Math.round(avgHr);
    }
  }

  let avgPowerWatts = pick(sources, (o) =>
    readNonNeg(o, [
      'avgPowerWatts',
      'avg_power_watts',
      'avgPower',
      'avg_power',
      'averagePower',
      'average_power',
      'avgWatts',
      'avg_watts',
      'meanPower',
    ]),
  );
  if (avgPowerWatts === undefined) avgPowerWatts = blocksWeightedAvg(blocks, 'avgPowerWatts');
  if (avgPowerWatts === undefined) {
    const energy = pickPositive(sources, ['totalEnergy', 'total_energy', 'energyJ', 'energy_j']);
    // Speediance totalEnergy — джоули: средняя мощность = энергия / длительность (как в MIT-парсере).
    if (energy !== undefined && durationSec > 0) avgPowerWatts = energy / durationSec;
  }
  if (avgPowerWatts !== undefined) {
    if (!Number.isFinite(avgPowerWatts) || avgPowerWatts < 0) avgPowerWatts = undefined;
    else if (avgPowerWatts > 1000) {
      ctx.warnings.push(`${label}: средняя мощность ${Math.round(avgPowerWatts)} Вт > 1000 — обрезана до 1000.`);
      avgPowerWatts = 1000;
    } else {
      avgPowerWatts = Math.round(avgPowerWatts);
    }
  }

  const calorieRaw = pickPositive(sources, [
    'calories',
    'calorie',
    'kcal',
    'totalCalories',
    'total_calories',
    'totalCalorie',
    'total_calorie',
    'caloriesBurned',
  ]);
  const calories = calorieRaw !== undefined ? Math.round(calorieRaw) : undefined;
  const rpe = explicitRpeOf(sources);

  const workSecDirect = pickPositive(sources, ['workSec', 'work_sec', 'workSeconds', 'work_seconds']);
  const restSecDirect = pickPositive(sources, ['restSec', 'rest_sec', 'restSeconds', 'rest_seconds']);
  const workSec = workSecDirect !== undefined ? Math.round(workSecDirect) : undefined;
  const restSec = restSecDirect !== undefined ? Math.round(restSecDirect) : undefined;

  const explicitPlanned = pickPositive(sources, [
    'intervalsPlanned',
    'intervals_planned',
    'plannedIntervals',
    'planned_intervals',
    'intervalCount',
    'interval_count',
  ]);
  const explicitDone = pick(sources, (o) =>
    readNonNeg(o, ['intervalsDone', 'intervals_done', 'completedIntervals', 'completed_intervals', 'doneIntervals']),
  );
  let intervalsPlanned = explicitPlanned !== undefined ? Math.round(explicitPlanned) : undefined;
  let intervalsDone = explicitDone !== undefined ? Math.round(explicitDone) : undefined;
  if (blocks.length > 0) {
    if (intervalsPlanned === undefined) intervalsPlanned = blocks.length;
    if (intervalsDone === undefined) {
      intervalsDone = blocks.filter(
        (b) => b.done === true || (b.done === undefined && (b.workSec ?? b.seconds ?? 0) > 0),
      ).length;
    }
  }

  const sourceNotes = sourceNotesOf(sources);
  const noteParts: string[] = [];
  if (title) noteParts.push(title);
  if (sourceNotes && sourceNotes !== title) noteParts.push(sourceNotes);
  const notes = noteParts.length > 0 ? noteParts.join(' · ').slice(0, 300) : undefined;

  const sport = inferCardioSport(sources, title, sourceNotes);
  const type = inferCardioType(sources, title, sourceNotes);
  const autoHash = hashHex(`${date}|${title ?? ''}|${durationMin}|${distanceKm ?? ''}|${calories ?? ''}`);
  const id = trainingId ?? `speediance:cardio:auto:${autoHash}`;

  const entry: SpeedianceCardioEntry = {
    id,
    date,
    type,
    durationMin,
    ...(distanceKm !== undefined ? { distanceKm } : {}),
    ...(avgHr !== undefined ? { avgHr } : {}),
    ...(calories !== undefined ? { calories } : {}),
    ...(rpe !== undefined ? { rpe } : {}),
    completed: true,
    ...(notes ? { notes } : {}),
    sport,
    source: 'import',
    ...(avgPowerWatts !== undefined ? { avgPowerWatts } : {}),
    ...(intervalsPlanned !== undefined ? { intervalsPlanned } : {}),
    ...(intervalsDone !== undefined ? { intervalsDone } : {}),
    ...(workSec !== undefined ? { workSec } : {}),
    ...(restSec !== undefined ? { restSec } : {}),
    ...(blocks.length > 0 ? { blocks } : {}),
    ...(trainingId ? { trainingId } : {}),
    provenanceSource: SPEEDIANCE_PROVENANCE,
  };
  return { entry, ...(trainingId ? { trainingId } : {}) };
}

// ═══════════════════════════════════════════════════════════════════════════
// Поиск массива записей и итог
// ═══════════════════════════════════════════════════════════════════════════

const RECORD_ARRAY_KEYS = ['workouts', 'history', 'sessions', 'records'] as const;

function looksLikeRecord(obj: Obj): boolean {
  return (
    obj.trainingId !== undefined ||
    obj.training_id !== undefined ||
    obj.startTime !== undefined ||
    obj.start_time !== undefined ||
    obj.trainingTime !== undefined ||
    obj.training_time !== undefined ||
    Array.isArray(obj.exercises) ||
    Array.isArray(obj.actionList) ||
    Array.isArray(obj.finishedReps) ||
    obj.totalDistance !== undefined ||
    obj.durationMin !== undefined ||
    Array.isArray(obj.sets)
  );
}

function findRecordArray(obj: Obj): { records: unknown[]; container: Obj } | null {
  for (const key of RECORD_ARRAY_KEYS) {
    if (Array.isArray(obj[key])) return { records: obj[key] as unknown[], container: obj };
  }
  const data = obj.data;
  if (Array.isArray(data)) return { records: data as unknown[], container: obj };
  if (isObj(data)) {
    for (const key of RECORD_ARRAY_KEYS) {
      if (Array.isArray(data[key])) return { records: data[key] as unknown[], container: data };
    }
  }
  if (looksLikeRecord(obj)) return { records: [obj], container: obj };
  return null;
}

function finalizeResult(base: SpeedianceImportResult, ctx: ParseContext, recordsCount: number): SpeedianceImportResult {
  const s = ctx.stats;
  s.records = recordsCount;
  s.duplicates = s.duplicateRecords + s.duplicateWorkouts + s.duplicateCardio;
  s.unmatchedExercises = base.unmatched.length;

  const units = [...ctx.unitsSeen];
  let weightUnit: WeightUnit = 'unknown';
  if (units.length === 1) weightUnit = units[0];
  else if (units.length > 1) {
    weightUnit = 'unknown';
    ctx.warnings.push(
      `Единицы веса в записях различаются (${units.join(', ')}) — вес приведён к кг там, где единица указана; проверьте данные.`,
    );
  } else if (ctx.opts.weightUnit === 'kg' || ctx.opts.weightUnit === 'lb') {
    weightUnit = ctx.opts.weightUnit;
  }
  s.weightUnit = weightUnit;

  if (units.includes('unknown')) {
    ctx.warnings.push(
      "Единица веса в JSON не указана (Speediance хранит вес в единицах профиля) — значения записаны как есть, без конвертации; передайте weightUnit: 'kg' или 'lb' для явного пересчёта.",
    );
  }
  if (s.convertedFromLbSets > 0) {
    ctx.warnings.push(`Веса пересчитаны из lb в кг: ${s.convertedFromLbSets} подходов.`);
  }
  if (s.rirMissingSets > 0) {
    ctx.warnings.push(`RIR/RPE отсутствуют у ${s.rirMissingSets} подходов — помечено rirMissing (не выдумано).`);
  }
  if (s.skippedSets > 0) ctx.warnings.push(`Пропущено невыполненных подходов: ${s.skippedSets}.`);
  if (s.unmatchedExercises > 0) {
    ctx.warnings.push(`Не сопоставлено с каталогом упражнений: ${s.unmatchedExercises} (см. unmatched).`);
  }
  if (s.duplicates > 0) {
    ctx.warnings.push(
      `Дублей пропущено: ${s.duplicates} (внутри файла: ${s.duplicateRecords}, уже в дневнике: ${s.duplicateWorkouts + s.duplicateCardio}).`,
    );
  }
  if (s.skippedRecords > 0) ctx.warnings.push(`Пропущено записей: ${s.skippedRecords} (см. errors).`);

  base.errors = ctx.errors;
  base.warnings = ctx.warnings;
  base.stats = s;
  return base;
}

// ═══════════════════════════════════════════════════════════════════════════
// Публичный API
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Разобрать JSON экспорта/выгрузки Speediance в формат дневника.
 *
 * Чистая функция без сети и хранилища; никогда не бросает исключений — ошибки входа
 * и пропущенные записи возвращаются в `errors`, честные оговорки — в `warnings`.
 *
 * @param input JSON-строка или уже разобранный объект/массив.
 * @param opts существующие записи дневника для дедупликации и явная единица веса.
 */
export function parseSpeedianceExport(
  input: string | unknown,
  opts: SpeedianceParseOptions = {},
): SpeedianceImportResult {
  let parsed: unknown = input;
  if (typeof input === 'string') {
    const text = input.replace(/^\uFEFF/, '').trim();
    if (!text) return emptyResult(['Пустой ввод: ожидается JSON экспорта Speediance.']);
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      const message =
        e && typeof e === 'object' && 'message' in e ? String((e as { message?: unknown }).message ?? '') : '';
      return emptyResult([`Неверный JSON${message ? `: ${message}` : ''}.`]);
    }
  } else if (input === undefined || input === null) {
    return emptyResult(['Пустой ввод: ожидается JSON экспорта Speediance.']);
  }

  let records: unknown[] | null = null;
  let globalSources: Obj[] = [];
  if (Array.isArray(parsed)) {
    records = parsed;
  } else if (isObj(parsed)) {
    const found = findRecordArray(parsed);
    if (found) {
      records = found.records;
      globalSources = found.container !== parsed ? [parsed, found.container] : [parsed];
    }
  }
  if (!records) {
    return emptyResult(['Не найден массив тренировок (workouts / history / sessions / records).']);
  }
  if (records.length === 0) {
    const res = emptyResult();
    res.warnings.push('Массив тренировок пуст.');
    return res;
  }

  const base = emptyResult();
  const ctx = createContext(opts, globalSources);
  const seenWorkouts = makeDedupIndex();
  const seenCardio = makeDedupIndex();

  records.forEach((rec, idx) => {
    const label = `Запись ${idx + 1}`;
    if (!isObj(rec)) {
      pushError(ctx, `${label}: не объект — пропущено.`);
      ctx.stats.skippedRecords++;
      return;
    }
    try {
      const sources = summarySources(rec);
      const actions = collectActions(rec);
      const kind = classifyRecord(sources, actions);
      if (kind === 'cardio') {
        const built = buildCardioEntry(rec, idx, sources, actions, ctx);
        if (!built) {
          ctx.stats.skippedRecords++;
          return;
        }
        const sig = safeCardioSignature(built.entry);
        if (cardioIndexHas(seenCardio, built.entry.id, built.trainingId, sig)) {
          ctx.stats.duplicateRecords++;
          return;
        }
        if (cardioIndexHas(ctx.existingCardio, built.entry.id, built.trainingId, sig)) {
          ctx.stats.duplicateCardio++;
          return;
        }
        addCardioToIndex(seenCardio, built.entry, built.trainingId, sig);
        base.cardio.push(built.entry);
        ctx.stats.cardio++;
        return;
      }
      if (kind === 'strength') {
        const built = buildStrengthWorkout(rec, idx, sources, actions, ctx);
        if (!built) {
          ctx.stats.skippedRecords++;
          return;
        }
        const sig = safeWorkoutSignature(built.workout);
        if (workoutIndexHas(seenWorkouts, built.workout.id, built.trainingId, sig)) {
          ctx.stats.duplicateRecords++;
          return;
        }
        if (workoutIndexHas(ctx.existingWorkouts, built.workout.id, built.trainingId, sig)) {
          ctx.stats.duplicateWorkouts++;
          return;
        }
        addWorkoutToIndex(seenWorkouts, built.workout, built.trainingId, sig);
        base.workouts.push(built.workout);
        for (const u of built.unmatched) {
          base.unmatched.push(u);
          if (!base.unknownExercises.includes(u.name)) base.unknownExercises.push(u.name);
        }
        applyWorkoutCounters(ctx, built);
        return;
      }
      pushError(ctx, `${label}${recordHint(sources)}: не найдены упражнения или кардио-данные — пропущено.`);
      ctx.stats.skippedRecords++;
    } catch (e) {
      pushError(ctx, `${label}: ошибка разбора — ${e instanceof Error ? e.message : 'неизвестная ошибка'}.`);
      ctx.stats.skippedRecords++;
    }
  });

  return finalizeResult(base, ctx, records.length);
}

/** Алиас имени для единообразия с `parseCardioJson` / `parseWorkoutCsvImport`. */
export const parseSpeedianceJson = parseSpeedianceExport;

/**
 * Чистый импорт в снимок дневника: разбирает JSON, отбрасывает дубли против текущих
 * `diary.workouts`/`diary.cardio` и возвращает новые записи + объединённые массивы.
 * В хранилище ничего не пишет (запись в дневник — на стороне вызывающего UI/движка).
 */
export function importSpeedianceToDiary(
  input: string | unknown,
  diary: SpeedianceDiarySnapshot = {},
  opts: Omit<SpeedianceParseOptions, 'existingWorkouts' | 'existingCardio'> = {},
): SpeedianceDiaryImportResult {
  const existingWorkouts = Array.isArray(diary.workouts) ? diary.workouts : [];
  const existingCardio = Array.isArray(diary.cardio) ? diary.cardio : [];
  const parsed = parseSpeedianceExport(input, { ...opts, existingWorkouts, existingCardio });
  return {
    ...parsed,
    mergedWorkouts: [...existingWorkouts, ...parsed.workouts],
    mergedCardio: [...existingCardio, ...parsed.cardio],
  };
}
