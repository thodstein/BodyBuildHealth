/**
 * diary-csv-presets.ts — CSV-пресеты дневника тренировок.
 *
 * Чистый модуль без UI и localStorage:
 *  • расширенный собственный экспорт (подходы: дата, тренировка, длительность,
 *    заметки, упражнение, порядок, вес, повторы, RPE/RIR, тип подхода, PR);
 *  • Strong/Hevy-подобные пресеты — «формат для переноса»: совместимость
 *    с целевым приложением не гарантируется и должна проверяться импортом;
 *  • импорт-маппер чужих CSV (Hevy / Strong / StrongLifts / FitNotes / наш):
 *    автоопределение заголовков, lbs→кг, RPE→RIR только если RPE задан
 *    (пустой RIR не выдумывается — ставится `rirMissing`), группировка
 *    подходов в тренировку по дате+названию, отчёт imported/skipped/duplicates.
 */
import type { StrengthLogEntry, WorkoutLog } from '../core/types';
import { KG_PER_LB } from '../core/profile-units';
import { isIsoDate } from '../core/local-date';
import { EXERCISE_CATALOG } from '../core/exercise-catalog';
import { epley1RM } from './e1rm';
import {
  SET_LIMITS,
  getISOWeekNumber,
  normalizeWorkoutSetType,
  workoutContentSignature,
  type WorkoutSetType,
} from './workout-logger.engine';

// ═══════════════════════════════════════════════════════════════════════════
// CSV-хелперы
// ═══════════════════════════════════════════════════════════════════════════

/** Ячейка CSV: гасит формульные инъекции (=,+,-,@) и экранирует кавычки/разделители. */
export function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function num2(n: number): string {
  if (!Number.isFinite(n)) return '';
  return String(Math.round(n * 100) / 100);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isoDateOf(value: unknown): string {
  const s = String(value ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
}

function workoutNameOf(w: WorkoutLog): string {
  return String(w?.split || '').trim() || 'Тренировка';
}

function workoutDurationOf(w: WorkoutLog): number | null {
  const d = Number(w?.duration);
  return Number.isFinite(d) && d > 0 ? Math.round(d) : null;
}

function setTypeOfSet(set: Record<string, unknown>): WorkoutSetType | undefined {
  const n = normalizeWorkoutSetType(set?.setType);
  if (n) return n;
  if (set?.isWarmup === true) return 'warmup';
  return undefined;
}

function rpeCell(set: Record<string, unknown>): string {
  const r = Number(set?.rpe);
  return Number.isFinite(r) && r > 0 ? num2(r) : '';
}

function rirCell(set: Record<string, unknown>): string {
  // rirMissing / отсутствие оценки — пустая ячейка, а не выдуманный 0/2.
  if (set?.rirMissing === true) return '';
  if (set?.rir === null || set?.rir === undefined || set?.rir === '') return '';
  const r = Number(set?.rir);
  return Number.isFinite(r) ? num2(r) : '';
}

function setOrderOfSet(set: Record<string, unknown>, index: number): number {
  const raw = Number(set?.setNumber);
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : index + 1;
}

// ═══════════════════════════════════════════════════════════════════════════
// Экспорт-пресеты
// ═══════════════════════════════════════════════════════════════════════════

export const EXTENDED_WORKOUT_CSV_HEADERS = [
  'date',
  'workoutId',
  'workoutName',
  'durationMin',
  'workoutNotes',
  'exercise',
  'setOrder',
  'weightKg',
  'reps',
  'rpe',
  'rir',
  'setType',
  'isWarmup',
  'setNotes',
  'isPR',
] as const;

/** Единица веса во всех CSV-экспортах — кг (канон хранения, независимо от единиц профиля). */
export const WORKOUT_CSV_WEIGHT_UNIT = 'kg' as const;
/** Явная пометка единиц для README/подсказок экспорта: веса и объёмы — в кг. */
export const WORKOUT_CSV_UNITS_NOTE = 'Все веса — в кг (kg); объёмы — в кг.';

/** Strong-подобный CSV: колонка веса явно помечена единицей — Weight (kg). */
export const STRONG_STYLE_CSV_HEADERS = [
  'Date',
  'Workout Name',
  'Duration',
  'Exercise Name',
  'Set Order',
  'Weight (kg)',
  'Reps',
  'RPE',
  'Notes',
  'Workout Notes',
] as const;

export const HEVY_STYLE_CSV_HEADERS = [
  'title',
  'start_time',
  'end_time',
  'duration',
  'description',
  'exercise_title',
  'set_index',
  'set_type',
  'weight_kg',
  'reps',
  'rpe',
  'notes',
] as const;

/** Расширенный собственный CSV: одна строка — один подход. Вес всегда в кг (`weightKg`). */
export function exportWorkoutsExtendedCsv(workouts: WorkoutLog[]): string {
  const rows: string[] = [EXTENDED_WORKOUT_CSV_HEADERS.join(',')];
  for (const w of Array.isArray(workouts) ? workouts : []) {
    if (!w || typeof w !== 'object') continue;
    const date = isoDateOf(w.date);
    const workoutName = workoutNameOf(w);
    const duration = workoutDurationOf(w);
    const workoutNotes = String(w.notes ?? '');
    const exercises = Array.isArray(w.exercises) ? w.exercises : [];
    for (const ex of exercises) {
      if (!ex || typeof ex !== 'object') continue;
      const exerciseName = String(ex.exerciseName || ex.exerciseId || '').trim();
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      sets.forEach((rawSet, idx) => {
        const s = rawSet as unknown as Record<string, unknown>;
        const setType = setTypeOfSet(s);
        const isWarmup = setType === 'warmup';
        rows.push(
          [
            csvEscape(date),
            csvEscape(w.id || ''),
            csvEscape(workoutName),
            duration === null ? '' : String(duration),
            csvEscape(workoutNotes),
            csvEscape(exerciseName),
            String(setOrderOfSet(s, idx)),
            num2(Number(s.weight) || 0),
            String(Math.max(0, Math.round(Number(s.reps) || 0))),
            rpeCell(s),
            rirCell(s),
            csvEscape(setType || 'work'),
            isWarmup ? '1' : '0',
            csvEscape(String(s.notes ?? '')),
            s.isPR === true ? '1' : '0',
          ].join(','),
        );
      });
    }
  }
  return rows.join('\n');
}

/**
 * Strong-подобный CSV (колонки вида Strong). Вес в кг — колонка `Weight (kg)`.
 * Это формат для переноса — не гарантированная совместимость с Strong.
 */
export function exportWorkoutsStrongStyleCsv(workouts: WorkoutLog[]): string {
  const rows: string[] = [STRONG_STYLE_CSV_HEADERS.join(',')];
  for (const w of Array.isArray(workouts) ? workouts : []) {
    if (!w || typeof w !== 'object') continue;
    const date = isoDateOf(w.date);
    const workoutName = workoutNameOf(w);
    const duration = workoutDurationOf(w);
    const workoutNotes = String(w.notes ?? '');
    for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
      if (!ex || typeof ex !== 'object') continue;
      const exerciseName = String(ex.exerciseName || ex.exerciseId || '').trim();
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      sets.forEach((rawSet, idx) => {
        const s = rawSet as unknown as Record<string, unknown>;
        rows.push(
          [
            csvEscape(date),
            csvEscape(workoutName),
            duration === null ? '' : String(duration),
            csvEscape(exerciseName),
            String(idx + 1),
            num2(Number(s.weight) || 0),
            String(Math.max(0, Math.round(Number(s.reps) || 0))),
            rpeCell(s),
            csvEscape(String(s.notes ?? '')),
            csvEscape(workoutNotes),
          ].join(','),
        );
      });
    }
  }
  return rows.join('\n');
}

/**
 * Hevy-подобный CSV (колонки вида Hevy). Вес в кг (`weight_kg`).
 * start_time = дата (время суток в дневнике не хранится).
 */
export function exportWorkoutsHevyStyleCsv(workouts: WorkoutLog[]): string {
  const rows: string[] = [HEVY_STYLE_CSV_HEADERS.join(',')];
  for (const w of Array.isArray(workouts) ? workouts : []) {
    if (!w || typeof w !== 'object') continue;
    const date = isoDateOf(w.date);
    const workoutName = workoutNameOf(w);
    const duration = workoutDurationOf(w);
    const workoutNotes = String(w.notes ?? '');
    for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
      if (!ex || typeof ex !== 'object') continue;
      const exerciseName = String(ex.exerciseName || ex.exerciseId || '').trim();
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      sets.forEach((rawSet, idx) => {
        const s = rawSet as unknown as Record<string, unknown>;
        const setType = setTypeOfSet(s);
        const hevyType =
          setType === 'warmup'
            ? 'warmup'
            : setType === 'drop'
              ? 'dropset'
              : setType === 'failure'
                ? 'failure'
                : 'normal';
        rows.push(
          [
            csvEscape(workoutName),
            csvEscape(date),
            '',
            duration === null ? '' : String(duration),
            csvEscape(workoutNotes),
            csvEscape(exerciseName),
            String(idx),
            hevyType,
            num2(Number(s.weight) || 0),
            String(Math.max(0, Math.round(Number(s.reps) || 0))),
            rpeCell(s),
            csvEscape(String(s.notes ?? '')),
          ].join(','),
        );
      });
    }
  }
  return rows.join('\n');
}

// ═══════════════════════════════════════════════════════════════════════════
// Импорт: разбор CSV и автоопределение формата
// ═══════════════════════════════════════════════════════════════════════════

export type WorkoutCsvFormat = 'extended' | 'legacy' | 'hevy' | 'strong' | 'stronglifts' | 'fitnotes' | 'unknown';

export const WORKOUT_CSV_FORMAT_LABEL_RU: Record<WorkoutCsvFormat, string> = {
  extended: 'Наш CSV (расширенный)',
  legacy: 'Наш CSV (старый)',
  hevy: 'Hevy-подобный CSV',
  strong: 'Strong-подобный CSV',
  stronglifts: 'StrongLifts-подобный CSV',
  fitnotes: 'FitNotes-подобный CSV',
  unknown: 'CSV (автоопределение)',
};

export interface WorkoutCsvImportOptions {
  /** Принудительная единица веса; по умолчанию — из заголовка/колонки unit, иначе кг. */
  weightUnit?: 'auto' | 'kg' | 'lb';
  /** Существующие тренировки: по ним считаются дубли (workoutContentSignature). */
  existingWorkouts?: WorkoutLog[];
}

export interface WorkoutCsvImportResult {
  format: WorkoutCsvFormat;
  formatLabel: string;
  headers: string[];
  /** Логическое поле → исходный заголовок (или null, если не найдено). */
  columns: Record<string, string | null>;
  workouts: WorkoutLog[];
  imported: { workouts: number; sets: number };
  /** Строки, которые не удалось разобрать (невалидные дата/вес/повторы и т.п.). */
  skipped: number;
  /** Всего дублей: строки внутри файла + тренировки, уже существующие в дневнике. */
  duplicates: number;
  duplicateRows: number;
  duplicateWorkouts: number;
  unknownExercises: string[];
  errors: string[];
  warnings: string[];
  /** Единица веса, которая реально применялась (lb — если были конвертированные строки). */
  weightUnit: 'kg' | 'lb';
  convertedFromLbRows: number;
  /** Сколько подходов получили RIR как 10−RPE. */
  rirFromRpe: number;
  /** Сколько подходов осталось без RIR (rirMissing). */
  rirMissing: number;
  rowsTotal: number;
}

function parseCsvTable(text: string): string[][] {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  if (!src.trim()) return [];
  // delimiter по первой строке (вне кавычек)
  let firstLineEnd = src.search(/\r?\n/);
  if (firstLineEnd < 0) firstLineEnd = src.length;
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQ = false;
  for (let i = 0; i < firstLineEnd; i++) {
    const ch = src[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ && (ch === ',' || ch === ';' || ch === '\t')) counts[ch] = (counts[ch] || 0) + 1;
  }
  const delimiter = ([';', '\t', ','] as const).reduce(
    (best, d) => (counts[d] > counts[best] ? d : best),
    ',' as ',' | ';' | '\t',
  );

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const pushCell = () => {
    row.push(cell);
    cell = '';
  };
  const pushRow = () => {
    pushCell();
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && cell === '') {
      quoted = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      pushCell();
      i += 1;
      continue;
    }
    if (ch === '\r' && src[i + 1] === '\n') {
      pushRow();
      i += 2;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      pushRow();
      i += 1;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (cell !== '' || row.length > 0) pushRow();
  return rows;
}

const normHeader = (h: string): string =>
  String(h ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');

const HEADER_ALIASES: Record<string, string[]> = {
  date: ['date', 'start time', 'starttime', 'workout date', 'workoutdate', 'day', 'дата'],
  workoutName: [
    'title',
    'workout name',
    'workoutname',
    'workout',
    'workout title',
    'workouttitle',
    'name',
    'тренировка',
  ],
  exercise: ['exercise title', 'exercise name', 'exercisename', 'exercise', 'упражнение'],
  setOrder: ['set index', 'setorder', 'set order', 'set', 'set number', 'set no', 'setnumber', 'порядок', 'подход'],
  weightKg: ['weight kg', 'weightkg', 'weight (kg)', 'вес кг'],
  weightLb: ['weight lbs', 'weight lb', 'weightlbs', 'weightlb', 'weight (lbs)', 'weight (lb)', 'lbs', 'lb', 'вес lb'],
  weight: ['weight', 'вес'],
  rpe: ['rpe'],
  rir: ['rir'],
  notes: ['notes', 'note', 'set notes', 'setnotes', 'exercise notes', 'заметки', 'заметка'],
  workoutNotes: ['workout notes', 'workoutnotes', 'workout note', 'description', 'workout description', 'комментарий'],
  setType: ['set type', 'settype', 'type', 'тип подхода'],
  isWarmup: ['is warmup', 'iswarmup', 'warmup', 'разминка'],
  unit: ['unit', 'units', 'weight unit', 'weightunit', 'единицы'],
  duration: [
    'duration',
    'duration min',
    'durationmin',
    'duration (min)',
    'duration minutes',
    'workout duration',
    'длительность',
  ],
  durationSec: ['duration seconds', 'durationseconds', 'duration (seconds)', 'duration sec', 'seconds', 'duration (s)'],
  reps: ['reps', 'rep', 'repeats', 'повторы', 'повторения'],
  category: ['category', 'muscle group', 'group', 'категория'],
};

function findHeader(norm: string[], aliases: string[]): number | undefined {
  for (let i = 0; i < norm.length; i++) if (aliases.includes(norm[i])) return i;
  return undefined;
}

function headerHasLb(header: string): boolean {
  return /(^|[^a-z])(lb|lbs|pound|pounds)([^a-z]|$)/i.test(header);
}

function headerHasKg(header: string): boolean {
  return /(^|[^a-z])(kg|kgs|kilogram|kilograms|кг)([^a-z]|$)/i.test(header);
}

function unitFromCell(raw: string): 'kg' | 'lb' | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (/(^|[^a-z])(lb|lbs|pound|pounds)([^a-z]|$)/.test(s)) return 'lb';
  if (/(^|[^a-z])(kg|kgs|kilogram|kilograms)([^a-z]|$)/.test(s) || s === 'кг') return 'kg';
  return null;
}

interface ResolvedColumns {
  date?: number;
  workoutName?: number;
  exercise?: number;
  setOrder?: number;
  reps?: number;
  weight?: number;
  weightHeaderUnit: 'kg' | 'lb' | null;
  weightAmbiguous: boolean;
  unit?: number;
  rpe?: number;
  rir?: number;
  notes?: number;
  workoutNotes?: number;
  setType?: number;
  isWarmup?: number;
  duration?: number;
  durationUnit: 'min' | 'sec';
}

function resolveColumns(headers: string[], forcedUnit: 'auto' | 'kg' | 'lb'): ResolvedColumns {
  const norm = headers.map(normHeader);
  const find = (key: keyof typeof HEADER_ALIASES) => findHeader(norm, HEADER_ALIASES[key]);
  const kgIdx = find('weightKg');
  const lbIdx = find('weightLb');
  const wIdx = find('weight');
  let weight: number | undefined;
  let weightHeaderUnit: 'kg' | 'lb' | null = null;
  let weightAmbiguous = false;
  if (kgIdx !== undefined) {
    weight = kgIdx;
    weightHeaderUnit = 'kg';
  } else if (lbIdx !== undefined) {
    weight = lbIdx;
    weightHeaderUnit = 'lb';
  } else if (wIdx !== undefined) {
    weight = wIdx;
    const h = String(headers[wIdx] ?? '');
    if (headerHasLb(h)) weightHeaderUnit = 'lb';
    else if (headerHasKg(h)) weightHeaderUnit = 'kg';
    else weightAmbiguous = forcedUnit === 'auto';
  }
  const durationSecIdx = find('durationSec');
  const durationIdx = durationSecIdx !== undefined ? durationSecIdx : find('duration');
  return {
    date: find('date'),
    workoutName: find('workoutName'),
    exercise: find('exercise'),
    setOrder: find('setOrder'),
    reps: find('reps'),
    weight,
    weightHeaderUnit,
    weightAmbiguous,
    unit: find('unit'),
    rpe: find('rpe'),
    rir: find('rir'),
    notes: find('notes'),
    workoutNotes: find('workoutNotes'),
    setType: find('setType'),
    isWarmup: find('isWarmup'),
    duration: durationIdx,
    durationUnit: durationSecIdx !== undefined ? 'sec' : 'min',
  };
}

function detectFormat(normHeaders: string[]): WorkoutCsvFormat {
  const has = (names: string[]) => names.some((n) => normHeaders.includes(n));
  if (
    has(['workoutid', 'setnotes', 'iswarmup', 'ispr']) ||
    (has(['workoutname']) && has(['weightkg']) && has(['setorder']))
  ) {
    return 'extended';
  }
  if (
    has(['exercise title', 'set index', 'start time']) ||
    (has(['title']) && has(['weight kg']) && has(['set index', 'set type']))
  ) {
    return 'hevy';
  }
  if (has(['exercise name', 'set order', 'workout name', 'workout notes'])) return 'strong';
  if (
    has(['date']) &&
    has(['exercise']) &&
    has(['set']) &&
    has(['weight', 'weight kg', 'weight lbs']) &&
    has(['reps'])
  ) {
    return 'legacy';
  }
  if (has(['workout']) && has(['exercise']) && has(['reps'])) return 'stronglifts';
  if (
    has(['category']) ||
    (has(['exercise']) && has(['date']) && has(['weight', 'weight kg', 'weight lbs']) && has(['reps']))
  ) {
    return 'fitnotes';
  }
  return 'unknown';
}

export interface DetectedWorkoutCsv {
  format: WorkoutCsvFormat;
  formatLabel: string;
  headers: string[];
  rowsTotal: number;
}

/** Быстрое определение формата CSV по заголовкам (без полного импорта). */
export function detectWorkoutCsvFormat(text: string): DetectedWorkoutCsv {
  const table = parseCsvTable(text);
  if (table.length === 0) {
    return { format: 'unknown', formatLabel: WORKOUT_CSV_FORMAT_LABEL_RU.unknown, headers: [], rowsTotal: 0 };
  }
  const headers = table[0].map((h) => String(h ?? '').trim());
  const format = detectFormat(headers.map(normHeader));
  return {
    format,
    formatLabel: WORKOUT_CSV_FORMAT_LABEL_RU[format],
    headers,
    rowsTotal: Math.max(0, table.length - 1),
  };
}

type BaseSet = StrengthLogEntry['sets'][number];
export interface ImportedWorkoutSet extends BaseSet {
  setType?: WorkoutSetType;
  isWarmup?: boolean;
  notes?: string;
}
export interface ImportedWorkoutExercise extends Omit<StrengthLogEntry, 'sets'> {
  sets: ImportedWorkoutSet[];
}

interface ParsedRow {
  date: string;
  workoutName: string;
  exerciseName: string;
  setOrder: number | null;
  weightKg: number;
  reps: number;
  rpe?: number;
  rir: number;
  rirMissing: boolean;
  setType?: WorkoutSetType;
  notes: string;
  durationMin: number;
  workoutNotes: string;
  rowIndex: number;
}

function parseRowDate(raw: string): string | null {
  const s = String(raw ?? '')
    .trim()
    .replace(/^\uFEFF/, '');
  if (!s) return null;
  const m = /^(\d{4})[-/](\d{2})[-/](\d{2})(?:$|[T\s])/.exec(s);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  return isIsoDate(iso) ? iso : null;
}

function parseSetTypeCell(raw: string): WorkoutSetType | undefined {
  const v = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!v) return undefined;
  if (v === 'normal' || v === 'regular' || v === 'work' || v === 'working' || v === 'обычный' || v === 'рабочий') {
    return undefined;
  }
  if (v === 'drop set' || v === 'drop-set' || v === 'дроп сет') return 'drop';
  const n = normalizeWorkoutSetType(v);
  if (!n || n === 'work') return undefined;
  return n;
}

function parseDurationMinutes(raw: string, unit: 'min' | 'sec'): number {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) return 0;
  const hms = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec)?)?$/.exec(s);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    const total = Number(hms[1] || 0) * 60 + Number(hms[2] || 0) + Number(hms[3] || 0) / 60;
    return Math.max(0, Math.round(total));
  }
  const n = Number(s.replace(',', '.'));
  if (Number.isFinite(n) && n >= 0) return Math.max(0, Math.round(unit === 'sec' ? n / 60 : n));
  return 0;
}

const CATALOG_NAMES = (() => {
  const set = new Set<string>();
  for (const e of EXERCISE_CATALOG as Array<{ id?: string; name?: string }>) {
    if (e?.name) set.add(String(e.name).trim().toLowerCase());
    if (e?.id) set.add(String(e.id).trim().toLowerCase());
  }
  return set;
})();

function shortHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function emptyResult(headers: string[], format: WorkoutCsvFormat): WorkoutCsvImportResult {
  return {
    format,
    formatLabel: WORKOUT_CSV_FORMAT_LABEL_RU[format],
    headers,
    columns: {},
    workouts: [],
    imported: { workouts: 0, sets: 0 },
    skipped: 0,
    duplicates: 0,
    duplicateRows: 0,
    duplicateWorkouts: 0,
    unknownExercises: [],
    errors: [],
    warnings: [],
    weightUnit: 'kg',
    convertedFromLbRows: 0,
    rirFromRpe: 0,
    rirMissing: 0,
    rowsTotal: 0,
  };
}

/**
 * Разобрать CSV тренировок (наш/Hevy/Strong/StrongLifts/FitNotes-подобный).
 * Чистая функция: ничего не пишет в хранилище.
 */
export function parseWorkoutCsvImport(text: string, opts: WorkoutCsvImportOptions = {}): WorkoutCsvImportResult {
  const forcedUnit = opts.weightUnit ?? 'auto';
  const table = parseCsvTable(text);
  if (table.length === 0) {
    const res = emptyResult([], 'unknown');
    res.errors = ['Пустой CSV.'];
    return res;
  }
  const headers = table[0].map((h) => String(h ?? '').trim());
  const norm = headers.map(normHeader);
  const format = detectFormat(norm);
  const cols = resolveColumns(headers, forcedUnit);
  const headerByLogical: Record<string, string | null> = {
    date: cols.date !== undefined ? headers[cols.date] : null,
    workoutName: cols.workoutName !== undefined ? headers[cols.workoutName] : null,
    exercise: cols.exercise !== undefined ? headers[cols.exercise] : null,
    setOrder: cols.setOrder !== undefined ? headers[cols.setOrder] : null,
    weight: cols.weight !== undefined ? headers[cols.weight] : null,
    reps: cols.reps !== undefined ? headers[cols.reps] : null,
    rpe: cols.rpe !== undefined ? headers[cols.rpe] : null,
    rir: cols.rir !== undefined ? headers[cols.rir] : null,
    notes: cols.notes !== undefined ? headers[cols.notes] : null,
    workoutNotes: cols.workoutNotes !== undefined ? headers[cols.workoutNotes] : null,
    setType: cols.setType !== undefined ? headers[cols.setType] : null,
    isWarmup: cols.isWarmup !== undefined ? headers[cols.isWarmup] : null,
    duration: cols.duration !== undefined ? headers[cols.duration] : null,
  };

  const warnings: string[] = [];
  const errors: string[] = [];
  const rows = table.slice(1).filter((row) => row.some((c) => String(c ?? '').trim() !== ''));

  if (cols.date === undefined || cols.exercise === undefined || cols.reps === undefined) {
    return {
      ...emptyResult(headers, format),
      columns: headerByLogical,
      rowsTotal: rows.length,
      errors: [
        'Не найдены обязательные колонки: date, exercise (exercise_title/Exercise Name/Exercise) и reps (Reps).',
      ],
    };
  }
  if (cols.weight === undefined) {
    warnings.push('Колонка веса не найдена — вес считается 0 (собственный вес).');
  }
  if (cols.weight !== undefined && cols.weightAmbiguous && forcedUnit === 'auto') {
    warnings.push(
      'Единица веса не указана в заголовке — значения считаются в кг (lbs пересчитываются, если единица указана в заголовке или колонке).',
    );
  }
  if (cols.rir === undefined && cols.rpe === undefined) {
    warnings.push('RIR/RPE не найдены — RIR не выдумывается, подходы помечаются rirMissing.');
  }

  const getCell = (row: string[], idx: number | undefined): string =>
    idx !== undefined && idx >= 0 ? String(row[idx] ?? '').trim() : '';

  const parsedRows: ParsedRow[] = [];
  const seenRowKeys = new Set<string>();
  let duplicateRows = 0;
  let skipped = 0;
  let convertedFromLbRows = 0;
  let rirFromRpe = 0;
  let rirMissingCount = 0;
  let rpeIgnoredWarned = 0;

  rows.forEach((row, ri) => {
    const lineNo = ri + 2;
    const pushError = (msg: string) => {
      skipped++;
      if (errors.length < 100) errors.push(`Строка ${lineNo}: ${msg}`);
    };
    const date = parseRowDate(getCell(row, cols.date));
    if (!date) {
      pushError('дата не YYYY-MM-DD.');
      return;
    }
    const exerciseName = getCell(row, cols.exercise);
    if (!exerciseName) {
      pushError('пустое упражнение.');
      return;
    }
    const repsNum = Number(getCell(row, cols.reps).replace(',', '.'));
    const reps = Math.round(repsNum);
    if (!Number.isFinite(repsNum) || !Number.isInteger(reps) || reps <= 0 || reps > SET_LIMITS.maxReps) {
      pushError(`повторения вне лимита (1..${SET_LIMITS.maxReps}).`);
      return;
    }
    const weightRaw = getCell(row, cols.weight);
    const weightNum = weightRaw === '' ? 0 : Number(weightRaw.replace(',', '.'));
    if (!Number.isFinite(weightNum) || weightNum < 0) {
      pushError('вес не число.');
      return;
    }
    let rowUnit: 'kg' | 'lb';
    if (forcedUnit !== 'auto') rowUnit = forcedUnit;
    else {
      const cellUnit = cols.unit !== undefined ? unitFromCell(getCell(row, cols.unit)) : null;
      rowUnit = cellUnit ?? cols.weightHeaderUnit ?? 'kg';
    }
    const weightKg = round2(rowUnit === 'lb' ? weightNum * KG_PER_LB : weightNum);
    if (rowUnit === 'lb') convertedFromLbRows++;
    if (weightKg > SET_LIMITS.maxWeightKg) {
      pushError(`вес вне лимита (0..${SET_LIMITS.maxWeightKg} кг).`);
      return;
    }

    const rpeRaw = getCell(row, cols.rpe);
    let rpe: number | undefined;
    if (rpeRaw !== '') {
      const n = Number(rpeRaw.replace(',', '.'));
      if (Number.isFinite(n) && n > 0 && n <= 10) rpe = n;
      else if (Number.isFinite(n) && n !== 0 && rpeIgnoredWarned < 5) {
        rpeIgnoredWarned++;
        warnings.push(`Строка ${lineNo}: RPE ${rpeRaw} вне 1..10 — игнорировано.`);
      }
    }
    const rirRaw = getCell(row, cols.rir);
    let rir: number;
    let rirMissing: boolean;
    if (rirRaw !== '') {
      const n = Number(rirRaw.replace(',', '.'));
      if (Number.isFinite(n) && n >= 0 && n <= 10) {
        rir = round2(n);
        rirMissing = false;
      } else if (rpe !== undefined) {
        rir = Math.max(0, Math.min(10, round2(10 - rpe)));
        rirMissing = false;
        rirFromRpe++;
      } else {
        rir = 0;
        rirMissing = true;
      }
    } else if (rpe !== undefined) {
      // RIR = 10 − RPE только когда RPE реально задан.
      rir = Math.max(0, Math.min(10, round2(10 - rpe)));
      rirMissing = false;
      rirFromRpe++;
    } else {
      // Не выдумываем RIR: 0 — заполнитель обязательного поля + rirMissing.
      rir = 0;
      rirMissing = true;
    }
    if (rirMissing) rirMissingCount++;

    let setType = parseSetTypeCell(getCell(row, cols.setType));
    if (!setType && cols.isWarmup !== undefined) {
      const w = getCell(row, cols.isWarmup).toLowerCase();
      if (w === '1' || w === 'true' || w === 'yes' || w === 'да') setType = 'warmup';
    }

    const setOrderRaw = getCell(row, cols.setOrder);
    let setOrder: number | null = null;
    if (setOrderRaw !== '') {
      const n = Number(setOrderRaw);
      if (Number.isFinite(n) && n >= 0) setOrder = Math.round(n);
    }

    const notes = getCell(row, cols.notes);
    const workoutName = getCell(row, cols.workoutName) || 'Тренировка';
    const durationMin = parseDurationMinutes(getCell(row, cols.duration), cols.durationUnit);
    const workoutNotes = getCell(row, cols.workoutNotes);

    // Дубли строк: только при явном номере подхода и полном совпадении содержимого.
    if (setOrder !== null) {
      const dupKey = `${date}|${workoutName.toLowerCase()}|${exerciseName.toLowerCase()}|${setOrder}|${weightKg}|${reps}|${rpe ?? ''}|${rirMissing ? '' : rir}`;
      if (seenRowKeys.has(dupKey)) {
        duplicateRows++;
        return;
      }
      seenRowKeys.add(dupKey);
    }

    parsedRows.push({
      date,
      workoutName,
      exerciseName,
      setOrder,
      weightKg,
      reps,
      rpe,
      rir,
      rirMissing,
      setType,
      notes,
      durationMin,
      workoutNotes,
      rowIndex: ri,
    });
  });

  // Группировка: дата + название тренировки → упражнения (по имени) → подходы.
  const groups = new Map<
    string,
    { date: string; name: string; rows: ParsedRow[]; durationMin: number; workoutNotes: string }
  >();
  for (const r of parsedRows) {
    const key = `${r.date}|${r.workoutName.toLowerCase()}`;
    let g = groups.get(key);
    if (!g) {
      g = { date: r.date, name: r.workoutName, rows: [], durationMin: r.durationMin, workoutNotes: r.workoutNotes };
      groups.set(key, g);
    }
    if (!g.durationMin && r.durationMin) g.durationMin = r.durationMin;
    if (!g.workoutNotes && r.workoutNotes) g.workoutNotes = r.workoutNotes;
    g.rows.push(r);
  }

  const existingSigs = new Set<string>();
  for (const w of Array.isArray(opts.existingWorkouts) ? opts.existingWorkouts : []) {
    try {
      existingSigs.add(workoutContentSignature(w));
    } catch {
      /* ignore */
    }
  }

  const workouts: WorkoutLog[] = [];
  const unknownSet = new Set<string>();
  let duplicateWorkouts = 0;

  for (const g of groups.values()) {
    if (g.rows.length === 0) continue;
    const exMap = new Map<string, { name: string; rows: ParsedRow[] }>();
    for (const r of g.rows) {
      const k = r.exerciseName.toLowerCase();
      let ex = exMap.get(k);
      if (!ex) {
        ex = { name: r.exerciseName, rows: [] };
        exMap.set(k, ex);
      }
      ex.rows.push(r);
      if (!CATALOG_NAMES.has(r.exerciseName.toLowerCase())) unknownSet.add(r.exerciseName);
    }

    const exercises: ImportedWorkoutExercise[] = [];
    let exIdx = 0;
    for (const ex of exMap.values()) {
      const sorted = [...ex.rows].sort((a, b) => {
        const ao = a.setOrder ?? Number.MAX_SAFE_INTEGER;
        const bo = b.setOrder ?? Number.MAX_SAFE_INTEGER;
        return ao - bo || a.rowIndex - b.rowIndex;
      });
      const sets: ImportedWorkoutSet[] = sorted.map((r) => ({
        weight: r.weightKg,
        reps: r.reps,
        rir: r.rir,
        ...(r.rpe !== undefined ? { rpe: r.rpe } : {}),
        ...(r.rirMissing ? { rirMissing: true } : {}),
        ...(r.setType && r.setType !== 'work' ? { setType: r.setType } : {}),
        ...(r.setType === 'warmup' ? { isWarmup: true } : {}),
        ...(r.notes ? { notes: r.notes } : {}),
      }));
      const workSets = sets.filter((s) => s.setType !== 'warmup');
      const volumeSets = workSets.length > 0 ? workSets : sets;
      const totalVolume = volumeSets.reduce((sum, s) => sum + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0);
      const estimated1RM = volumeSets.reduce(
        (best, s) => Math.max(best, epley1RM(Number(s.weight) || 0, Number(s.reps) || 0)),
        0,
      );
      exercises.push({
        id: `imp_${g.date}_${exIdx}`,
        date: g.date,
        exerciseId: ex.name,
        exerciseName: ex.name,
        sets,
        totalVolume,
        estimated1RM,
        isCompound: false,
      });
      exIdx++;
    }

    const signature = workoutContentSignature({ date: g.date, exercises });
    if (existingSigs.has(signature)) {
      duplicateWorkouts++;
      continue;
    }
    const workoutId = `imp_${g.date}_${shortHash(`${g.name}|${signature}`)}`;
    const workout: WorkoutLog = {
      id: workoutId,
      date: g.date,
      duration: g.durationMin,
      exercises,
      overallRPE: 0,
      recoveryBefore: 0,
      split: g.name,
      weekNumber: getISOWeekNumber(g.date),
      source: 'csv_import',
      notes: g.workoutNotes,
    };
    workouts.push(workout);
  }

  if (skipped > 0) warnings.push(`Пропущено строк: ${skipped} (см. ошибки).`);
  if (duplicateRows > 0) warnings.push(`Дублей строк внутри файла: ${duplicateRows}.`);
  if (duplicateWorkouts > 0) warnings.push(`Тренировок уже есть в дневнике: ${duplicateWorkouts}.`);
  if (rirMissingCount > 0)
    warnings.push(`RIR отсутствует у ${rirMissingCount} подходов — помечено rirMissing (не выдумано).`);
  if (convertedFromLbRows > 0) warnings.push(`Пересчитано из lb в кг: ${convertedFromLbRows} подходов.`);

  const setsCount = workouts.reduce((sum, w) => sum + w.exercises.reduce((s, e) => s + e.sets.length, 0), 0);

  return {
    ...emptyResult(headers, format),
    columns: headerByLogical,
    rowsTotal: rows.length,
    workouts,
    imported: { workouts: workouts.length, sets: setsCount },
    skipped,
    duplicates: duplicateRows + duplicateWorkouts,
    duplicateRows,
    duplicateWorkouts,
    unknownExercises: [...unknownSet],
    errors,
    warnings,
    weightUnit: convertedFromLbRows > 0 ? 'lb' : 'kg',
    convertedFromLbRows,
    rirFromRpe,
    rirMissing: rirMissingCount,
  };
}
