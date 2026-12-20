/**
 * diary-backup-v2.ts — полный бэкап дневника тренировок (схема he.diary.backup v2),
 * превью/применение импорта с откатом и ZIP-выгрузка «всё сразу».
 *
 * Принципы:
 *  • читаем только белый список пользовательских разделов дневника — никаких
 *    токенов/паролей/auth-ключей/PIN-локов (он просто не входит в whitelist);
 *  • каждое чтение из localStorage/IDB обёрнуто в try/catch: битые данные → пустые
 *    значения, без падений;
 *  • checksum — детерминированный sha256 по каноническому JSON `data` (чистый JS,
 *    без Node crypto — работает в WebView/браузере);
 *  • импорт: validate → plan (dry-run added/updated/skipped/conflicts) → apply через
 *    единые слои с авто-снимком для отката; ошибка квоты/валидации → НЕ «успех»,
 *    а откат и честный результат;
 *  • v1 читается, честно помечается неполным и сообщает, каких разделов нет.
 */
import { zipSync, strToU8 } from 'fflate';
import type { WorkoutLog } from '../core/types';
import { localIsoDate } from '../core/local-date';
import { normalizeProfileUnits, getProfileUnits, type ProfileUnits } from '../core/profile-units';
import { updateSection } from '../core/profile-manager';
import packageJson from '../../package.json';
import { readDiaryEntries, readJSONSafe } from './diary-storage';
import { loadMeasurements, saveMeasurement, type BodyMeasurement } from './log-analytics-progression.engine';
import {
  getWeightLog,
  getWeightLogArchived,
  saveWeightLog,
  normalizeWeightEntry,
  type WeightEntry,
} from './profile-store';
import { loadWarmupLog, upsertWarmupLog, sanitizeWarmupLog, type WarmupLogEntry } from './warmup.engine';
import { loadCooldownLog, upsertCooldownLog, sanitizeCooldownLog, type CooldownLogEntry } from './cooldown.engine';
import { loadStretchLog, upsertStretchLog, sanitizeStretchLog, type StretchLogEntry } from './stretch-session.engine';
import { loadCheckins, upsertCheckin, sanitizeCheckin, type MindsetCheckin } from './mindset-protocol.engine';
import {
  loadMobilityCheckins,
  upsertMobilityCheckin,
  sanitizeMobilityCheckin,
  type MobilityCheckin,
} from './mobility-protocol.engine';
import { loadMMCLog, type MMCSetEntry } from './mmc-tracking.engine';
import { readCoachNotes, writeCoachNotesChecked, parseCoachNotes, type CoachNote } from './coach/coach-notes.engine';
import { strengthDiary, sessionToWorkoutLog } from './strength-diary.engine';
import { loadSessions } from './workout-logger.engine';
import { exportWorkoutsExtendedCsv, csvEscape } from './diary-csv-presets';
import {
  ROUTINE_TEMPLATES_KEY,
  ROUTINE_TEMPLATES_LIMIT,
  loadRoutineTemplates,
  normalizeRoutineTemplate,
  saveRoutineTemplates,
  type RoutineTemplate,
} from './routine-templates.engine';

// ═══════════════════════════════════════════════════════════════════════════
// Константы и типы
// ═══════════════════════════════════════════════════════════════════════════

export const DIARY_BACKUP_SCHEMA = 'he.diary.backup';
export const DIARY_BACKUP_VERSION = 2;
export const DIARY_ZIP_SCHEMA = 'he.diary.zip';
export const DIARY_ROLLBACK_KEY = 'he_diary_import_rollback_v1';

const LS_KEYS = {
  reports: 'he_training_reports',
  rirCalibration: 'he_rir_calibration',
  mmc: 'he_mmc_log',
  sleepDiary: 'he_sleep_diary',
  readinessHistory: 'he_readiness_history',
  plCheckin: 'he_pl_checkin',
  checkinLatest: 'he_checkin_latest',
  coachNotes: 'he_coach_notes',
  weightLog: 'he_weight_log',
  weightArchive: 'he_weight_log_archive',
  warmup: 'he_warmup_diary',
  cooldown: 'he_cooldown_diary',
  stretch: 'he_stretch_sessions',
  mindset: 'he_mindset_checks',
  mobility: 'he_mobility_checks',
  routineTemplates: ROUTINE_TEMPLATES_KEY,
} as const;

/** Ключи localStorage, которые импорт может менять и которые откатываются снимком. */
const ROLLBACK_KEYS: string[] = [
  LS_KEYS.weightLog,
  LS_KEYS.weightArchive,
  LS_KEYS.reports,
  LS_KEYS.rirCalibration,
  LS_KEYS.mmc,
  LS_KEYS.warmup,
  LS_KEYS.cooldown,
  LS_KEYS.stretch,
  LS_KEYS.mindset,
  LS_KEYS.mobility,
  LS_KEYS.sleepDiary,
  LS_KEYS.coachNotes,
  'he_coach_notes_damaged',
  LS_KEYS.readinessHistory,
  LS_KEYS.plCheckin,
  LS_KEYS.checkinLatest,
  LS_KEYS.routineTemplates,
];

export interface DiaryCheckinsBackup {
  readinessHistory: unknown[];
  plCheckin: unknown | null;
  latest: unknown | null;
}

export interface DiaryBackupV2Settings {
  preferredUnits?: ProfileUnits;
}

export interface DiaryBackupV2Data {
  workouts: WorkoutLog[];
  measurements: BodyMeasurement[];
  weightLog: WeightEntry[];
  reports: unknown[];
  rirCalibration: unknown[] | null;
  mmc: MMCSetEntry[];
  warmupDiary: WarmupLogEntry[];
  cooldownDiary: CooldownLogEntry[];
  stretchSessions: StretchLogEntry[];
  mindsetChecks: MindsetCheckin[];
  mobilityChecks: MobilityCheckin[];
  sleepDiary: unknown[];
  notes: CoachNote[];
  checkins: DiaryCheckinsBackup;
  settings: DiaryBackupV2Settings;
  routineTemplates: RoutineTemplate[];
}

export interface DiaryBackupCounts {
  workouts: number;
  sets: number;
  measurements: number;
  weightLog: number;
  reports: number;
  rirCalibration: number;
  mmc: number;
  warmupDiary: number;
  cooldownDiary: number;
  stretchSessions: number;
  mindsetChecks: number;
  mobilityChecks: number;
  sleepDiary: number;
  notes: number;
  checkins: number;
  routineTemplates: number;
}

export interface DiaryBackupV2 {
  schema: typeof DIARY_BACKUP_SCHEMA;
  version: typeof DIARY_BACKUP_VERSION;
  appVersion: string;
  exportedAt: string;
  counts: DiaryBackupCounts;
  checksum: string;
  data: DiaryBackupV2Data;
}

export interface DiaryHubLike {
  getWorkoutLogs?: () => Promise<WorkoutLog[]>;
  saveWorkoutLog?: (workout: WorkoutLog) => Promise<void>;
  updateWorkoutLog?: (workout: WorkoutLog) => Promise<void>;
  deleteWorkoutLog?: (id: string) => Promise<boolean | void>;
  saveStrengthLog?: (entry: unknown) => Promise<void>;
}

export interface DiaryBackupSources {
  workouts?: WorkoutLog[];
  measurements?: BodyMeasurement[];
  weightLog?: WeightEntry[];
  reports?: unknown[];
  diary?: DiaryHubLike | null;
  preferredUnits?: ProfileUnits;
  appVersion?: string;
  exportedAt?: string | Date;
}

// ═══════════════════════════════════════════════════════════════════════════
// Безопасный доступ к localStorage
// ═══════════════════════════════════════════════════════════════════════════

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage;
  } catch {
    return false;
  }
}

function lsGet(key: string): string | null {
  try {
    return hasLocalStorage() ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function lsSetChecked(key: string, value: string): void {
  if (!hasLocalStorage()) throw new Error('localStorage недоступен');
  localStorage.setItem(key, value);
  if (localStorage.getItem(key) !== value) throw new Error(`Не удалось записать ${key} (квота/хранилище)`);
}

function lsRemoveChecked(key: string): void {
  if (!hasLocalStorage()) throw new Error('localStorage недоступен');
  localStorage.removeItem(key);
  if (localStorage.getItem(key) !== null) throw new Error(`Не удалось удалить ${key}`);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isoDate10(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// ═══════════════════════════════════════════════════════════════════════════
// sha256 (чистый JS) + канонический JSON
// ═══════════════════════════════════════════════════════════════════════════

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
];

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** SHA-256 строки (UTF-8) или байтов → hex. Детерминированно, без Node crypto. */
export function sha256Hex(input: string | Uint8Array): string {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const len = data.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(data);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  const bitLen = len * 8;
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  view.setUint32(total - 8, hi);
  view.setUint32(total - 4, lo);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  for (let chunk = 0; chunk < total; chunk += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(chunk + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0],
      b = h[1],
      c = h[2],
      d = h[3],
      e = h[4],
      f = h[5],
      g = h[6],
      hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  return Array.from(h)
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

/** Канонический JSON (ключи объектов отсортированы) — стабильная основа checksum. */
export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return 'null';
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return '[' + value.map((v) => canonicalJson(v === undefined ? null : v)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k])).join(',') + '}';
}

function checksumOfData(data: unknown): string {
  return `sha256:${sha256Hex(canonicalJson(data))}`;
}

function shortHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// ═══════════════════════════════════════════════════════════════════════════
// Нормализация разделов
// ═══════════════════════════════════════════════════════════════════════════

function normalizeWorkoutList(raw: unknown): WorkoutLog[] {
  if (!Array.isArray(raw)) return [];
  const out: WorkoutLog[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const date = isoDate10(item.date);
    if (!date) continue;
    const exercisesRaw = Array.isArray(item.exercises) ? item.exercises : [];
    const exercises = exercisesRaw.filter(isPlainObject).map((e) => ({
      ...e,
      sets: Array.isArray(e.sets) ? e.sets.filter(isPlainObject).map((s) => ({ ...s })) : [],
    }));
    const base = item as unknown as WorkoutLog;
    out.push({
      ...base,
      id: typeof base.id === 'string' && base.id ? base.id : `imp_${date}_${shortHash(canonicalJson(item))}`,
      date,
      exercises: exercises as unknown as WorkoutLog['exercises'],
    });
  }
  return out;
}

function normalizeMeasurementList(raw: unknown): BodyMeasurement[] {
  if (!Array.isArray(raw)) return [];
  const out: BodyMeasurement[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const date = isoDate10(item.date);
    if (!date) continue;
    out.push({ ...(item as unknown as BodyMeasurement), date });
  }
  return out;
}

function normalizeWeightList(raw: unknown): WeightEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WeightEntry[] = [];
  for (const item of raw) {
    const n = normalizeWeightEntry(item);
    if (n) out.push({ ...n, date: n.date.slice(0, 10) });
  }
  return out;
}

function normalizeObjects(raw: unknown): Record<string, unknown>[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isPlainObject).map((o) => ({ ...o }));
}

function normalizeSleepList(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e) => isPlainObject(e) && !!isoDate10(e.date)).map((e) => ({ ...e }));
}

function normalizeCheckinsBundle(raw: unknown): DiaryCheckinsBackup {
  const obj: Record<string, unknown> = isPlainObject(raw) ? raw : {};
  const readinessHistory = Array.isArray(obj.readinessHistory)
    ? obj.readinessHistory.filter((e) => isPlainObject(e) && !!isoDate10(e.date)).map((e) => ({ ...e }))
    : [];
  const plCheckin = isPlainObject(obj.plCheckin) ? { ...obj.plCheckin } : null;
  const latest = isPlainObject(obj.latest) ? { ...obj.latest } : null;
  return { readinessHistory, plCheckin, latest };
}

function normalizeSettings(raw: unknown): DiaryBackupV2Settings {
  if (!isPlainObject(raw)) return {};
  const out: DiaryBackupV2Settings = {};
  if (raw.preferredUnits === 'metric' || raw.preferredUnits === 'imperial') out.preferredUnits = raw.preferredUnits;
  return out;
}

function normalizeRoutineTemplateList(raw: unknown): RoutineTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: RoutineTemplate[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    let tpl: RoutineTemplate | null = null;
    try {
      tpl = normalizeRoutineTemplate(item);
    } catch {
      tpl = null;
    }
    if (!tpl || seen.has(tpl.id)) continue;
    seen.add(tpl.id);
    out.push(tpl);
    if (out.length >= ROUTINE_TEMPLATES_LIMIT) break;
  }
  return out;
}

function readRoutineTemplates(): RoutineTemplate[] {
  try {
    if (!hasLocalStorage()) return [];
    return normalizeRoutineTemplateList(loadRoutineTemplates());
  } catch {
    return [];
  }
}

function mergeWeightLogs(archived: WeightEntry[], current: WeightEntry[]): WeightEntry[] {
  const byDate = new Map<string, WeightEntry>();
  for (const e of archived) if (e?.date) byDate.set(e.date, e);
  for (const e of current) if (e?.date) byDate.set(e.date, e);
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function safeReadArray(key: string): unknown[] {
  try {
    return readDiaryEntries<unknown>(key);
  } catch {
    return [];
  }
}

function readRirCalibration(): unknown[] | null {
  try {
    const v = readJSONSafe<unknown>(LS_KEYS.rirCalibration, null);
    return Array.isArray(v) ? v.filter(isPlainObject) : null;
  } catch {
    return null;
  }
}

function readObjectOrNull(key: string): Record<string, unknown> | null {
  try {
    const v = readJSONSafe<unknown>(key, null);
    return isPlainObject(v) ? { ...v } : null;
  } catch {
    return null;
  }
}

function readReadinessHistory(): unknown[] {
  return safeReadArray(LS_KEYS.readinessHistory).filter((e) => isPlainObject(e) && !!isoDate10(e.date));
}

function getStorageLike(): Storage | null {
  try {
    return hasLocalStorage() ? localStorage : null;
  } catch {
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Сбор данных и сборка бэкапа
// ═══════════════════════════════════════════════════════════════════════════

async function resolveWorkoutsStrict(sources?: DiaryBackupSources): Promise<WorkoutLog[]> {
  if (sources && Array.isArray(sources.workouts)) return normalizeWorkoutList(sources.workouts);
  const diary = sources?.diary ?? (strengthDiary as unknown as DiaryHubLike);
  if (diary && typeof diary.getWorkoutLogs === 'function') {
    const logs = await diary.getWorkoutLogs();
    return normalizeWorkoutList(logs);
  }
  return normalizeWorkoutList(loadSessions().map(sessionToWorkoutLog));
}

/** Собрать все пользовательские разделы дневника (без секретов/токенов). */
export async function collectDiaryData(sources: DiaryBackupSources = {}): Promise<DiaryBackupV2Data> {
  let workouts: WorkoutLog[] = [];
  try {
    workouts = await resolveWorkoutsStrict(sources);
  } catch {
    workouts = normalizeWorkoutList(loadSessions().map(sessionToWorkoutLog));
  }
  const measurements = (() => {
    if (Array.isArray(sources.measurements)) return normalizeMeasurementList(sources.measurements);
    try {
      return normalizeMeasurementList(loadMeasurements());
    } catch {
      return [];
    }
  })();
  const weightLog = (() => {
    if (Array.isArray(sources.weightLog)) return normalizeWeightList(sources.weightLog);
    try {
      return mergeWeightLogs(normalizeWeightList(getWeightLogArchived()), normalizeWeightList(getWeightLog()));
    } catch {
      return [];
    }
  })();
  const reports = Array.isArray(sources.reports)
    ? normalizeObjects(sources.reports)
    : normalizeObjects(safeReadArray(LS_KEYS.reports));
  let rirCalibration: unknown[] | null = null;
  try {
    rirCalibration = readRirCalibration();
  } catch {
    rirCalibration = null;
  }
  const mmc = (() => {
    try {
      const log = loadMMCLog();
      return Array.isArray(log) ? log.filter(isPlainObject) : [];
    } catch {
      return [];
    }
  })();
  const warmupDiary = (() => {
    try {
      return loadWarmupLog();
    } catch {
      return [];
    }
  })();
  const cooldownDiary = (() => {
    try {
      return loadCooldownLog();
    } catch {
      return [];
    }
  })();
  const stretchSessions = (() => {
    try {
      return loadStretchLog();
    } catch {
      return [];
    }
  })();
  const mindsetChecks = (() => {
    try {
      return loadCheckins();
    } catch {
      return [];
    }
  })();
  const mobilityChecks = (() => {
    try {
      return loadMobilityCheckins();
    } catch {
      return [];
    }
  })();
  const sleepDiary = normalizeSleepList(safeReadArray(LS_KEYS.sleepDiary));
  const notes = (() => {
    try {
      return readCoachNotes(getStorageLike()).items;
    } catch {
      return [];
    }
  })();
  const checkins: DiaryCheckinsBackup = {
    readinessHistory: readReadinessHistory().map((e) => ({ ...(e as Record<string, unknown>) })),
    plCheckin: readObjectOrNull(LS_KEYS.plCheckin),
    latest: readObjectOrNull(LS_KEYS.checkinLatest),
  };
  const settings: DiaryBackupV2Settings = {
    preferredUnits:
      sources.preferredUnits === 'imperial' || sources.preferredUnits === 'metric'
        ? normalizeProfileUnits(sources.preferredUnits)
        : getProfileUnits(),
  };
  const routineTemplates = (() => {
    try {
      return readRoutineTemplates();
    } catch {
      return [];
    }
  })();

  return {
    workouts,
    measurements,
    weightLog,
    reports,
    rirCalibration,
    mmc,
    warmupDiary,
    cooldownDiary,
    stretchSessions,
    mindsetChecks,
    mobilityChecks,
    sleepDiary,
    notes,
    checkins,
    settings,
    routineTemplates,
  };
}

export function countDiaryData(data: Partial<DiaryBackupV2Data> | null | undefined): DiaryBackupCounts {
  const d = data || {};
  const workouts = Array.isArray(d.workouts) ? d.workouts : [];
  const sets = workouts.reduce(
    (sum, w) =>
      sum +
      (Array.isArray(w?.exercises)
        ? w.exercises.reduce((s, e) => s + (Array.isArray(e?.sets) ? e.sets.length : 0), 0)
        : 0),
    0,
  );
  const checkins = normalizeCheckinsBundle(d.checkins);
  return {
    workouts: workouts.length,
    sets,
    measurements: Array.isArray(d.measurements) ? d.measurements.length : 0,
    weightLog: Array.isArray(d.weightLog) ? d.weightLog.length : 0,
    reports: Array.isArray(d.reports) ? d.reports.length : 0,
    rirCalibration: Array.isArray(d.rirCalibration) ? d.rirCalibration.length : 0,
    mmc: Array.isArray(d.mmc) ? d.mmc.length : 0,
    warmupDiary: Array.isArray(d.warmupDiary) ? d.warmupDiary.length : 0,
    cooldownDiary: Array.isArray(d.cooldownDiary) ? d.cooldownDiary.length : 0,
    stretchSessions: Array.isArray(d.stretchSessions) ? d.stretchSessions.length : 0,
    mindsetChecks: Array.isArray(d.mindsetChecks) ? d.mindsetChecks.length : 0,
    mobilityChecks: Array.isArray(d.mobilityChecks) ? d.mobilityChecks.length : 0,
    sleepDiary: Array.isArray(d.sleepDiary) ? d.sleepDiary.length : 0,
    notes: Array.isArray(d.notes) ? d.notes.length : 0,
    checkins: checkins.readinessHistory.length + (checkins.plCheckin ? 1 : 0) + (checkins.latest ? 1 : 0),
    routineTemplates: Array.isArray(d.routineTemplates) ? d.routineTemplates.length : 0,
  };
}

export interface CreateDiaryBackupOptions {
  appVersion?: string;
  exportedAt?: string | Date;
}

/** Собрать v2-бэкап из готовых (частичных) данных; недостающие разделы — пустые. */
export function createDiaryBackupV2FromData(
  partial: Partial<DiaryBackupV2Data> | null | undefined,
  opts: CreateDiaryBackupOptions = {},
): DiaryBackupV2 {
  const p = partial || {};
  const data: DiaryBackupV2Data = {
    workouts: normalizeWorkoutList(p.workouts),
    measurements: normalizeMeasurementList(p.measurements),
    weightLog: normalizeWeightList(p.weightLog),
    reports: normalizeObjects(p.reports),
    rirCalibration: Array.isArray(p.rirCalibration) ? p.rirCalibration.filter(isPlainObject) : null,
    mmc: Array.isArray(p.mmc) ? p.mmc.filter(isPlainObject) : [],
    warmupDiary: Array.isArray(p.warmupDiary) ? p.warmupDiary.filter(isPlainObject) : [],
    cooldownDiary: Array.isArray(p.cooldownDiary) ? p.cooldownDiary.filter(isPlainObject) : [],
    stretchSessions: Array.isArray(p.stretchSessions) ? p.stretchSessions.filter(isPlainObject) : [],
    mindsetChecks: Array.isArray(p.mindsetChecks) ? p.mindsetChecks.filter(isPlainObject) : [],
    mobilityChecks: Array.isArray(p.mobilityChecks) ? p.mobilityChecks.filter(isPlainObject) : [],
    sleepDiary: normalizeSleepList(p.sleepDiary),
    notes: Array.isArray(p.notes) ? p.notes.filter(isPlainObject) : [],
    checkins: normalizeCheckinsBundle(p.checkins),
    settings: normalizeSettings(p.settings),
    routineTemplates: normalizeRoutineTemplateList(p.routineTemplates),
  };
  const appVersion =
    (opts.appVersion && String(opts.appVersion).trim()) ||
    (typeof (packageJson as { version?: string })?.version === 'string'
      ? String((packageJson as { version?: string }).version)
      : '') ||
    'unknown';
  const exportedAt = (() => {
    if (opts.exportedAt instanceof Date) {
      return Number.isFinite(opts.exportedAt.getTime()) ? opts.exportedAt.toISOString() : new Date().toISOString();
    }
    if (typeof opts.exportedAt === 'string' && opts.exportedAt.trim()) return opts.exportedAt;
    return new Date().toISOString();
  })();
  return {
    schema: DIARY_BACKUP_SCHEMA,
    version: DIARY_BACKUP_VERSION,
    appVersion,
    exportedAt,
    counts: countDiaryData(data),
    checksum: checksumOfData(data),
    data,
  };
}

/** Собрать полный бэкап v2 из живых слоёв (или переданных источников). */
export async function buildDiaryBackupV2(sources: DiaryBackupSources = {}): Promise<DiaryBackupV2> {
  const data = await collectDiaryData(sources);
  return createDiaryBackupV2FromData(data, { appVersion: sources.appVersion, exportedAt: sources.exportedAt });
}

// ═══════════════════════════════════════════════════════════════════════════
// Валидация (v2 + чтение v1)
// ═══════════════════════════════════════════════════════════════════════════

export interface DiaryBackupValidation {
  ok: boolean;
  kind: 'v2' | 'v1' | 'unknown';
  errors: string[];
  warnings: string[];
  incomplete: boolean;
  missing: string[];
  backup?: DiaryBackupV2;
}

const ARRAY_SECTIONS: Array<keyof DiaryBackupV2Data> = [
  'workouts',
  'measurements',
  'weightLog',
  'reports',
  'mmc',
  'warmupDiary',
  'cooldownDiary',
  'stretchSessions',
  'mindsetChecks',
  'mobilityChecks',
  'sleepDiary',
  'notes',
  'routineTemplates',
];

function validateV2(obj: Record<string, unknown>): DiaryBackupValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const data = obj.data;
  if (!isPlainObject(data)) {
    return {
      ok: false,
      kind: 'v2',
      errors: ['data: ожидался объект.'],
      warnings,
      incomplete: false,
      missing: [],
    };
  }
  if (typeof obj.checksum !== 'string' || !obj.checksum.startsWith('sha256:')) {
    errors.push('checksum: ожидается строка sha256:….');
  } else {
    const computed = checksumOfData(data);
    if (computed !== obj.checksum) {
      errors.push('Контрольная сумма не совпадает — файл повреждён или изменён.');
    }
  }
  for (const field of ARRAY_SECTIONS) {
    const v = data[field];
    if (v === undefined) {
      warnings.push(`Раздел ${field} отсутствует — импорт как пустой.`);
    } else if (!Array.isArray(v)) {
      errors.push(`data.${field}: ожидался массив.`);
    }
  }
  if (data.rirCalibration !== undefined && data.rirCalibration !== null && !Array.isArray(data.rirCalibration)) {
    errors.push('data.rirCalibration: ожидался массив или null.');
  }
  const checkinsRaw = data.checkins;
  if (checkinsRaw !== undefined) {
    if (!isPlainObject(checkinsRaw)) errors.push('data.checkins: ожидался объект.');
    else {
      if (checkinsRaw.readinessHistory !== undefined && !Array.isArray(checkinsRaw.readinessHistory)) {
        errors.push('data.checkins.readinessHistory: ожидался массив.');
      }
      if (
        checkinsRaw.plCheckin !== undefined &&
        checkinsRaw.plCheckin !== null &&
        !isPlainObject(checkinsRaw.plCheckin)
      ) {
        errors.push('data.checkins.plCheckin: ожидался объект или null.');
      }
      if (checkinsRaw.latest !== undefined && checkinsRaw.latest !== null && !isPlainObject(checkinsRaw.latest)) {
        errors.push('data.checkins.latest: ожидался объект или null.');
      }
    }
  } else {
    warnings.push('Раздел checkins отсутствует — импорт как пустой.');
  }
  const settingsRaw = data.settings;
  if (settingsRaw !== undefined) {
    if (!isPlainObject(settingsRaw)) errors.push('data.settings: ожидался объект.');
    else if (
      settingsRaw.preferredUnits !== undefined &&
      settingsRaw.preferredUnits !== 'metric' &&
      settingsRaw.preferredUnits !== 'imperial'
    ) {
      warnings.push('settings.preferredUnits: неизвестное значение — пропущено.');
    }
  } else {
    warnings.push('Раздел settings отсутствует — импорт как пустой.');
  }

  const workoutsRaw = data.workouts;
  if (Array.isArray(workoutsRaw)) {
    workoutsRaw.forEach((w, i) => {
      if (!isPlainObject(w)) {
        errors.push(`data.workouts[${i}]: ожидался объект.`);
        return;
      }
      if (!isoDate10(w.date)) errors.push(`data.workouts[${i}]: дата не YYYY-MM-DD.`);
      if (!Array.isArray(w.exercises)) errors.push(`data.workouts[${i}].exercises: ожидался массив.`);
    });
  }
  const measurementsRaw = data.measurements;
  if (Array.isArray(measurementsRaw)) {
    measurementsRaw.forEach((m, i) => {
      if (!isPlainObject(m) || !isoDate10(m.date)) errors.push(`data.measurements[${i}]: нет корректной даты.`);
    });
  }
  const weightRaw = data.weightLog;
  if (Array.isArray(weightRaw)) {
    weightRaw.forEach((w, i) => {
      if (!isPlainObject(w) || !isoDate10(w.date)) errors.push(`data.weightLog[${i}]: нет корректной даты.`);
      else if (!Number.isFinite(Number(w.weight)) || Number(w.weight) <= 0) {
        errors.push(`data.weightLog[${i}]: некорректный вес.`);
      }
    });
  }

  if (errors.length > 0) {
    return { ok: false, kind: 'v2', errors, warnings, incomplete: false, missing: [] };
  }

  const normalized = createDiaryBackupV2FromData(data as Partial<DiaryBackupV2Data>, {
    appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : undefined,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
  });
  return {
    ok: true,
    kind: 'v2',
    errors,
    warnings,
    incomplete: false,
    missing: [],
    backup: normalized,
  };
}

function validateV1(obj: Record<string, unknown>): DiaryBackupValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!Array.isArray(obj.workouts)) {
    errors.push('workouts: ожидался массив (бэкап v1).');
  }
  const missing = ['weightLog', 'sleepDiary', 'notes', 'checkins', 'settings', 'routineTemplates'];
  const v1Optional = [
    'measurements',
    'reports',
    'rirCalibration',
    'mmc',
    'warmupDiary',
    'cooldownDiary',
    'stretchSessions',
    'mindsetChecks',
    'mobilityChecks',
  ];
  for (const f of v1Optional) {
    if (!(f in obj) || obj[f] === undefined || obj[f] === null) missing.push(f);
  }
  warnings.push(`Бэкап v1 — неполный: отсутствуют разделы: ${missing.join(', ')}.`);
  warnings.push('В v1 нет контрольной суммы — целостность файла не проверяется.');
  if (errors.length > 0) {
    return { ok: false, kind: 'v1', errors, warnings, incomplete: true, missing };
  }
  const data: Partial<DiaryBackupV2Data> = {
    workouts: normalizeWorkoutList(obj.workouts),
    measurements: normalizeMeasurementList(obj.measurements),
    reports: normalizeObjects(obj.reports),
    rirCalibration: Array.isArray(obj.rirCalibration) ? obj.rirCalibration.filter(isPlainObject) : null,
    mmc: Array.isArray(obj.mmc) ? (normalizeObjects(obj.mmc) as unknown as MMCSetEntry[]) : [],
    warmupDiary: Array.isArray(obj.warmupDiary)
      ? obj.warmupDiary.map((e) => sanitizeWarmupLog(e)).filter((e): e is WarmupLogEntry => !!e)
      : [],
    cooldownDiary: Array.isArray(obj.cooldownDiary)
      ? obj.cooldownDiary.map((e) => sanitizeCooldownLog(e)).filter((e): e is CooldownLogEntry => !!e)
      : [],
    stretchSessions: Array.isArray(obj.stretchSessions)
      ? obj.stretchSessions.map((e) => sanitizeStretchLog(e)).filter((e): e is StretchLogEntry => !!e)
      : [],
    mindsetChecks: Array.isArray(obj.mindsetChecks)
      ? obj.mindsetChecks.map((e) => sanitizeCheckin(e)).filter((e): e is MindsetCheckin => !!e)
      : [],
    mobilityChecks: Array.isArray(obj.mobilityChecks)
      ? obj.mobilityChecks.map((e) => sanitizeMobilityCheckin(e)).filter((e): e is MobilityCheckin => !!e)
      : [],
  };
  const backup = createDiaryBackupV2FromData(data, {
    appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : undefined,
    exportedAt: typeof obj.date === 'string' ? obj.date : undefined,
  });
  return { ok: true, kind: 'v1', errors, warnings, incomplete: true, missing, backup };
}

/** Проверить и нормализовать бэкап (v2 с checksum; v1 читается как неполный). */
export function validateDiaryBackupV2(raw: unknown): DiaryBackupValidation {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch {
      return {
        ok: false,
        kind: 'unknown',
        errors: ['Файл не является корректным JSON.'],
        warnings: [],
        incomplete: false,
        missing: [],
      };
    }
  }
  if (!isPlainObject(obj)) {
    return {
      ok: false,
      kind: 'unknown',
      errors: ['Ожидался объект бэкапа.'],
      warnings: [],
      incomplete: false,
      missing: [],
    };
  }
  if (obj.schema === DIARY_BACKUP_SCHEMA) {
    if (obj.version !== DIARY_BACKUP_VERSION) {
      return {
        ok: false,
        kind: 'v2',
        errors: [`Неподдерживаемая версия схемы: ${String(obj.version)} (ожидается ${DIARY_BACKUP_VERSION}).`],
        warnings: [],
        incomplete: false,
        missing: [],
      };
    }
    return validateV2(obj);
  }
  if (obj.version === 1) return validateV1(obj);
  return {
    ok: false,
    kind: 'unknown',
    errors: ['Неизвестный формат: ожидается he.diary.backup v2 или бэкап v1.'],
    warnings: [],
    incomplete: false,
    missing: [],
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Планирование импорта (dry-run) и применение
// ═══════════════════════════════════════════════════════════════════════════

export type DiaryImportStrategy = 'missing' | 'overwrite';

export interface DiaryImportOptions {
  strategy?: DiaryImportStrategy;
  currentWorkouts?: WorkoutLog[];
  diary?: DiaryHubLike | null;
}

export interface RecordPlan<T> {
  added: T[];
  updated: T[];
  skipped: T[];
  conflicts: T[];
  invalid: number;
}

export interface DiarySectionCounts {
  added: number;
  updated: number;
  skipped: number;
  conflicts: number;
  invalid: number;
}

export interface CheckinPlanItem {
  key: string;
  kind: 'readiness' | 'pl_checkin' | 'latest';
  raw: Record<string, unknown>;
}

export interface DiarySettingsItem {
  preferredUnits: ProfileUnits;
}

export interface DiaryImportApplyPlan {
  workouts: RecordPlan<WorkoutLog>;
  measurements: RecordPlan<BodyMeasurement>;
  weightLog: RecordPlan<WeightEntry>;
  reports: RecordPlan<Record<string, unknown>>;
  rirCalibration: RecordPlan<Record<string, unknown>>;
  mmc: RecordPlan<MMCSetEntry>;
  warmupDiary: RecordPlan<WarmupLogEntry>;
  cooldownDiary: RecordPlan<CooldownLogEntry>;
  stretchSessions: RecordPlan<StretchLogEntry>;
  mindsetChecks: RecordPlan<MindsetCheckin>;
  mobilityChecks: RecordPlan<MobilityCheckin>;
  sleepDiary: RecordPlan<Record<string, unknown>>;
  notes: RecordPlan<CoachNote>;
  checkins: RecordPlan<CheckinPlanItem>;
  settings: RecordPlan<DiarySettingsItem>;
  routineTemplates: RecordPlan<RoutineTemplate>;
}

export type DiaryImportSectionKey = keyof DiaryImportApplyPlan;

export interface DiaryImportPlan {
  valid: boolean;
  kind: 'v2' | 'v1' | 'unknown';
  incomplete: boolean;
  missing: string[];
  warnings: string[];
  errors: string[];
  strategy: DiaryImportStrategy;
  counts: { added: number; updated: number; skipped: number; conflicts: number };
  sections: Record<DiaryImportSectionKey, DiarySectionCounts>;
  normalized: DiaryBackupV2 | null;
  apply: DiaryImportApplyPlan;
}

function emptyRecordPlan<T>(): RecordPlan<T> {
  return { added: [], updated: [], skipped: [], conflicts: [], invalid: 0 };
}

function emptyApplyPlan(): DiaryImportApplyPlan {
  return {
    workouts: emptyRecordPlan(),
    measurements: emptyRecordPlan(),
    weightLog: emptyRecordPlan(),
    reports: emptyRecordPlan(),
    rirCalibration: emptyRecordPlan(),
    mmc: emptyRecordPlan(),
    warmupDiary: emptyRecordPlan(),
    cooldownDiary: emptyRecordPlan(),
    stretchSessions: emptyRecordPlan(),
    mindsetChecks: emptyRecordPlan(),
    mobilityChecks: emptyRecordPlan(),
    sleepDiary: emptyRecordPlan(),
    notes: emptyRecordPlan(),
    checkins: emptyRecordPlan(),
    settings: emptyRecordPlan(),
    routineTemplates: emptyRecordPlan(),
  };
}

function sectionCountsOf<T>(p: RecordPlan<T>): DiarySectionCounts {
  return {
    added: p.added.length,
    updated: p.updated.length,
    skipped: p.skipped.length,
    conflicts: p.conflicts.length,
    invalid: p.invalid,
  };
}

function planRecordList<T>(
  incoming: unknown,
  existing: T[],
  opts: {
    normalize: (raw: unknown) => T | null;
    key: (item: T) => string;
    fingerprint: (item: T) => string;
    strategy: DiaryImportStrategy;
  },
): RecordPlan<T> {
  const plan = emptyRecordPlan<T>();
  const list = Array.isArray(incoming) ? incoming : [];
  const existingByKey = new Map<string, T>();
  for (const e of existing) existingByKey.set(opts.key(e), e);
  const seenIncoming = new Map<string, string>();
  for (const raw of list) {
    let item: T | null;
    try {
      item = opts.normalize(raw);
    } catch {
      item = null;
    }
    if (item === null) {
      plan.invalid++;
      continue;
    }
    const k = opts.key(item);
    const fp = opts.fingerprint(item);
    const seenFp = seenIncoming.get(k);
    if (seenFp !== undefined) {
      if (seenFp === fp) plan.skipped.push(item);
      else plan.conflicts.push(item);
      continue;
    }
    seenIncoming.set(k, fp);
    const existingItem = existingByKey.get(k);
    if (!existingItem) {
      plan.added.push(item);
      continue;
    }
    if (opts.fingerprint(existingItem) === fp) {
      plan.skipped.push(item);
      continue;
    }
    plan.conflicts.push(item);
    if (opts.strategy === 'overwrite') plan.updated.push(item);
    else plan.skipped.push(item);
  }
  return plan;
}

function withoutId<T extends { id?: string }>(item: T): Omit<T, 'id'> {
  const { id: _id, ...rest } = item;
  return rest as Omit<T, 'id'>;
}

function reportKey(item: Record<string, unknown>): string {
  const id = item.id;
  if (typeof id === 'string' && id.trim()) return `id:${id.trim()}`;
  return `json:${canonicalJson(item)}`;
}

function checkinKeyRaw(kind: CheckinPlanItem['kind'], raw: Record<string, unknown>): string {
  if (kind === 'readiness') return `readiness|${String(raw.date || '').slice(0, 10)}`;
  return kind;
}

function makeCheckinPlanItems(
  input: unknown,
  existing: CheckinPlanItem[],
  strategy: DiaryImportStrategy,
): RecordPlan<CheckinPlanItem> {
  const bundle = normalizeCheckinsBundle(input);
  const incoming: unknown[] = [];
  for (const r of bundle.readinessHistory) incoming.push({ __kind: 'readiness', raw: r });
  if (bundle.plCheckin) incoming.push({ __kind: 'pl_checkin', raw: bundle.plCheckin });
  if (bundle.latest) incoming.push({ __kind: 'latest', raw: bundle.latest });
  return planRecordList<CheckinPlanItem>(incoming, existing, {
    strategy,
    normalize: (raw) => {
      if (!isPlainObject(raw) || !isPlainObject(raw.raw)) return null;
      const kind = raw.__kind;
      if (kind !== 'readiness' && kind !== 'pl_checkin' && kind !== 'latest') return null;
      const inner = raw.raw as Record<string, unknown>;
      if (kind === 'readiness' && !isoDate10(inner.date)) return null;
      return { key: checkinKeyRaw(kind, inner), kind, raw: { ...inner } };
    },
    key: (item) => item.key,
    fingerprint: (item) => canonicalJson(item.raw),
  });
}

async function readCurrentWorkoutsForPlan(opts: DiaryImportOptions): Promise<WorkoutLog[]> {
  if (Array.isArray(opts.currentWorkouts)) return normalizeWorkoutList(opts.currentWorkouts);
  try {
    const diary = opts.diary ?? (strengthDiary as unknown as DiaryHubLike);
    if (diary && typeof diary.getWorkoutLogs === 'function') {
      return normalizeWorkoutList(await diary.getWorkoutLogs());
    }
  } catch {
    /* fallback ниже */
  }
  return normalizeWorkoutList(loadSessions().map(sessionToWorkoutLog));
}

function isValidationObject(src: unknown): src is DiaryBackupValidation {
  return (
    isPlainObject(src) &&
    'ok' in src &&
    Array.isArray((src as { errors?: unknown }).errors) &&
    !('schema' in src) &&
    ('backup' in src || 'missing' in src)
  );
}

function emptyImportPlan(validation: DiaryBackupValidation, strategy: DiaryImportStrategy): DiaryImportPlan {
  const apply = emptyApplyPlan();
  const sections = {} as Record<DiaryImportSectionKey, DiarySectionCounts>;
  for (const k of Object.keys(apply) as DiaryImportSectionKey[]) {
    sections[k] = sectionCountsOf(apply[k] as RecordPlan<unknown>);
  }
  return {
    valid: false,
    kind: validation.kind,
    incomplete: validation.incomplete,
    missing: validation.missing || [],
    warnings: validation.warnings || [],
    errors: validation.errors || [],
    strategy,
    counts: { added: 0, updated: 0, skipped: 0, conflicts: 0 },
    sections,
    normalized: null,
    apply,
  };
}

/**
 * Сухой прогон импорта: что добавится / обновится / будет пропущено / конфликтует.
 * Ничего не пишет в хранилище.
 */
export async function planDiaryImport(source: unknown, options: DiaryImportOptions = {}): Promise<DiaryImportPlan> {
  const strategy: DiaryImportStrategy = options.strategy === 'overwrite' ? 'overwrite' : 'missing';
  const validation = isValidationObject(source) ? source : validateDiaryBackupV2(source);
  if (!validation.ok || !validation.backup) return emptyImportPlan(validation, strategy);
  const backup = validation.backup;
  const strategyOpt = { strategy };

  const currentWorkouts = await readCurrentWorkoutsForPlan(options);
  const existingMeasurements = (() => {
    try {
      return normalizeMeasurementList(loadMeasurements());
    } catch {
      return [];
    }
  })();
  const existingWeight = (() => {
    try {
      return mergeWeightLogs(normalizeWeightList(getWeightLogArchived()), normalizeWeightList(getWeightLog()));
    } catch {
      return [];
    }
  })();
  const existingReports = normalizeObjects(safeReadArray(LS_KEYS.reports));
  const existingRir = (
    safeReadArray(LS_KEYS.rirCalibration).filter(isPlainObject) as Record<string, unknown>[]
  ).slice();
  const existingMmc = (() => {
    try {
      const log = loadMMCLog();
      return Array.isArray(log) ? log.filter(isPlainObject) : [];
    } catch {
      return [];
    }
  })();
  const existingWarmup = (() => {
    try {
      return loadWarmupLog();
    } catch {
      return [];
    }
  })();
  const existingCooldown = (() => {
    try {
      return loadCooldownLog();
    } catch {
      return [];
    }
  })();
  const existingStretch = (() => {
    try {
      return loadStretchLog();
    } catch {
      return [];
    }
  })();
  const existingMindset = (() => {
    try {
      return loadCheckins();
    } catch {
      return [];
    }
  })();
  const existingMobility = (() => {
    try {
      return loadMobilityCheckins();
    } catch {
      return [];
    }
  })();
  const existingSleep = normalizeObjects(safeReadArray(LS_KEYS.sleepDiary));
  const existingNotes = (() => {
    try {
      return readCoachNotes(getStorageLike()).items;
    } catch {
      return [];
    }
  })();
  const existingCheckins: CheckinPlanItem[] = [
    ...readReadinessHistory()
      .filter(isPlainObject)
      .map((r) => {
        const raw = { ...(r as Record<string, unknown>) };
        const key = checkinKeyRaw('readiness', raw);
        return { key, kind: 'readiness' as const, raw };
      }),
    ...(readObjectOrNull(LS_KEYS.plCheckin)
      ? [{ key: 'pl_checkin', kind: 'pl_checkin' as const, raw: readObjectOrNull(LS_KEYS.plCheckin)! }]
      : []),
    ...(readObjectOrNull(LS_KEYS.checkinLatest)
      ? [{ key: 'latest', kind: 'latest' as const, raw: readObjectOrNull(LS_KEYS.checkinLatest)! }]
      : []),
  ];
  const existingSettings: DiarySettingsItem[] = [{ preferredUnits: getProfileUnits() }];
  const existingRoutines = (() => {
    try {
      return readRoutineTemplates();
    } catch {
      return [];
    }
  })();

  const apply = emptyApplyPlan();
  apply.workouts = planRecordList<WorkoutLog>(backup.data.workouts, currentWorkouts, {
    ...strategyOpt,
    normalize: (raw) => normalizeWorkoutList([raw])[0] ?? null,
    key: (w) => w.id || `json:${canonicalJson(w)}`,
    fingerprint: (w) => canonicalJson(w),
  });
  apply.measurements = planRecordList<BodyMeasurement>(backup.data.measurements, existingMeasurements, {
    ...strategyOpt,
    normalize: (raw) => normalizeMeasurementList([raw])[0] ?? null,
    key: (m) => m.date,
    fingerprint: (m) => canonicalJson(m),
  });
  apply.weightLog = planRecordList<WeightEntry>(backup.data.weightLog, existingWeight, {
    ...strategyOpt,
    normalize: (raw) => normalizeWeightList([raw])[0] ?? null,
    key: (w) => w.date,
    fingerprint: (w) => canonicalJson(w),
  });
  apply.reports = planRecordList<Record<string, unknown>>(backup.data.reports, existingReports, {
    ...strategyOpt,
    normalize: (raw) => (isPlainObject(raw) ? { ...raw } : null),
    key: reportKey,
    fingerprint: (r) => canonicalJson(r),
  });
  apply.rirCalibration = planRecordList<Record<string, unknown>>(backup.data.rirCalibration || [], existingRir, {
    ...strategyOpt,
    normalize: (raw) => (isPlainObject(raw) && isoDate10(raw.date) ? { ...raw } : null),
    key: (p) => canonicalJson(p),
    fingerprint: (p) => canonicalJson(p),
  });
  apply.mmc = planRecordList<MMCSetEntry>(backup.data.mmc, existingMmc, {
    ...strategyOpt,
    normalize: (raw) =>
      isPlainObject(raw) && isoDate10(raw.date) && typeof raw.exerciseName === 'string' && raw.exerciseName.trim()
        ? ({ ...raw } as unknown as MMCSetEntry)
        : null,
    key: (e) => `${e.date.slice(0, 10)}|${e.exerciseName}|${Number(e.setNumber) || 0}`,
    fingerprint: (e) => canonicalJson(e),
  });
  apply.warmupDiary = planRecordList<WarmupLogEntry>(backup.data.warmupDiary, existingWarmup, {
    ...strategyOpt,
    normalize: (raw) => sanitizeWarmupLog(raw),
    key: (e) => e.date.slice(0, 10),
    fingerprint: (e) => canonicalJson(withoutId(e)),
  });
  apply.cooldownDiary = planRecordList<CooldownLogEntry>(backup.data.cooldownDiary, existingCooldown, {
    ...strategyOpt,
    normalize: (raw) => sanitizeCooldownLog(raw),
    key: (e) => e.date.slice(0, 10),
    fingerprint: (e) => canonicalJson(withoutId(e)),
  });
  apply.stretchSessions = planRecordList<StretchLogEntry>(backup.data.stretchSessions, existingStretch, {
    ...strategyOpt,
    normalize: (raw) => sanitizeStretchLog(raw),
    key: (e) => e.date.slice(0, 10),
    fingerprint: (e) => canonicalJson(withoutId(e)),
  });
  apply.mindsetChecks = planRecordList<MindsetCheckin>(backup.data.mindsetChecks, existingMindset, {
    ...strategyOpt,
    normalize: (raw) => sanitizeCheckin(raw),
    key: (e) => `${e.date.slice(0, 10)}|${e.sessionId || ''}`,
    fingerprint: (e) => canonicalJson(withoutId(e)),
  });
  apply.mobilityChecks = planRecordList<MobilityCheckin>(backup.data.mobilityChecks, existingMobility, {
    ...strategyOpt,
    normalize: (raw) => sanitizeMobilityCheckin(raw),
    key: (e) => `${e.date.slice(0, 10)}|${e.sessionId || ''}`,
    fingerprint: (e) => canonicalJson(withoutId(e)),
  });
  apply.sleepDiary = planRecordList<Record<string, unknown>>(backup.data.sleepDiary, existingSleep, {
    ...strategyOpt,
    normalize: (raw) => (isPlainObject(raw) && isoDate10(raw.date) ? { ...raw } : null),
    key: (e) => String(e.date || '').slice(0, 10),
    fingerprint: (e) => canonicalJson(e),
  });
  apply.notes = planRecordList<CoachNote>(backup.data.notes, existingNotes, {
    ...strategyOpt,
    normalize: (raw) => {
      try {
        const parsed = parseCoachNotes(JSON.stringify({ version: 1, items: [raw] }));
        return parsed.items[0] ?? null;
      } catch {
        return null;
      }
    },
    key: (n) => n.id,
    fingerprint: (n) => canonicalJson(n),
  });
  apply.checkins = makeCheckinPlanItems(backup.data.checkins, existingCheckins, strategy);
  apply.settings = planRecordList<DiarySettingsItem>(
    backup.data.settings && backup.data.settings.preferredUnits ? [backup.data.settings] : [],
    existingSettings,
    {
      ...strategyOpt,
      normalize: (raw) => {
        if (!isPlainObject(raw)) return null;
        const u = raw.preferredUnits;
        if (u !== 'metric' && u !== 'imperial') return null;
        return { preferredUnits: u };
      },
      key: () => 'preferredUnits',
      fingerprint: (s) => canonicalJson(s),
    },
  );
  apply.routineTemplates = planRecordList<RoutineTemplate>(backup.data.routineTemplates || [], existingRoutines, {
    ...strategyOpt,
    normalize: (raw) => normalizeRoutineTemplate(raw),
    key: (t) => t.id,
    fingerprint: (t) => canonicalJson(t),
  });
  // Лимит библиотеки рутин (50): `updated` заменяют существующие и место не
  // занимают, а новые сверх свободных слотов не применяем. Иначе
  // saveRoutineTemplates молча обрежет список и импорт откатится с ложной ошибкой.
  const routineFreeSlots = Math.max(0, ROUTINE_TEMPLATES_LIMIT - existingRoutines.length);
  let routineOverflow = 0;
  if (apply.routineTemplates.added.length > routineFreeSlots) {
    const overflow = apply.routineTemplates.added.slice(routineFreeSlots);
    routineOverflow = overflow.length;
    apply.routineTemplates.added = apply.routineTemplates.added.slice(0, routineFreeSlots);
    apply.routineTemplates.conflicts.push(...overflow);
  }

  const sections = {} as Record<DiaryImportSectionKey, DiarySectionCounts>;
  const counts = { added: 0, updated: 0, skipped: 0, conflicts: 0 };
  for (const k of Object.keys(apply) as DiaryImportSectionKey[]) {
    const sc = sectionCountsOf(apply[k] as RecordPlan<unknown>);
    sections[k] = sc;
    counts.added += sc.added;
    counts.updated += sc.updated;
    counts.skipped += sc.skipped;
    counts.conflicts += sc.conflicts;
  }

  return {
    valid: true,
    kind: validation.kind,
    incomplete: validation.incomplete,
    missing: validation.missing || [],
    warnings: [
      ...(validation.warnings || []),
      ...(routineOverflow > 0
        ? [
            `Лимит ${ROUTINE_TEMPLATES_LIMIT} рутин: ${routineOverflow} новых шаблонов не импортированы — удалите лишние рутины или оставьте место и повторите импорт.`,
          ]
        : []),
    ],
    errors: [],
    strategy,
    counts,
    sections,
    normalized: backup,
    apply,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Снимок для отката
// ═══════════════════════════════════════════════════════════════════════════

export interface DiaryRollbackSnapshot {
  version: 1;
  createdAt: string;
  workouts: WorkoutLog[];
  keys: Record<string, string | null>;
  preferredUnits: ProfileUnits;
  persisted: boolean;
}

export interface DiaryRollbackInfo {
  createdAt: string;
  workouts: number;
  persisted: boolean;
}

let memoryRollback: DiaryRollbackSnapshot | null = null;

function readPersistedSnapshot(): DiaryRollbackSnapshot | null {
  try {
    if (!hasLocalStorage()) return null;
    const raw = localStorage.getItem(DIARY_ROLLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !isPlainObject(parsed) ||
      parsed.version !== 1 ||
      !Array.isArray(parsed.workouts) ||
      !isPlainObject(parsed.keys)
    ) {
      return null;
    }
    return {
      version: 1,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date(0).toISOString(),
      workouts: normalizeWorkoutList(parsed.workouts),
      keys: parsed.keys as Record<string, string | null>,
      preferredUnits: normalizeProfileUnits(parsed.preferredUnits),
      persisted: true,
    };
  } catch {
    return null;
  }
}

function getRollbackSnapshot(): DiaryRollbackSnapshot | null {
  const persisted = readPersistedSnapshot();
  if (persisted) return persisted;
  return memoryRollback;
}

/** Есть ли снимок последнего импорта для отката. */
export function hasRollbackSnapshot(): boolean {
  return !!getRollbackSnapshot();
}

/** Метаданные снимка (для UI). */
export function getRollbackInfo(): DiaryRollbackInfo | null {
  const s = getRollbackSnapshot();
  if (!s) return null;
  return { createdAt: s.createdAt, workouts: s.workouts.length, persisted: s.persisted };
}

/** Удалить снимок отката (например, в тестах/после ручной очистки). */
export function clearRollbackSnapshot(): void {
  memoryRollback = null;
  try {
    if (hasLocalStorage()) localStorage.removeItem(DIARY_ROLLBACK_KEY);
  } catch {
    /* ignore */
  }
}

async function createRollbackSnapshotInternal(opts: DiaryImportOptions = {}): Promise<DiaryRollbackSnapshot> {
  let workouts: WorkoutLog[];
  if (Array.isArray(opts.currentWorkouts)) {
    workouts = normalizeWorkoutList(opts.currentWorkouts);
  } else {
    const diary = opts.diary ?? (strengthDiary as unknown as DiaryHubLike);
    if (diary && typeof diary.getWorkoutLogs === 'function') {
      try {
        workouts = normalizeWorkoutList(await diary.getWorkoutLogs());
      } catch (e) {
        throw new Error(`Не удалось прочитать тренировки для снимка отката: ${errMsg(e)}`);
      }
    } else {
      workouts = normalizeWorkoutList(loadSessions().map(sessionToWorkoutLog));
    }
  }
  const keys: Record<string, string | null> = {};
  for (const key of ROLLBACK_KEYS) keys[key] = lsGet(key);
  const snapshot: DiaryRollbackSnapshot = {
    version: 1,
    createdAt: new Date().toISOString(),
    workouts,
    keys,
    preferredUnits: getProfileUnits(),
    persisted: false,
  };
  try {
    if (!hasLocalStorage()) throw new Error('localStorage недоступен');
    const payload = JSON.stringify({ ...snapshot, persisted: true });
    localStorage.setItem(DIARY_ROLLBACK_KEY, payload);
    if (localStorage.getItem(DIARY_ROLLBACK_KEY) !== payload) throw new Error('read-back mismatch');
    snapshot.persisted = true;
    memoryRollback = null;
  } catch {
    // Не влезло в localStorage (квота) — держим снимок в памяти до перезагрузки.
    snapshot.persisted = false;
    memoryRollback = snapshot;
    try {
      if (hasLocalStorage()) localStorage.removeItem(DIARY_ROLLBACK_KEY);
    } catch {
      /* ignore */
    }
  }
  return snapshot;
}

/**
 * Создать авто-снимок текущего состояния перед импортом.
 * При квоте localStorage снимок остаётся в памяти (persisted=false), откат в сессии работает.
 */
export async function createRollbackSnapshot(opts: DiaryImportOptions = {}): Promise<DiaryRollbackSnapshot> {
  return createRollbackSnapshotInternal(opts);
}

export interface DiaryRollbackResult {
  ok: boolean;
  errors: string[];
  restoredWorkouts: number;
  restoredKeys: number;
}

/** Откатить последний импорт к авто-снимку. Возвращает честный результат (ошибки не глотает). */
export async function rollbackDiaryImport(opts: { diary?: DiaryHubLike | null } = {}): Promise<DiaryRollbackResult> {
  const snapshot = getRollbackSnapshot();
  if (!snapshot) {
    return { ok: false, errors: ['Нет снимка последнего импорта для отката.'], restoredWorkouts: 0, restoredKeys: 0 };
  }
  const errors: string[] = [];
  let restoredWorkouts = 0;
  let restoredKeys = 0;
  const diary = opts.diary ?? (strengthDiary as unknown as DiaryHubLike);

  // 1) Тренировки: удалить импортированные (которых не было в снимке), вернуть отсутствующие/изменённые.
  try {
    if (typeof diary.getWorkoutLogs !== 'function') throw new Error('Слой тренировок недоступен для отката');
    const current = normalizeWorkoutList(await diary.getWorkoutLogs());
    const snapById = new Map(snapshot.workouts.map((w) => [w.id, w]));
    const currentById = new Map(current.map((w) => [w.id, w]));
    for (const cw of current) {
      if (!snapById.has(cw.id)) {
        if (typeof diary.deleteWorkoutLog !== 'function') throw new Error('Нет метода удаления тренировки');
        await diary.deleteWorkoutLog(cw.id);
        restoredWorkouts++;
      }
    }
    for (const sw of snapshot.workouts) {
      const cur = currentById.get(sw.id);
      if (!cur || canonicalJson(cur) !== canonicalJson(sw)) {
        if (typeof diary.saveWorkoutLog !== 'function') throw new Error('Нет метода сохранения тренировки');
        await diary.saveWorkoutLog(sw);
        restoredWorkouts++;
      }
    }
  } catch (e) {
    errors.push(`Тренировки: ${errMsg(e)}`);
  }

  // 2) localStorage-разделы дневника (сырые значения из снимка).
  for (const [key, raw] of Object.entries(snapshot.keys)) {
    try {
      if (!hasLocalStorage()) throw new Error('localStorage недоступен');
      if (raw === null) {
        if (localStorage.getItem(key) !== null) {
          localStorage.removeItem(key);
          restoredKeys++;
        }
      } else if (localStorage.getItem(key) !== raw) {
        localStorage.setItem(key, raw);
        if (localStorage.getItem(key) !== raw) throw new Error('read-back mismatch');
        restoredKeys++;
      }
    } catch (e) {
      errors.push(`${key}: ${errMsg(e)}`);
    }
  }

  // 3) Единицы профиля (настройка живёт в he_profile_v2 через profile-manager).
  try {
    if (getProfileUnits() !== snapshot.preferredUnits) {
      updateSection('system', { preferredUnits: snapshot.preferredUnits });
      if (getProfileUnits() !== snapshot.preferredUnits) throw new Error('значение не сохранилось');
    }
  } catch (e) {
    errors.push(`Единицы профиля: ${errMsg(e)}`);
  }

  if (errors.length === 0) {
    clearRollbackSnapshot();
    return { ok: true, errors: [], restoredWorkouts, restoredKeys };
  }
  return { ok: false, errors, restoredWorkouts, restoredKeys };
}

// ═══════════════════════════════════════════════════════════════════════════
// Применение импорта
// ═══════════════════════════════════════════════════════════════════════════

export interface DiaryImportApplyResult {
  ok: boolean;
  error?: string;
  rolledBack?: boolean;
  rollbackError?: string;
  applied: { added: number; updated: number };
  appliedSections?: Partial<Record<DiaryImportSectionKey, { added: number; updated: number }>>;
  snapshotPersisted?: boolean;
  message?: string;
}

export interface DiaryImportApplyOptions extends DiaryImportOptions {}

function measurementChecks(m: BodyMeasurement): Array<[keyof BodyMeasurement, keyof WeightEntry]> {
  return [
    ['weightKg', 'weight'],
    ['bodyFatPercent', 'bodyFat'],
    ['neckCm', 'neckCm'],
    ['chestCm', 'chestCm'],
    ['shoulderCm', 'shoulderCm'],
    ['armLeftCm', 'bicepLeftCm'],
    ['armRightCm', 'bicepRightCm'],
    ['forearmLeftCm', 'forearmLeftCm'],
    ['forearmRightCm', 'forearmRightCm'],
    ['waistCm', 'waistCm'],
    ['hipCm', 'hipCm'],
    ['thighLeftCm', 'thighLeftCm'],
    ['thighRightCm', 'thighRightCm'],
    ['calfLeftCm', 'calfLeftCm'],
    ['calfRightCm', 'calfRightCm'],
  ];
}

async function applyPlanInternal(plan: DiaryImportPlan, diary: DiaryHubLike): Promise<void> {
  const a = plan.apply;

  // 1) Тренировки — через единый слой (diary.saveWorkoutLog: IDB + зеркало LS).
  if (a.workouts.added.length + a.workouts.updated.length > 0) {
    if (typeof diary.saveWorkoutLog !== 'function') throw new Error('Слой тренировок недоступен для записи');
    for (const w of [...a.workouts.added, ...a.workouts.updated]) {
      await diary.saveWorkoutLog(w);
    }
    if (typeof diary.getWorkoutLogs === 'function') {
      const logs = normalizeWorkoutList(await diary.getWorkoutLogs());
      const ids = new Set(logs.map((l) => l.id));
      for (const w of [...a.workouts.added, ...a.workouts.updated]) {
        if (!ids.has(w.id)) throw new Error(`Тренировка не найдена после записи: ${w.id}`);
      }
    }
  }

  // 2) Журнал веса + замеры.
  const weightApplied = [...a.weightLog.added, ...a.weightLog.updated];
  const measurementsApplied = [...a.measurements.added, ...a.measurements.updated];
  if (weightApplied.length > 0) {
    const existing = mergeWeightLogs(normalizeWeightList(getWeightLogArchived()), normalizeWeightList(getWeightLog()));
    const byDate = new Map(existing.map((e) => [e.date, e]));
    for (const w of weightApplied) byDate.set(w.date, w);
    const next = [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date));
    await saveWeightLog(next);
    const after = mergeWeightLogs(normalizeWeightList(getWeightLogArchived()), normalizeWeightList(getWeightLog()));
    const byDateAfter = new Map(after.map((e) => [e.date, e]));
    for (const w of weightApplied) {
      const got = byDateAfter.get(w.date);
      if (!got) throw new Error(`Запись веса не сохранилась: ${w.date}`);
      if (Math.abs(Number(got.weight) - Number(w.weight)) > 0.01) {
        throw new Error(`Вес не сохранился: ${w.date}`);
      }
    }
  }
  if (measurementsApplied.length > 0) {
    for (const m of measurementsApplied) saveMeasurement(m);
    const after = mergeWeightLogs(normalizeWeightList(getWeightLogArchived()), normalizeWeightList(getWeightLog()));
    const byDate = new Map(after.map((e) => [e.date, e]));
    for (const m of measurementsApplied) {
      const got = byDate.get(m.date);
      if (!got) throw new Error(`Замер не сохранился: ${m.date}`);
      for (const [mKey, wKey] of measurementChecks(m)) {
        const val = Number((m as unknown as Record<string, unknown>)[mKey]);
        if (Number.isFinite(val) && val > 0) {
          const gotVal = Number((got as unknown as Record<string, unknown>)[wKey]);
          if (!Number.isFinite(gotVal) || Math.abs(gotVal - val) > 0.01) {
            throw new Error(`Замер не сохранился (${m.date}, ${String(mKey)})`);
          }
        }
      }
      if (typeof m.notes === 'string' && m.notes.trim() && got.notes !== m.notes) {
        throw new Error(`Заметка замера не сохранилась: ${m.date}`);
      }
    }
  }

  // 3) Практики: разминка / заминка / растяжка / психо / мобильность — upsert через слои.
  const warmupApplied = [...a.warmupDiary.added, ...a.warmupDiary.updated];
  if (warmupApplied.length > 0) {
    for (const e of warmupApplied) upsertWarmupLog(withoutId(e));
    const now = loadWarmupLog();
    for (const e of warmupApplied) {
      const got = now.find((x) => x.date === e.date);
      if (!got || !!got.done !== !!e.done || (got.quality ?? null) !== (e.quality ?? null)) {
        throw new Error(`Разминка не сохранилась: ${e.date}`);
      }
    }
  }
  const cooldownApplied = [...a.cooldownDiary.added, ...a.cooldownDiary.updated];
  if (cooldownApplied.length > 0) {
    for (const e of cooldownApplied) upsertCooldownLog(withoutId(e));
    const now = loadCooldownLog();
    for (const e of cooldownApplied) {
      const got = now.find((x) => x.date === e.date);
      if (!got || !!got.done !== !!e.done || (got.quality ?? null) !== (e.quality ?? null)) {
        throw new Error(`Заминка не сохранилась: ${e.date}`);
      }
    }
  }
  const stretchApplied = [...a.stretchSessions.added, ...a.stretchSessions.updated];
  if (stretchApplied.length > 0) {
    for (const e of stretchApplied) upsertStretchLog(withoutId(e));
    const now = loadStretchLog();
    for (const e of stretchApplied) {
      const got = now.find((x) => x.date === e.date);
      if (!got || !!got.done !== !!e.done || Number(got.durationMin) !== Number(e.durationMin)) {
        throw new Error(`Растяжка не сохранилась: ${e.date}`);
      }
    }
  }
  const mindApplied = [...a.mindsetChecks.added, ...a.mindsetChecks.updated];
  if (mindApplied.length > 0) {
    for (const e of mindApplied) upsertCheckin(withoutId(e));
    const now = loadCheckins();
    for (const e of mindApplied) {
      if (!now.some((x) => x.date === e.date && (x.sessionId || '') === (e.sessionId || ''))) {
        throw new Error(`Психо-чек-ин не сохранился: ${e.date}`);
      }
    }
  }
  const mobApplied = [...a.mobilityChecks.added, ...a.mobilityChecks.updated];
  if (mobApplied.length > 0) {
    for (const e of mobApplied) upsertMobilityCheckin(withoutId(e));
    const now = loadMobilityCheckins();
    for (const e of mobApplied) {
      if (!now.some((x) => x.date === e.date && (x.sessionId || '') === (e.sessionId || ''))) {
        throw new Error(`Чек-ин мобильности не сохранился: ${e.date}`);
      }
    }
  }

  // 4) Отчёты.
  const reportsApplied = [...a.reports.added, ...a.reports.updated];
  if (reportsApplied.length > 0) {
    const out = normalizeObjects(safeReadArray(LS_KEYS.reports));
    for (const r of reportsApplied) {
      const k = reportKey(r);
      const idx = out.findIndex((e) => reportKey(e) === k);
      if (idx >= 0) out[idx] = r;
      else out.push(r);
    }
    lsSetChecked(LS_KEYS.reports, JSON.stringify(out));
  }

  // 5) RIR-калибровка.
  const rirApplied = [...a.rirCalibration.added, ...a.rirCalibration.updated];
  if (rirApplied.length > 0) {
    const out = (safeReadArray(LS_KEYS.rirCalibration).filter(isPlainObject) as Record<string, unknown>[]).slice();
    const seen = new Set(out.map((p) => canonicalJson(p)));
    for (const p of rirApplied) {
      const k = canonicalJson(p);
      if (!seen.has(k)) {
        seen.add(k);
        out.push(p);
      }
    }
    lsSetChecked(LS_KEYS.rirCalibration, JSON.stringify(out.slice(-5000)));
  }

  // 6) MMC.
  const mmcApplied = [...a.mmc.added, ...a.mmc.updated];
  if (mmcApplied.length > 0) {
    const order: string[] = [];
    const byKey = new Map<string, MMCSetEntry>();
    const keyOf = (e: MMCSetEntry) => `${e.date.slice(0, 10)}|${e.exerciseName}|${Number(e.setNumber) || 0}`;
    const currentMmc = loadMMCLog();
    for (const e of Array.isArray(currentMmc) ? currentMmc : []) {
      const k = keyOf(e);
      if (!byKey.has(k)) order.push(k);
      byKey.set(k, e);
    }
    for (const e of mmcApplied) {
      const k = keyOf(e);
      if (!byKey.has(k)) order.push(k);
      byKey.set(k, e);
    }
    const next = order.map((k) => byKey.get(k)).filter((e): e is MMCSetEntry => !!e);
    const trimmed = next.slice(-2000);
    lsSetChecked(LS_KEYS.mmc, JSON.stringify(trimmed));
  }

  // 7) Дневник сна.
  const sleepApplied = [...a.sleepDiary.added, ...a.sleepDiary.updated];
  if (sleepApplied.length > 0) {
    const byDate = new Map<string, Record<string, unknown>>();
    for (const e of normalizeObjects(safeReadArray(LS_KEYS.sleepDiary))) {
      const d = isoDate10(e.date);
      if (d) byDate.set(d, e);
    }
    for (const e of sleepApplied) {
      const d = isoDate10(e.date);
      if (d) byDate.set(d, e);
    }
    const next = [...byDate.values()].sort((x, y) => String(x.date || '').localeCompare(String(y.date || '')));
    lsSetChecked(LS_KEYS.sleepDiary, JSON.stringify(next));
  }

  // 8) Заметки (coach-notes) — через проверенную запись стора.
  const notesApplied = [...a.notes.added, ...a.notes.updated];
  if (notesApplied.length > 0) {
    const storage = getStorageLike();
    const store = readCoachNotes(storage);
    const byId = new Map(store.items.map((n) => [n.id, n]));
    for (const n of notesApplied) byId.set(n.id, n);
    const ok = writeCoachNotesChecked(storage, { version: 1, items: [...byId.values()] });
    if (!ok) throw new Error('Не удалось сохранить заметки (квота/хранилище)');
    const after = readCoachNotes(storage).items;
    const ids = new Set(after.map((n) => n.id));
    for (const n of notesApplied) {
      if (!ids.has(n.id)) throw new Error(`Заметка не сохранилась: ${n.id}`);
    }
  }

  // 9) Чек-ины (готовность / утренний чек-ин PL / he_checkin_latest).
  const checkinsApplied = [...a.checkins.added, ...a.checkins.updated];
  if (checkinsApplied.length > 0) {
    const readiness = checkinsApplied.filter((c) => c.kind === 'readiness');
    if (readiness.length > 0) {
      const byDate = new Map<string, Record<string, unknown>>();
      for (const e of readReadinessHistory()) {
        const d = isoDate10((e as Record<string, unknown>).date);
        if (d) byDate.set(d, { ...(e as Record<string, unknown>) });
      }
      for (const c of readiness) {
        const d = isoDate10(c.raw.date);
        if (d) byDate.set(d, c.raw);
      }
      const next = [...byDate.values()].sort((x, y) => String(x.date || '').localeCompare(String(y.date || '')));
      lsSetChecked(LS_KEYS.readinessHistory, JSON.stringify(next));
    }
    const pl = checkinsApplied.find((c) => c.kind === 'pl_checkin');
    if (pl) lsSetChecked(LS_KEYS.plCheckin, JSON.stringify(pl.raw));
    const latest = checkinsApplied.find((c) => c.kind === 'latest');
    if (latest) lsSetChecked(LS_KEYS.checkinLatest, JSON.stringify(latest.raw));
  }

  // 10) Настройки (единицы профиля).
  const settingsApplied = [...a.settings.added, ...a.settings.updated];
  for (const s of settingsApplied) {
    try {
      updateSection('system', { preferredUnits: s.preferredUnits });
    } catch (e) {
      throw new Error(`Не удалось сохранить единицы профиля: ${errMsg(e)}`);
    }
    if (getProfileUnits() !== s.preferredUnits) {
      throw new Error('Единицы профиля не сохранились');
    }
  }

  // 11) Шаблоны рутин «Мои рутины» (he_routine_templates_v1).
  const routinesApplied = [...a.routineTemplates.added, ...a.routineTemplates.updated];
  if (routinesApplied.length > 0) {
    const byId = new Map<string, RoutineTemplate>();
    for (const t of readRoutineTemplates()) byId.set(t.id, t);
    for (const t of routinesApplied) byId.set(t.id, t);
    const saved = saveRoutineTemplates([...byId.values()]);
    if (!saved.ok) throw new Error(saved.error || 'Не удалось сохранить шаблоны рутин');
    for (const t of routinesApplied) {
      const got = saved.templates.find((x) => x.id === t.id);
      if (!got || canonicalJson(got) !== canonicalJson(t)) {
        throw new Error(`Шаблон рутины не сохранился: ${t.id}`);
      }
    }
  }
}

/**
 * Применить импорт по плану (или сразу по бэкапу/валидации — тогда план строится заново).
 * Перед записью создаётся авто-снимок; при любой ошибке (квота/валидация/чтение)
 * выполняется откат к снимку и возвращается ok=false — никакого молчаливого «успеха».
 */
export async function applyDiaryImport(
  planOrSource: DiaryImportPlan | DiaryBackupV2 | DiaryBackupValidation | unknown,
  options: DiaryImportApplyOptions = {},
): Promise<DiaryImportApplyResult> {
  const zero = { added: 0, updated: 0 };
  let plan: DiaryImportPlan;
  const looksLikePlan =
    isPlainObject(planOrSource) &&
    typeof (planOrSource as { valid?: unknown }).valid === 'boolean' &&
    isPlainObject((planOrSource as { apply?: unknown }).apply) &&
    'counts' in (planOrSource as Record<string, unknown>);
  if (looksLikePlan) {
    plan = planOrSource as unknown as DiaryImportPlan;
  } else {
    plan = await planDiaryImport(planOrSource, options);
  }
  if (!plan.valid) {
    return { ok: false, error: plan.errors.join('; ') || 'Невалидный бэкап', applied: zero };
  }
  if (plan.counts.added + plan.counts.updated === 0) {
    return {
      ok: true,
      applied: zero,
      message: 'Все данные уже есть — импортировать нечего.',
    };
  }

  const diary = options.diary ?? (strengthDiary as unknown as DiaryHubLike);
  let snapshot: DiaryRollbackSnapshot;
  try {
    snapshot = await createRollbackSnapshotInternal({ diary, currentWorkouts: options.currentWorkouts });
  } catch (e) {
    return { ok: false, error: `Не удалось создать снимок для отката: ${errMsg(e)}`, applied: zero };
  }

  try {
    await applyPlanInternal(plan, diary);
  } catch (e) {
    const err = errMsg(e);
    const rb = await rollbackDiaryImport({ diary });
    return {
      ok: false,
      error: err,
      rolledBack: rb.ok,
      rollbackError: rb.ok ? undefined : rb.errors.join('; '),
      applied: zero,
      snapshotPersisted: snapshot.persisted,
    };
  }

  const appliedSections: Partial<Record<DiaryImportSectionKey, { added: number; updated: number }>> = {};
  for (const k of Object.keys(plan.apply) as DiaryImportSectionKey[]) {
    const p = plan.apply[k] as RecordPlan<unknown>;
    if (p.added.length + p.updated.length > 0) {
      appliedSections[k] = { added: p.added.length, updated: p.updated.length };
    }
  }
  return {
    ok: true,
    applied: { added: plan.counts.added, updated: plan.counts.updated },
    appliedSections,
    snapshotPersisted: snapshot.persisted,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// ZIP «всё сразу»: manifest.json + backup.json + CSV + README.txt
// ═══════════════════════════════════════════════════════════════════════════

export interface DiaryZipManifestFile {
  path: string;
  description: string;
  rows?: number;
}

export interface DiaryZipManifest {
  schema: typeof DIARY_ZIP_SCHEMA;
  version: 2;
  appVersion: string;
  exportedAt: string;
  backup: {
    schema: string;
    version: number;
    checksum: string;
    counts: DiaryBackupCounts;
  };
  units: {
    weight: 'kg';
    length: 'cm';
    date: 'YYYY-MM-DD';
    time: 'min';
  };
  files: DiaryZipManifestFile[];
}

export interface DiaryZipResult {
  filename: string;
  bytes: Uint8Array;
  backup: DiaryBackupV2;
  manifest: DiaryZipManifest;
}

function workoutsCsvForZip(workouts: WorkoutLog[]): { csv: string; rows: number } {
  const header = 'date,workoutId,workoutName,durationMin,notes,exercises,sets,volumeKg,overallRPE,recoveryBefore';
  const rows: string[] = [header];
  let count = 0;
  for (const w of workouts) {
    const exercises = Array.isArray(w.exercises) ? w.exercises : [];
    const sets = exercises.reduce((s, e) => s + (Array.isArray(e.sets) ? e.sets.length : 0), 0);
    const volume = exercises.reduce((s, e) => s + (Number(e.totalVolume) || 0), 0);
    const duration = Number(w.duration);
    rows.push(
      [
        csvEscape(isoDateOfLocal(w.date)),
        csvEscape(w.id || ''),
        csvEscape(w.split || 'Тренировка'),
        Number.isFinite(duration) && duration > 0 ? String(Math.round(duration)) : '',
        csvEscape(w.notes || ''),
        String(exercises.length),
        String(sets),
        String(Math.round(volume)),
        Number.isFinite(Number(w.overallRPE)) && Number(w.overallRPE) > 0 ? String(w.overallRPE) : '',
        Number.isFinite(Number(w.recoveryBefore)) && Number(w.recoveryBefore) > 0 ? String(w.recoveryBefore) : '',
      ].join(','),
    );
    count++;
  }
  return { csv: rows.join('\n'), rows: count };
}

function isoDateOfLocal(v: unknown): string {
  const s = String(v ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
}

function weightCsvForZip(weightLog: WeightEntry[]): string {
  const header = [
    'date',
    'weight_kg',
    'body_fat_pct',
    'waist_cm',
    'chest_cm',
    'hip_cm',
    'shoulder_cm',
    'bicep_cm',
    'bicep_left_cm',
    'bicep_right_cm',
    'thigh_cm',
    'thigh_left_cm',
    'thigh_right_cm',
    'calf_cm',
    'calf_left_cm',
    'calf_right_cm',
    'neck_cm',
    'forearm_cm',
    'forearm_left_cm',
    'forearm_right_cm',
    'muscle_mass_kg',
    'water_mass_pct',
    'time_of_day',
    'notes',
  ].join(',');
  const rows: string[] = [header];
  for (const e of weightLog) {
    rows.push(
      [
        csvEscape(e.date),
        csvEscape(e.weight),
        csvEscape(e.bodyFat ?? ''),
        csvEscape(e.waistCm ?? ''),
        csvEscape(e.chestCm ?? ''),
        csvEscape(e.hipCm ?? ''),
        csvEscape(e.shoulderCm ?? ''),
        csvEscape(e.bicepCm ?? ''),
        csvEscape(e.bicepLeftCm ?? ''),
        csvEscape(e.bicepRightCm ?? ''),
        csvEscape(e.thighCm ?? ''),
        csvEscape(e.thighLeftCm ?? ''),
        csvEscape(e.thighRightCm ?? ''),
        csvEscape(e.calfCm ?? ''),
        csvEscape(e.calfLeftCm ?? ''),
        csvEscape(e.calfRightCm ?? ''),
        csvEscape(e.neckCm ?? ''),
        csvEscape(e.forearmCm ?? ''),
        csvEscape(e.forearmLeftCm ?? ''),
        csvEscape(e.forearmRightCm ?? ''),
        csvEscape(e.muscleMass ?? ''),
        csvEscape(e.waterMass ?? ''),
        csvEscape(e.timeOfDay ?? ''),
        csvEscape(e.notes ?? ''),
      ].join(','),
    );
  }
  return rows.join('\n');
}

function measurementsCsvForZip(measurements: BodyMeasurement[]): string {
  const header =
    'date,weightKg,bodyFatPercent,neckCm,chestCm,shoulderCm,armLeftCm,armRightCm,forearmLeftCm,forearmRightCm,waistCm,hipCm,thighLeftCm,thighRightCm,calfLeftCm,calfRightCm,notes';
  const rows: string[] = [header];
  for (const m of measurements) {
    rows.push(
      [
        csvEscape(m.date),
        csvEscape(m.weightKg ?? ''),
        csvEscape(m.bodyFatPercent ?? ''),
        csvEscape(m.neckCm ?? ''),
        csvEscape(m.chestCm ?? ''),
        csvEscape(m.shoulderCm ?? ''),
        csvEscape(m.armLeftCm ?? ''),
        csvEscape(m.armRightCm ?? ''),
        csvEscape(m.forearmLeftCm ?? ''),
        csvEscape(m.forearmRightCm ?? ''),
        csvEscape(m.waistCm ?? ''),
        csvEscape(m.hipCm ?? ''),
        csvEscape(m.thighLeftCm ?? ''),
        csvEscape(m.thighRightCm ?? ''),
        csvEscape(m.calfLeftCm ?? ''),
        csvEscape(m.calfRightCm ?? ''),
        csvEscape(m.notes ?? ''),
      ].join(','),
    );
  }
  return rows.join('\n');
}

function practicesCsvForZip(data: DiaryBackupV2Data): { csv: string; rows: number } {
  const header = 'kind,date,done,quality,score,minutes,note';
  const rows: string[] = [header];
  const push = (
    kind: string,
    date: string,
    done: unknown,
    quality: unknown,
    score: unknown,
    minutes: unknown,
    note: unknown,
  ) => {
    rows.push(
      [
        kind,
        csvEscape(date),
        csvEscape(done ?? ''),
        csvEscape(quality ?? ''),
        csvEscape(score ?? ''),
        csvEscape(minutes ?? ''),
        csvEscape(note ?? ''),
      ].join(','),
    );
  };
  for (const c of data.mindsetChecks) {
    const cc = c as unknown as Record<string, unknown>;
    push(
      'mindset',
      String(cc.date || ''),
      '',
      '',
      `${cc.confidence ?? ''}/${cc.arousal ?? ''}/${cc.focus ?? ''}`,
      '',
      cc.note ??
        (cc.protocolFollowed === true
          ? 'протокол выполнен'
          : cc.protocolFollowed === false
            ? 'протокол не выполнен'
            : ''),
    );
  }
  for (const c of data.mobilityChecks) {
    push('mobility', String(c.date || ''), c.done ? 1 : 0, '', c.romScore ?? '', '', c.note ?? '');
  }
  for (const e of data.warmupDiary) {
    push('warmup', String(e.date || ''), e.done ? 1 : 0, e.quality ?? '', '', '', e.skippedReason || e.note || '');
  }
  for (const e of data.cooldownDiary) {
    push('cooldown', String(e.date || ''), e.done ? 1 : 0, e.quality ?? '', '', '', e.skippedReason || e.note || '');
  }
  for (const e of data.stretchSessions) {
    push('stretch', String(e.date || ''), e.done ? 1 : 0, e.quality ?? '', e.focus, e.durationMin, e.note ?? '');
  }
  for (const raw of data.sleepDiary) {
    const s = raw as Record<string, unknown>;
    const hours = Number(s.hours);
    push(
      'sleep',
      String(s.date || ''),
      '',
      s.quality ?? '',
      '',
      Number.isFinite(hours) ? Math.round(hours * 60) : '',
      s.note ?? '',
    );
  }
  return { csv: rows.join('\n'), rows: rows.length - 1 };
}

function readmeForZip(backup: DiaryBackupV2): string {
  return [
    'Health Engine — полный экспорт дневника тренировок (ZIP)',
    '=======================================================',
    `Схема бэкапа: ${backup.schema} v${backup.version}`,
    `Версия приложения: ${backup.appVersion}`,
    `Экспортировано: ${backup.exportedAt}`,
    `Контрольная сумма backup.json (data): ${backup.checksum}`,
    '',
    'Состав архива:',
    '  manifest.json    — описание файлов, единицы, счётчики, контрольная сумма',
    '  backup.json      — полный бэкап v2 (восстановление через «Импорт файла»), включая «Мои рутины»',
    '  workouts.csv     — тренировки (сводка: дата, id, название, длительность, заметки, упр., сеты, объём)',
    '  sets.csv         — подходы (расширенный CSV; колонки как у экспорта тренировок)',
    '  weight.csv       — журнал веса и замеров из he_weight_log',
    '  measurements.csv — замеры тела (производные от журнала веса)',
    '  practices.csv    — практики: mindset / mobility / warmup / cooldown / stretch / sleep',
    '  README.txt       — этот файл',
    '',
    'Единицы и формат:',
    '  • вес — килограммы (kg); длина — сантиметры (cm); проценты — %, время — минуты (min);',
    '  • даты — локальные ISO YYYY-MM-DD; неделя начинается с понедельника;',
    '  • RPE/RIR: пустая ячейка = оценка не вводилась; RIR не выдумывается (rirMissing = «нет данных»);',
    '  • setType: work (по умолчанию) / warmup / drop / failure; isWarmup = 1 для разминочных;',
    '  • isPR = 1 только если флаг PR был записан в данных;',
    '  • шаблоны рутин («Мои рутины») — в backup.json → data.routineTemplates (ключ he_routine_templates_v1);',
    '  • в Hevy/Strong-подобных пресетах время суток не хранится (start_time = дата), вес в кг;',
    '    это формат для переноса — проверяйте импорт в целевое приложение.',
    '',
    'practices.csv колонки: kind,date,done,quality,score,minutes,note',
    '  mindset: score = уверенность/активация/фокус (1–5);',
    '  mobility: score = ROM 1–5; warmup/cooldown: quality = качество 1–5;',
    '  stretch: score = фокус, minutes = длительность; sleep: minutes = часы×60, quality = качество сна.',
    '',
    'Конфиденциальность: в экспорт не входят токены, пароли, PIN-локи и другие секреты.',
  ].join('\r\n');
}

export interface DiaryZipOptions extends DiaryBackupSources {
  backup?: DiaryBackupV2;
}

/**
 * Собрать ZIP со всем дневником (fflate; в localStorage не пишется).
 * Возвращает filename + bytes (Uint8Array) — сохранять через saveBlobApk.
 */
export async function buildDiaryZipV2(input: DiaryZipOptions = {}): Promise<DiaryZipResult> {
  const backup = input.backup ?? (await buildDiaryBackupV2(input));
  const data = backup.data;
  const workoutsCsv = workoutsCsvForZip(data.workouts);
  const setsCsv = exportWorkoutsExtendedCsv(data.workouts);
  const setsRows = Math.max(0, setsCsv.split('\n').length - 1);
  const weightCsv = weightCsvForZip(data.weightLog);
  const measurementsCsv = measurementsCsvForZip(data.measurements);
  const practices = practicesCsvForZip(data);
  const readme = readmeForZip(backup);

  const manifest: DiaryZipManifest = {
    schema: DIARY_ZIP_SCHEMA,
    version: 2,
    appVersion: backup.appVersion,
    exportedAt: backup.exportedAt,
    backup: {
      schema: backup.schema,
      version: backup.version,
      checksum: backup.checksum,
      counts: backup.counts,
    },
    units: { weight: 'kg', length: 'cm', date: 'YYYY-MM-DD', time: 'min' },
    files: [
      { path: 'manifest.json', description: 'Описание архива, единицы, контрольная сумма' },
      { path: 'backup.json', description: 'Полный бэкап v2 (JSON, включая рутины)' },
      { path: 'workouts.csv', description: 'Тренировки (сводка)', rows: workoutsCsv.rows },
      { path: 'sets.csv', description: 'Подходы (расширенный CSV)', rows: setsRows },
      { path: 'weight.csv', description: 'Журнал веса', rows: data.weightLog.length },
      { path: 'measurements.csv', description: 'Замеры тела', rows: data.measurements.length },
      {
        path: 'practices.csv',
        description: 'Практики (mindset/mobility/warmup/cooldown/stretch/sleep)',
        rows: practices.rows,
      },
      { path: 'README.txt', description: 'Колонки, единицы, версия схемы' },
    ],
  };

  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'backup.json': strToU8(JSON.stringify(backup, null, 2)),
    'workouts.csv': strToU8('\uFEFF' + workoutsCsv.csv),
    'sets.csv': strToU8('\uFEFF' + setsCsv),
    'weight.csv': strToU8('\uFEFF' + weightCsv),
    'measurements.csv': strToU8('\uFEFF' + measurementsCsv),
    'practices.csv': strToU8('\uFEFF' + practices.csv),
    'README.txt': strToU8(readme),
  };
  const bytes = zipSync(files, { level: 6 });
  return { filename: `diary_full_${localIsoDate()}.zip`, bytes, backup, manifest };
}
