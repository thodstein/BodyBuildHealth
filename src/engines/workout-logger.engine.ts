/**
 * Enhanced Workout Logger — Structured set/rep/session tracking.
 *
 * Features:
 *  - Session logging with full exercise/set/rep hierarchy
 *  - RPE/RIR/Velocity tracking per set
 *  - Auto 1RM calculation per set
 *  - Volume/intensity auto-calculation
 *  - Session summary with PR detection
 *  - Weekly/monthly rollups
 *  - Export to JSON/CSV
 *
 * Data stored in localStorage under 'he_workout_log_v2'.
 *
 * @module workout-logger-engine
 */

// Канон календарной даты живёт в core; здесь реэкспорт (исторический путь импорта
// используют дневники, экспорты и планировщик стронгмена/ТА).
import { localIsoDate as localIsoDateCanon, mondayOfIso } from '../core/local-date';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

import { epley1RM } from './e1rm';
import type { WorkoutLog } from '../core/types';

/**
 * Тип подхода в живой сессии (совместимо с Hevy/Strong):
 *  - `warmup` — разминочный: не входит в рабочий объём, e1RM и PR;
 *  - `work` — обычный рабочий (по умолчанию, если поле не задано);
 *  - `drop` — дроп-сет (дочерний подход после рабочего, объём/e1RM учитываются);
 *  - `failure` — отказной/AMRAP: RIR честно 0 только при явной отметке.
 */
export type WorkoutSetType = 'warmup' | 'work' | 'drop' | 'failure';

/** Сторона для унилатерального подхода: L/R (оба — B/undefined). */
export type WorkoutSetSide = 'L' | 'R' | 'B';

/** Нормализовать тип подхода из плана/UI/очереди; неизвестное → undefined (рабочий). */
export function normalizeWorkoutSetType(value: unknown): WorkoutSetType | undefined {
  const v = String(value ?? '')
    .trim()
    .toLowerCase();
  if (v === 'warmup' || v === 'warm-up' || v === 'warm_up' || v === 'разминка') return 'warmup';
  if (v === 'work' || v === 'working' || v === 'рабочий') return 'work';
  if (v === 'drop' || v === 'dropset' || v === 'дроп' || v === 'дроп-сет') return 'drop';
  if (v === 'failure' || v === 'amrap' || v === 'отказ' || v === 'до отказа') return 'failure';
  return undefined;
}

export function normalizeWorkoutSetSide(value: unknown): WorkoutSetSide | undefined {
  const v = String(value ?? '')
    .trim()
    .toUpperCase();
  if (v === 'L' || v === 'LEFT' || v === 'Л') return 'L';
  if (v === 'R' || v === 'RIGHT' || v === 'П') return 'R';
  if (v === 'B' || v === 'BOTH') return 'B';
  return undefined;
}

/** Разминочный подход не входит в рабочий объём/e1RM/PR. */
export function isWarmupWorkoutSet(set: Pick<WorkoutSet, 'setType'> | null | undefined): boolean {
  return normalizeWorkoutSetType(set?.setType) === 'warmup';
}

export interface LiveExtraSetTarget {
  weight: number;
  reps: number;
  rir: number;
  restSeconds?: number;
  setType?: WorkoutSetType;
  side?: WorkoutSetSide;
}

export interface LiveExtraExerciseMeta {
  name: string;
  muscleGroup: string;
  pattern?: string;
}

/**
 * Правки живой сессии на лету (план `he_pl_runtime` не переписывается):
 *  - extraSets — добавленные подходы сверх плана (ключ — фактическое имя упражнения);
 *  - extraExercises — упражнения, добавленные в сессию из каталога;
 *  - order — пользовательский порядок упражнений (фактические имена).
 * Хранится только в активной сессии/дневнике; после финиша остаются сами подходы.
 */
export interface LiveSessionEdits {
  extraSets?: Record<string, LiveExtraSetTarget[]>;
  extraExercises?: LiveExtraExerciseMeta[];
  order?: string[];
}

export interface WorkoutSet {
  setNumber: number;
  weightKg: number;
  reps: number;
  rpe: number;
  rir: number;
  velocityMs?: number;
  /** Тип подхода (warmup/рабочий/drop/failure). Отсутствует — обычный рабочий. */
  setType?: WorkoutSetType;
  /** Сторона унилатерального подхода (L/R); отсутствует — обычный/оба. */
  side?: WorkoutSetSide;
  /** Номер родительского подхода для дроп-сета/добивки. */
  parentSetNumber?: number;
  /** G9: секунды удержания изометрии (1..600); `undefined` — холда не было. */
  holdSec?: number;
  isPR: boolean;
  notes: string;
  plannedWeight?: number;
  plannedReps?: number;
  plannedRir?: number;
  plannedTempo?: string;
  actualTempo?: string;
  /** Оценка техники выполнения подхода: 3 (слабо) / 4 (норма) / 5 (отлично). */
  techniqueScore?: number;
  /** Пауза на груди (жим) — IPF-стиль, без отбива. */
  pause?: boolean;
  /** Подход с собственным весом (подтягивания/отжимания): вес 0 допустим. */
  bodyweight?: boolean;
  /**
   * RIR на подходе не вводили: `rir: 0` здесь — заполнитель обязательного поля,
   * а не «до отказа». Виджет и снапшот обязаны показывать «нет данных», иначе
   * подход без оценки уезжает в нагрузку как максимальный (RPE 10).
   */
  rirMissing?: boolean;
  /**
   * id элемента очереди виджета, которым записан подход (`set_add`).
   *
   * Нужен для идемпотентности: если процесс убили между записью подхода и
   * `he_widget_applied_ids`, тот же элемент придёт снова. По этому id видно,
   * что подход уже в живой сессии, и второй раз его не пишем. У подходов,
   * записанных в приложении/плеере, поля нет.
   */
  queueId?: string;
  /** Метка исходного элемента очереди (ms): fallback-дедуп retro без id. */
  sourceTs?: number;
}

/** Лимиты валидации подходов (guard от опечаток и повреждённых данных). */
// maxRir = 10 — шкала RPE = 10 − RIR; logSet клампит RIR в те же границы.
export const SET_LIMITS = { maxWeightKg: 500, maxReps: 100, maxRpe: 10, maxRir: 10 } as const;

/** G9: границы холда (секунды). 0/мусор — «холда нет», >600 — опечатка. */
export const HOLD_SEC_MIN = 1;
export const HOLD_SEC_MAX = 600;

/** G9: секунды удержания изометрии → целое 1..600 или `undefined` (холда нет). */
export function normalizeHoldSec(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n < HOLD_SEC_MIN) return undefined;
  return Math.round(Math.min(HOLD_SEC_MAX, n));
}

export function localIsoDate(value: Date = new Date()): string {
  return localIsoDateCanon(value);
}

export interface WorkoutExercise {
  exerciseId: string;
  exerciseName: string;
  pattern: string;
  muscleGroup: string;
  order: number;
  sets: WorkoutSet[];
  totalVolume: number;
  best1RM: number;
  avgRPE: number;
  /** Пересчёт при отмене подхода: счётчики опциональны, чтобы существующие
   *  конструкторы упражнений (импорт CSV, сессии из плана) оставались валидными. */
  totalSets?: number;
  totalReps?: number;
  prCount?: number;
}

/**
 * Замена упражнения внутри ЖИВОЙ сессии (тренажёр занят → взяли другое движение).
 *
 * План (`he_pl_runtime`) не меняется: запись живёт в сессии, поэтому переживает
 * перезапуск приложения и откатывается «Вернуть исходное». `from` — плановое имя
 * (стабильный ключ отката), `to` — фактическое имя, на которое пишутся подходы.
 */
export interface SessionExerciseSwap {
  from: string;
  to: string;
  muscleGroup?: string;
  at: number;
}

export interface WorkoutSession {
  sessionId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMin: number;
  focus: string;
  exercises: WorkoutExercise[];
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  avgIntensity: number;
  prCount: number;
  notes: string;
  weekNumber?: number;
  source?: string;
  provenanceSource?: string;
  planSnapshotId?: string;
  plannedSessionId?: string;
  mesocycleWeek: number;
  /** Замены упражнений в живой сессии (план не переписывается): «Вернуть исходное» — по `from`. */
  swaps?: SessionExerciseSwap[];
  /** Гибкие правки живой сессии: внеплановые подходы/упражнения/порядок (план не трогаем). */
  liveEdits?: LiveSessionEdits;
}

export interface WorkoutStats {
  totalSessions: number;
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  bestLifts: Record<string, { weight: number; reps: number; date: string }>;
  prCount: number;
  streak: number;
  weeklyVolume: { week: number; year?: number; volume: number; sessions: number }[];
  exerciseFrequency: Record<string, number>;
}

export interface WorkoutCSV {
  headers: string[];
  rows: string[][];
}

export function getISOWeekNumber(dateStr: string): number {
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return 0;
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/** ISO-год недели (отличается от календарного года у 1 января: 2021-01-01 → 2020-W53). */
export function getISOWeekYear(dateStr: string): number {
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return 0;
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  return d.getUTCFullYear();
}

// ═══════════════════════════════════════════════════════════════════════════
// Storage
// ═══════════════════════════════════════════════════════════════════════════

const LOG_KEY = 'he_workout_log_v2';
/** Живая (незавершённая) сессия: переживает закрытие приложения/свитка,
 *  кормит виджеты/пульт и позволяет продолжить тренировку. */
const ACTIVE_SESSION_KEY = 'he_workout_active_v1';
const PROGRESS_CACHE_KEY = 'he_workout_progress_cache';
const STATS_CACHE_KEY = 'he_workout_stats_cache';
const TRIM_KEY = 'he_workout_log_trimmed';
const CACHE_TTL = 1000 * 60 * 60 * 24; // 24 hours

/** Потолок хранимой истории. Срез делается на записи (см. `saveSessions`), поэтому
 *  отбрасывание старых сессий фиксируется через `markTrimmed`, а не происходит молча. */
export const MAX_STORED_SESSIONS = 2000;

export interface StorageTrimWarning {
  kept: number;
  at: number;
}

/** Запись о принудительном срезе истории (потолок MAX_STORED_SESSIONS или QuotaExceeded) — для уведомления в UI. */
export function getStorageTrimWarning(): StorageTrimWarning | null {
  try {
    const raw = localStorage.getItem(TRIM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Закрытое пользователем уведомление не возвращаем: при потолке срез
    // повторяется на каждой записи, и баннер иначе всплывал после каждой тренировки.
    if (parsed?.dismissed === true) return null;
    return parsed && typeof parsed.kept === 'number' && parsed.at ? parsed : null;
  } catch {
    return null;
  }
}

export function clearStorageTrimWarning(): void {
  // Запись не удаляем, а помечаем закрытой: удаление позволяло markTrimmed'у
  // воссоздать её на следующем сохранении, и баннер возвращался.
  try {
    const parsed = JSON.parse(localStorage.getItem(TRIM_KEY) || 'null');
    if (parsed && typeof parsed.kept === 'number') {
      localStorage.setItem(TRIM_KEY, JSON.stringify({ ...parsed, dismissed: true }));
      return;
    }
    localStorage.removeItem(TRIM_KEY);
  } catch {
    try {
      localStorage.removeItem(TRIM_KEY);
    } catch {}
  }
}

function markTrimmed(kept: number): void {
  try {
    // Тот же потолок, что уже закрыли, — не новость; более глубокий срез — новость.
    const prev = JSON.parse(localStorage.getItem(TRIM_KEY) || 'null');
    if (prev?.dismissed === true && prev.kept === kept) return;
    localStorage.setItem(TRIM_KEY, JSON.stringify({ kept, at: Date.now() }));
  } catch {}
}

export function loadSessions(): WorkoutSession[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    // Потолок нужен и на чтении — как защита от устаревшего blob'а, записанного до
    // введения лимита (сам срез теперь на записи, в saveSessions).
    return raw.sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, MAX_STORED_SESSIONS);
  } catch {
    return [];
  }
}

export function saveSessions(sessions: WorkoutSession[]): boolean {
  // Потолок применяем на записи: оставляем MAX_STORED_SESSIONS самых новых по дате
  // (та же сортировка, что в loadSessions). Раньше срез был только на чтении, и старые
  // сессии молча исчезали из журнала, хотя в localStorage ещё лежали.
  const sorted = sessions.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const toStore = sorted.slice(0, MAX_STORED_SESSIONS);
  const trimmed = toStore.length < sorted.length;
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(toStore));
    if (trimmed) markTrimmed(toStore.length);
    return true;
  } catch (e: any) {
    if (e?.name === 'QuotaExceededError' || String(e).includes('quota')) {
      const sortedAsc = sessions.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const trySave = (arr: WorkoutSession[], label: string) => {
        try {
          localStorage.setItem(LOG_KEY, JSON.stringify(arr));
          return true;
        } catch {
          return false;
        }
      };
      let kept: WorkoutSession[] | null = null;
      // Неограниченный массив в фолбэке писать нельзя: если квоту выбили другие ключи,
      // эта запись пройдёт — и в blob'е окажется больше потолка, а срез снова станет
      // молчаливым (loadSessions его спрячет). Потолок держим и здесь.
      const cappedAsc = sortedAsc.slice(-MAX_STORED_SESSIONS);
      if (trySave(cappedAsc, 'capped')) {
        if (cappedAsc.length < sortedAsc.length) markTrimmed(cappedAsc.length);
        return true;
      } else if (trySave(sortedAsc.slice(-500), '500')) {
        kept = sortedAsc.slice(-500);
      } else if (trySave(sortedAsc.slice(-100), '100')) {
        kept = sortedAsc.slice(-100);
      } else if (trySave(sortedAsc.slice(-50), '50')) {
        kept = sortedAsc.slice(-50);
      }
      if (kept) {
        markTrimmed(kept.length);
        return true;
      }
    }
    // Запись не легла: вызывающий обязан это знать — иначе архив «успешен», а данные потеряны.
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Session management
// ═══════════════════════════════════════════════════════════════════════════

export function startSession(
  focus: string,
  weekNumber: number,
  provenance?: Pick<WorkoutSession, 'source' | 'provenanceSource' | 'planSnapshotId' | 'plannedSessionId'>,
): WorkoutSession {
  return {
    sessionId: 'sess_' + Date.now(),
    date: localIsoDate(),
    startTime: new Date().toTimeString().slice(0, 5),
    endTime: '',
    durationMin: 0,
    focus,
    exercises: [],
    totalVolume: 0,
    totalSets: 0,
    totalReps: 0,
    avgIntensity: 0,
    prCount: 0,
    notes: '',
    weekNumber,
    mesocycleWeek: weekNumber % 4 || 4,
    ...provenance,
  };
}

export function addExerciseToSession(
  session: WorkoutSession,
  exercise: { id: string; name: string; pattern: string; muscleGroup: string },
): WorkoutSession {
  const ex: WorkoutExercise = {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    pattern: exercise.pattern,
    muscleGroup: exercise.muscleGroup,
    order: session.exercises.length + 1,
    sets: [],
    totalVolume: 0,
    best1RM: 0,
    avgRPE: 0,
  };
  return { ...session, exercises: [...session.exercises, ex] };
}

/**
 * Агрегаты одного упражнения по его подходам — один путь для записи и отмены:
 * иначе `totalSets`/`totalReps`/`prCount` появлялись только после «Отменить подход»
 * (их заполнял лишь undo-путь), а обычная сессия несла `undefined` в этих полях.
 */
export function recomputeExerciseTotals(e: WorkoutExercise): WorkoutExercise {
  const sets = e.sets || [];
  // Разминочные подходы не входят в рабочий объём, e1RM и средний RPE,
  // но остаются в totalSets (сколько всего записано) и totalReps.
  const workSets = sets.filter((st) => !isWarmupWorkoutSet(st));
  const totalVolume = workSets.reduce((s, st) => s + (st.weightKg || 0) * (st.reps || 0), 0);
  const best1RM = workSets.length > 0 ? Math.max(...workSets.map((s) => epley1RM(s.weightKg, s.reps))) : 0;
  const totalSets = sets.length;
  const totalReps = sets.reduce((s, st) => s + (st.reps || 0), 0);
  const rpeSets = workSets.length > 0 ? workSets : sets;
  const avgRPE =
    rpeSets.length > 0 ? Math.round((rpeSets.reduce((s, st) => s + (st.rpe || 0), 0) / rpeSets.length) * 10) / 10 : 0;
  const prCount = sets.filter((st) => st.isPR).length;
  return { ...e, sets, totalVolume, best1RM, totalSets, totalReps, avgRPE, prCount };
}

/** Точечно обновить поля подхода (тип/сторона/заметка/родитель) с пересчётом агрегатов. */
export function updateSetFields(
  session: WorkoutSession,
  exerciseIndex: number,
  setNumber: number,
  patch: Partial<Pick<WorkoutSet, 'setType' | 'side' | 'parentSetNumber' | 'notes'>>,
): WorkoutSession {
  if (!session || !Array.isArray(session.exercises)) return session;
  if (exerciseIndex < 0 || exerciseIndex >= session.exercises.length) return session;
  const exercises = session.exercises.map((e, i) => {
    if (i !== exerciseIndex) return e;
    const sets = (e.sets || []).map((st) => {
      if (Number(st.setNumber) !== Number(setNumber)) return st;
      const next: WorkoutSet = { ...st };
      if (Object.prototype.hasOwnProperty.call(patch, 'setType')) {
        const normalized = normalizeWorkoutSetType(patch.setType);
        if (normalized && normalized !== 'work') next.setType = normalized;
        else delete next.setType;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'side')) {
        const normalized = normalizeWorkoutSetSide(patch.side);
        if (normalized && normalized !== 'B') next.side = normalized;
        else delete next.side;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'parentSetNumber')) {
        const p = Number(patch.parentSetNumber);
        if (Number.isFinite(p) && p > 0) next.parentSetNumber = Math.round(p);
        else delete next.parentSetNumber;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'notes')) {
        next.notes = String(patch.notes ?? '').slice(0, 200);
      }
      // Разминочный подход не может быть PR (пересчитываем флаг при смене типа).
      if (isWarmupWorkoutSet(next)) next.isPR = false;
      return next;
    });
    return recomputeExerciseTotals({ ...e, sets });
  });
  return recomputeSessionTotals(session, exercises);
}

/**
 * Агрегаты сессии по упражнениям — тот же набор полей, что пишет `logSet` и
 * `removeLastSet`. Без этого отмена подхода оставляла в сессии `prCount` и
 * `avgIntensity` от удалённого сета: «PR за неделю» в хабе показывал рекорд,
 * которого в подходах уже нет.
 */
export function recomputeSessionTotals(session: WorkoutSession, exercises: WorkoutExercise[]): WorkoutSession {
  const totalVolume = exercises.reduce((s, e) => s + (e.totalVolume || 0), 0);
  const totalSets = exercises.reduce((s, e) => s + (e.sets || []).length, 0);
  const totalReps = exercises.reduce((s, e) => s + (e.sets || []).reduce((ss, st) => ss + (st.reps || 0), 0), 0);
  const avgIntensity =
    totalSets > 0
      ? Math.round((exercises.reduce((s, e) => s + (e.avgRPE || 0) * (e.sets || []).length, 0) / totalSets) * 10) / 10
      : 0;
  const prCount = exercises.reduce((s, e) => s + (e.sets || []).filter((st) => st.isPR).length, 0);
  return { ...session, exercises, totalVolume, totalSets, totalReps, avgIntensity, prCount };
}

export function logSet(
  session: WorkoutSession,
  exerciseIndex: number,
  set: Omit<WorkoutSet, 'isPR'>,
  previousBestWeight?: number,
): { session: WorkoutSession; success: boolean; reason?: string; discardReason?: string } {
  const exercises = [...session.exercises];
  if (exerciseIndex < 0 || exerciseIndex >= exercises.length)
    return { session, success: false, reason: 'Упражнение не найдено', discardReason: 'Упражнение не найдено' };
  const ex = { ...exercises[exerciseIndex] };

  const weightKg = Math.max(0, Number(set.weightKg) || 0);
  const reps = Math.max(0, Math.round(Number(set.reps) || 0));
  const rpe = Math.max(0, Math.min(10, Number(set.rpe) || 0));
  // RIR — шкала 0…10 (RPE = 10 − RIR). 20 допускалось исторически и давало
  // «RIR 15 / RPE 0»: подход с несуществующей оценкой попадал в нагрузку.
  // `rirMissing` — «оценку не вводили»: ноль остаётся заполнителем обязательного
  // поля, и читатели (снапшот виджета) обязаны показать «нет данных», а не «до отказа».
  const rirMissing = set.rirMissing === true;
  const rir = rirMissing ? 0 : Math.max(0, Math.min(10, Number(set.rir) || 0));
  // Скорость штанги (VBT): пишется только осмысленный диапазон (0..5 м/с —
  // выше — опечатка/не тот снаряд), иначе undefined.
  const rawVel = Number(set.velocityMs);
  const velocityMs = Number.isFinite(rawVel) && rawVel > 0 && rawVel <= 5 ? Math.round(rawVel * 100) / 100 : undefined;
  // G9: холд изометрии — секунды 1..600; ноль/мусор не «удержание 0 секунд», а «нет».
  const holdSec = normalizeHoldSec(set.holdSec);
  // id элемента виджет-очереди: JSON-терпимо (строка ограниченной длины), иначе
  // в подход уехало бы «undefined» или объект из битого элемента.
  const queueIdRaw = set.queueId;
  const queueId = typeof queueIdRaw === 'string' && queueIdRaw.trim() ? queueIdRaw.trim().slice(0, 64) : undefined;
  const sourceTsRaw = Number(set.sourceTs);
  const sourceTs = Number.isFinite(sourceTsRaw) && sourceTsRaw > 0 ? Math.round(sourceTsRaw) : undefined;

  // Подход с собственным весом (вес 0) валиден, если снаряд не предполагает
  // отягощение: раньше любой BW-подход отклонялся и день с турником нельзя было
  // записать. Тоннаж такого подхода 0, e1RM/PR для него не считаем.
  const isBodyweight = set.bodyweight === true && weightKg <= 0 && reps > 0;
  if ((weightKg <= 0 && !isBodyweight) || reps <= 0)
    return {
      session,
      success: false,
      reason: 'Вес и повторения должны быть больше 0',
      discardReason: 'Вес и повторения должны быть больше 0',
    };
  if (weightKg > SET_LIMITS.maxWeightKg)
    return {
      session,
      success: false,
      reason: `Вес превышает лимит ${SET_LIMITS.maxWeightKg} кг`,
      discardReason: `Вес превышает лимит ${SET_LIMITS.maxWeightKg} кг`,
    };
  if (reps > SET_LIMITS.maxReps)
    return {
      session,
      success: false,
      reason: `Повторения превышают лимит ${SET_LIMITS.maxReps}`,
      discardReason: `Повторения превышают лимит ${SET_LIMITS.maxReps}`,
    };

  const setType = normalizeWorkoutSetType(set.setType);
  const side = normalizeWorkoutSetSide(set.side);
  const parentRaw = Number(set.parentSetNumber);
  const parentSetNumber =
    Number.isFinite(parentRaw) && parentRaw > 0 ? Math.round(Math.min(SET_LIMITS.maxReps, parentRaw)) : undefined;
  const estimated1RM = epley1RM(weightKg, reps);
  // PR по расчётному 1RM (а не только по весу): 80кг×5 (e1RM 93) > 82кг×1 (e1RM 85).
  // Разминочные подходы не участвуют в базисе и не могут быть PR.
  const prevWorkSets = ex.sets.filter((s) => !isWarmupWorkoutSet(s));
  const sessionBestE1RM =
    prevWorkSets.length > 0 ? Math.max(...prevWorkSets.map((s) => epley1RM(s.weightKg, s.reps))) : 0;
  // PR по e1RM защищены от «удара вниз»: сет не может быть PR, если его e1RM ниже
  // текущего максимального (иначе правдоподобная последовательность, но противоречит
  // определению PR-базиса). Строго больше: повтор того же лучшего сета — не рекорд,
  // иначе каждое повторение одного веса×повторов увеличивало prCount.
  const e1rmPrOk = sessionBestE1RM === 0 ? false : estimated1RM > sessionBestE1RM;
  // PR считаем только против реального базиса: первый подход в истории не PR сам по себе,
  // иначе каждое первое упражнение каждой сессии «бьёт рекорд».
  const isPR =
    !isBodyweight &&
    setType !== 'warmup' &&
    (e1rmPrOk || (previousBestWeight != null && previousBestWeight > 0 && weightKg > previousBestWeight));

  ex.sets = [
    ...ex.sets,
    {
      setNumber: set.setNumber,
      weightKg,
      reps,
      rpe,
      rir,
      rirMissing: rirMissing ? true : undefined,
      velocityMs,
      holdSec,
      ...(setType && setType !== 'work' ? { setType } : {}),
      ...(side && side !== 'B' ? { side } : {}),
      ...(parentSetNumber ? { parentSetNumber } : {}),
      isPR,
      notes: set.notes || '',
      techniqueScore: set.techniqueScore,
      plannedWeight: set.plannedWeight,
      plannedReps: set.plannedReps,
      plannedRir: set.plannedRir,
      plannedTempo: set.plannedTempo,
      actualTempo: set.actualTempo,
      pause: set.pause === true ? true : undefined,
      bodyweight: isBodyweight ? true : undefined,
      queueId,
      sourceTs,
    },
  ];
  exercises[exerciseIndex] = recomputeExerciseTotals(ex);

  return { session: recomputeSessionTotals(session, exercises), success: true };
}

/** Максимальная правдоподобная длительность сессии: страховка от «стенных» часов,
 *  когда тренировку начали вчера вечером, а завершили утром следующего дня (иначе
 *  в историю и в sRPE уезжает ~10 часов). */
export const MAX_SESSION_DURATION_MIN = 360;

/**
 * Удалить последний записанный подход упражнения (с максимальным setNumber) — «Отменить подход».
 * Агрегаты пересчитываются так же, как в logSet. Входная сессия не мутируется.
 */
export function removeLastSet(
  session: WorkoutSession,
  exerciseIndex: number,
): { session: WorkoutSession; success: boolean; removed?: WorkoutSet } {
  const exercises = (session.exercises || []).map((e) => ({ ...e, sets: [...(e.sets || [])] }));
  if (exerciseIndex < 0 || exerciseIndex >= exercises.length) {
    return { session, success: false };
  }
  const ex = exercises[exerciseIndex];
  if (!ex.sets || ex.sets.length === 0) return { session, success: false };
  const maxIdx = ex.sets.reduce((mi, s, i) => (Number(s.setNumber) >= Number(ex.sets[mi].setNumber) ? i : mi), 0);
  const removed = ex.sets[maxIdx];
  ex.sets = ex.sets.slice(0, maxIdx).concat(ex.sets.slice(maxIdx + 1));
  exercises[exerciseIndex] = recomputeExerciseTotals(ex);
  // Сессионные агрегаты пересчитываются полностью: раньше `prCount` и `avgIntensity`
  // оставались от удалённого подхода (PR «за неделю» без самого рекорда).
  return { session: recomputeSessionTotals(session, exercises), success: true, removed };
}

export interface FinishSessionResult {
  session: WorkoutSession;
  /** Легла ли сессия в журнал. `false` — живая сессия осталась единственной копией. */
  saved: boolean;
  /**
   * Завершать было нечего: ни одного подхода. В журнал такая сессия не пишется
   * (0 подходов — не тренировка), и `saved` тогда false по другой причине, чем отказ
   * хранилища: вызывающий обязан очистить живую копию и не показывать «ошибку записи».
   */
  empty?: boolean;
}

/**
 * Завершить тренировку и СООБЩИТЬ, легла ли она в журнал.
 *
 * Нужен там, где после завершения удаляется живая сессия: плеер и виджет-фолбэк
 * раньше не проверяли `saveSessions`, ставили «сохранено» и стирали
 * `he_workout_active_v1` — при квоте единственная копия тренировки исчезала.
 */
export function finishSessionWithSave(
  session: WorkoutSession,
  notes: string = '',
  durationMinOverride?: number,
): FinishSessionResult {
  let endTime = new Date().toTimeString().slice(0, 5);
  // Битая/пустая startTime (старая запись в localStorage) не должна ронять завершение:
  // раньше `split(':')` давал NaN, и «✓ Завершить» из виджета молча не срабатывал.
  const startParts = String(session.startTime || '')
    .split(':')
    .map(Number);
  const endParts = endTime.split(':').map(Number);
  const validStart = startParts.length >= 2 && Number.isFinite(startParts[0]) && Number.isFinite(startParts[1]);
  const startMin = validStart ? startParts[0] * 60 + startParts[1] : 0;
  const endMin = endParts[0] * 60 + endParts[1];
  let durationMin = validStart ? (endMin >= startMin ? endMin - startMin : 1440 - startMin + endMin) : 0;

  // Плеер знает реальную длительность по таймеру сессии и передаёт её явно.
  // Без override (например, завершение из виджета) клампим «стенную» разницу.
  // Явный 0 — «длительность неизвестна» (архив вчерашней сессии без валидного старта):
  // не подменяем её «стенными» часами через полночь.
  const hasOverride = durationMinOverride !== undefined;
  const override = Number(durationMinOverride);
  if (hasOverride && Number.isFinite(override) && override >= 0) {
    // Потолок действует и для явной длительности: продолжение вчерашней сессии на
    // следующее утро давало «14 часов» в дневнике и в sRPE-нагрузке (ACWR).
    durationMin = Math.min(Math.round(override), MAX_SESSION_DURATION_MIN);
    // Конец = старт + длительность: архив прошлого дня не должен выглядеть как
    // «18:30–09:05 (90 мин)» с сегодняшним временем.
    if (validStart && durationMin > 0) {
      const endTotal = startMin + durationMin;
      endTime = `${String(Math.floor((endTotal % 1440) / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}`;
    } else if (validStart) {
      // Нулевая длительность (retro-подход из очереди): конец = начало, а не
      // «сейчас» — иначе запись вчерашней даты имела endTime сегодняшнего дня.
      endTime = `${String(startParts[0]).padStart(2, '0')}:${String(startParts[1]).padStart(2, '0')}`;
    }
  } else durationMin = Math.min(durationMin, MAX_SESSION_DURATION_MIN);
  durationMin = Math.max(0, durationMin);

  const finished = { ...session, endTime, durationMin, notes };
  // Ноль подходов — не тренировка: в журнал такую сессию не пишем (пустые записи
  // засоряют дневник, историю и статистику). Отдаём `empty`, чтобы вызывающий
  // снял живой ключ и не выдал это за отказ хранилища.
  if (!isActiveSessionWorthSaving(finished)) return { session: finished, saved: false, empty: true };
  const sessions = loadSessions();
  // Идемпотентно: одну и ту же сессию могут завершить и виджет, и плеер. Повторная
  // запись того же sessionId не должна удваивать историю, объём, серии и PR-статистику.
  const idx = sessions.findIndex((s) => s.sessionId === finished.sessionId);
  if (idx >= 0) sessions[idx] = finished;
  else sessions.push(finished);
  // Результат записи НЕ выбрасываем: он нужен вызывающему (см. FinishSessionResult).
  const wrote = saveSessions(sessions);
  // `wrote` — «запись легла», а не «сессия в журнале»: saveSessions режет журнал до
  // MAX_STORED_SESSIONS по дате, и завершённая сессия может вылететь из среза (сбитые
  // часы, импорт будущих дат). Вызывающий после `saved` удаляет живую сессию, поэтому
  // проверяем членство — тот же второй шлюз, что в archiveActiveSession.
  const saved = wrote && loadSessions().some((s) => s.sessionId === finished.sessionId);
  return { session: finished, saved };
}

/**
 * Прежний контракт: вернуть завершённую сессию, не сообщая, легла ли запись.
 * Оставлен для вызывающих, которые живую сессию не удаляют (экспорт, тесты).
 */
export function finishSession(
  session: WorkoutSession,
  notes: string = '',
  durationMinOverride?: number,
): WorkoutSession {
  return finishSessionWithSave(session, notes, durationMinOverride).session;
}

/** Обновить существующую сессию в localStorage. Возвращает null, если сессия не найдена. */
export function updateSession(sessionId: string, patch: Partial<WorkoutSession>): WorkoutSession | null {
  const sessions = loadSessions();
  const idx = sessions.findIndex((s) => s.sessionId === sessionId);
  if (idx < 0) return null;
  const updated: WorkoutSession = { ...sessions[idx], ...patch };
  sessions[idx] = updated;
  saveSessions(sessions);
  return updated;
}

/** Удалить сессию из localStorage. */
export function deleteSession(sessionId: string): boolean {
  const sessions = loadSessions();
  const next = sessions.filter((s) => s.sessionId !== sessionId);
  if (next.length === sessions.length) return false;
  const wrote = saveSessions(next);
  return wrote && loadSessions().every((s) => s.sessionId !== sessionId);
}

// ═══════════════════════════════════════════════════════════════════════════
// Live (active) session — незавершённая тренировка
// ═══════════════════════════════════════════════════════════════════════════

/** Сигнал «живая сессия изменилась»: карточка продолжения обновляется без перерисовки. */
function notifyActiveSessionChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('he-active-session-changed'));
    }
  } catch {
    /* нет window/событий — тихо */
  }
}

/** Стоит ли хранить сессию как «живую»: без подходов хранить нечего. */
export function isActiveSessionWorthSaving(session: WorkoutSession | null | undefined): boolean {
  return !!session && (session.exercises || []).some((e) => (e.sets || []).length > 0);
}

/** Живая сессия + служебные поля (когда сохранена, сколько сетов в плане дня). */
export type ActiveSession = WorkoutSession & {
  savedAt?: number;
  plannedSetsTotal?: number;
  /**
   * Сессию начали явно (тап «Начать тренировку», в т.ч. с виджета), но подходов
   * ещё нет. Без этой метки `loadActiveSession` считает такую запись пустой и
   * выбрасывает — «начатая» тренировка молча исчезала.
   */
  startedWithoutSets?: boolean;
};

/** Сохранить живую сессию (автосейв каждого подхода).
 *  plannedSets — плановое число подходов дня: без него прогресс живой сессии
 *  нечестен (2/2 = 100% при восьми запланированных).
 *  `allowEmpty` — явный старт тренировки: подходов ещё нет, но сессия уже идёт и
 *  должна пережить перезагрузку. Автосейв так не делает: пустой черновик не нужен. */
export function saveActiveSession(
  session: WorkoutSession | null | undefined,
  plannedSets?: number,
  opts?: { plannedTotalMax?: boolean; allowEmpty?: boolean },
): boolean {
  if (!session) return false;
  const worth = isActiveSessionWorthSaving(session);
  if (!worth && opts?.allowEmpty !== true) return false;
  try {
    let planned = Math.max(0, Math.round(Number(plannedSets) || 0));
    // План дня — знаменатель прогресса: путь из виджета не должен его уменьшать
    // (план дня, пересчитанный из другого источника, иначе «рисует» ложные 100%).
    // Заодно сохраняем прежний план, если новый не передан вовсе.
    try {
      const prev = loadActiveSession();
      if (prev && prev.sessionId === session.sessionId) {
        const prevPlanned = Math.max(0, Number(prev.plannedSetsTotal) || 0);
        if (opts?.plannedTotalMax) planned = Math.max(planned, prevPlanned);
        else if (planned === 0) planned = prevPlanned;
      }
    } catch {
      /* предыдущая сессия недоступна — не блокируем запись */
    }
    const payload: ActiveSession = { ...session, savedAt: Date.now() };
    // Метка живёт только пока подходов нет: с первым подходом это обычная сессия.
    if (!worth) payload.startedWithoutSets = true;
    else delete payload.startedWithoutSets;
    if (planned > 0) payload.plannedSetsTotal = planned;
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload));
    notifyActiveSessionChanged();
    return true;
  } catch {
    return false;
  }
}

/** Прочитать живую сессию (битые/пустые данные → null). */
export function loadActiveSession(): ActiveSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.exercises)) return null;
    // Явно начатая сессия без подходов — тоже живая: иначе тап «Начать» с виджета
    // не переживал перезагрузку и виджет терял состояние «идёт тренировка».
    if (!isActiveSessionWorthSaving(parsed) && parsed.startedWithoutSets !== true) return null;
    return parsed as ActiveSession;
  } catch {
    return null;
  }
}

/**
 * Сбросить живую сессию (после сохранения или отказа).
 *
 * `sessionId` — удалять только свою запись: между чтением и очисткой в ключ мог лечь
 * черновик другой сессии (вторая вкладка, виджет), и `clearActiveSession()` без
 * проверки стирал бы уже начатую тренировку.
 */
export function clearActiveSession(sessionId?: string): void {
  try {
    if (sessionId) {
      let stored: any = null;
      try {
        stored = JSON.parse(localStorage.getItem(ACTIVE_SESSION_KEY) || 'null');
      } catch {
        stored = null;
      }
      // Чужой валидный черновик не трогаем; битый JSON чистим как мусор.
      if (stored && typeof stored === 'object' && stored.sessionId && stored.sessionId !== sessionId) return;
    }
    localStorage.removeItem(ACTIVE_SESSION_KEY);
    notifyActiveSessionChanged();
  } catch {
    /* ignore */
  }
}

/** Начало сессии в локальной зоне: date 'YYYY-MM-DD' + startTime 'HH:MM'. */
function localSessionStartMs(date: string, startTime: string): number {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').slice(0, 10));
  const tm = /^(\d{1,2}):(\d{2})/.exec(String(startTime || ''));
  if (!dm || !tm) return NaN;
  const t = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2]), 0, 0).getTime();
  return Number.isFinite(t) ? t : NaN;
}

/**
 * Незавершённая живая сессия не должна исчезать молча: автосейв новой тренировки затирает
 * её в localStorage. Архивируем в историю с реальной длительностью «старт → последний
 * автосейв»; если старт битый, длительность честно 0 (finishSession не изобретает часы
 * через полночь). Пустая сессия (без единого подхода) ничего не архивирует.
 * Если историю записать не удалось (квота), живая сессия остаётся: терять её нельзя.
 */
export function archiveActiveSession(note = ''): WorkoutSession | null {
  const active = loadActiveSession();
  if (!active || !(active.exercises || []).some((ex) => (ex.sets || []).length > 0)) return null;
  const startMs = localSessionStartMs(String(active.date || ''), String(active.startTime || ''));
  const savedMs = Number(active.savedAt) || 0;
  let durationMin = 0;
  if (Number.isFinite(startMs) && savedMs > startMs) {
    durationMin = Math.min(MAX_SESSION_DURATION_MIN, Math.round((savedMs - startMs) / 60000));
  }
  // Служебные поля живой сессии (когда автосейв, план дня, метка явного старта) —
  // не факты тренировки: в историю они не пишутся.
  const {
    savedAt: _savedAt,
    plannedSetsTotal: _plannedTotal,
    startedWithoutSets: _startedEmpty,
    ...cleanSession
  } = active;
  const { session: archived, saved } = finishSessionWithSave(
    cleanSession,
    note || `Незавершённая тренировка ${active.date}: сохранена при старте новой`,
    durationMin,
  );
  // Запись могла не лечь (квота/приватный режим): тогда живую сессию НЕ снимаем,
  // иначе подходы исчезнут и из истории, и из автосейва. Членство сессии в журнале
  // `saved` уже гарантирует (второй шлюз там же) — повторный разбор журнала не нужен.
  if (!saved) return null;
  // Только свою запись: пока шла запись, в ключ мог лечь черновик другой сессии.
  clearActiveSession(archived.sessionId);
  return archived;
}

/** Сводка живой сессии для пульта/виджетов: сеты, тоннаж, текущее упражнение. */
export interface ActiveSessionSummary {
  sessionId: string;
  focus: string;
  date: string;
  setsDone: number;
  setsPlanned: number;
  volumeKg: number;
  currentExercise: string;
  progressPct: number;
}
export function summarizeActiveSession(
  session: WorkoutSession | null | undefined,
  plannedSets?: number,
): ActiveSessionSummary | null {
  if (!session) return null;
  // Явно начатая сессия без подходов — тоже «идёт», но только в свой день: иначе
  // брошенный вчерашний старт держал бы «● Идёт» и «+ Сет» до следующей тренировки.
  const startedEmpty = (session as ActiveSession).startedWithoutSets === true;
  if (!isActiveSessionWorthSaving(session) && !(startedEmpty && session.date === localIsoDate())) return null;
  const setsDone = (session.exercises || []).reduce((s, e) => s + (e.sets || []).length, 0);
  const volumeKg = (session.exercises || []).reduce((s, e) => s + (e.totalVolume || 0), 0);
  const lastWithSets = [...(session.exercises || [])].reverse().find((e) => (e.sets || []).length > 0);
  const planned = Math.max(
    Math.round(Number(plannedSets) || 0),
    Math.round(Number((session as ActiveSession).plannedSetsTotal) || 0),
    setsDone,
  );
  return {
    sessionId: session.sessionId,
    focus: session.focus || 'Тренировка',
    date: session.date,
    setsDone,
    setsPlanned: planned,
    volumeKg: Math.round(volumeKg),
    currentExercise: lastWithSets?.exerciseName || (session.exercises || [])[0]?.exerciseName || '',
    progressPct: planned > 0 ? Math.max(0, Math.min(100, Math.round((setsDone / planned) * 100))) : 0,
  };
}

/** Убрать legacy-маркеры из имени упражнения («[superset:1]», «[note:...]»), которыми
 *  старые версии формы загрязняли exerciseName. */
export function cleanLegacyExerciseName(name: string): string {
  return (name || '')
    .replace(/\s*\[superset:\d+\]/gi, '')
    .replace(/\s*\[note:[^\]]*\]/gi, '')
    .trim();
}

/** Контентная сигнатура тренировки для детекции дублей:
 *  дата + отсортированные (упражнение, подходы: вес|повт|RIR|RPE). */
export function workoutContentSignature(log: { date: string; exercises: WorkoutLog['exercises'] }): string {
  const exParts = (log.exercises || [])
    .map(
      (ex) =>
        `${ex.exerciseName}:${(ex.sets || []).map((s) => `${s.weight}|${s.reps}|${s.rir ?? ''}|${s.rpe ?? ''}`).join(';')}`,
    )
    .sort();
  return `${log.date}|${exParts.join('~')}`;
}

/**
 * Найти дубли тренировок: одинаковые (дата + полный контент упражнений/подходов).
 * Возвращает пары { keep, dupes } — keep = запись с наибольшим id (детерминированно),
 * dupes = копии для удаления. Чистая функция (без хранилища).
 */
export function findDuplicateWorkouts(logs: WorkoutLog[]): { keep: WorkoutLog; dupes: WorkoutLog[] }[] {
  const bySig = new Map<string, WorkoutLog[]>();
  for (const log of logs) {
    const sig = workoutContentSignature(log);
    if (!bySig.has(sig)) bySig.set(sig, []);
    bySig.get(sig)!.push(log);
  }
  const out: { keep: WorkoutLog; dupes: WorkoutLog[] }[] = [];
  for (const group of bySig.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => (b.id || '').localeCompare(a.id || ''));
    out.push({ keep: sorted[0], dupes: sorted.slice(1) });
  }
  return out;
}

/** Обратный маппер WorkoutLog → WorkoutSession (для зеркалирования IDB → localStorage).
 *  Сохраняет id как sessionId, чтобы удаление/обновление работало в обоих слоях. */
export function workoutLogToSession(log: WorkoutLog): WorkoutSession {
  const exercises: WorkoutExercise[] = (log.exercises || []).map((ex) => {
    const sets: WorkoutSet[] = (ex.sets || []).map((st, i) => ({
      setNumber: i + 1,
      weightKg: st.weight || 0,
      reps: st.reps || 0,
      rpe: st.rpe || 0,
      // Прежний `?? 2` выдумывал измерение для записи без RIR: пишем 0 и метку
      // «не вводили», как на пути logSet (0 без метки значит «до отказа»).
      rir: st.rir ?? 0,
      rirMissing: st.rirMissing === true ? true : undefined,
      velocityMs: undefined,
      // G9: холд переживает журнал → сессию (зеркало localStorage для дневника).
      holdSec: normalizeHoldSec(st.holdSec),
      isPR: false,
      notes: '',
      techniqueScore: st.techniqueScore,
      plannedWeight: st.plannedWeight,
      plannedReps: st.plannedReps,
      plannedRir: st.plannedRir,
      plannedTempo: st.plannedTempo,
      actualTempo: st.actualTempo,
      pause: st.pause === true ? true : undefined,
    }));
    return {
      exerciseId: ex.exerciseId,
      exerciseName: ex.exerciseName,
      pattern: ex.isCompound ? 'compound' : 'isolation',
      muscleGroup: '',
      order: 0,
      sets,
      totalVolume: ex.totalVolume || sets.reduce((s, x) => s + x.weightKg * x.reps, 0),
      best1RM: ex.estimated1RM || Math.max(0, ...sets.map((x) => epley1RM(x.weightKg, x.reps))),
      avgRPE: sets.length > 0 ? Math.round((sets.reduce((s, x) => s + x.rpe, 0) / sets.length) * 10) / 10 : 0,
    };
  });
  return {
    sessionId: log.id,
    date: log.date,
    startTime: '00:00',
    endTime: '00:00',
    durationMin: log.duration || 0,
    focus: log.split || 'Тренировка',
    exercises,
    totalVolume: exercises.reduce((s, e) => s + e.totalVolume, 0),
    totalSets: exercises.reduce((s, e) => s + e.sets.length, 0),
    totalReps: exercises.reduce((s, e) => s + e.sets.reduce((ss, st) => ss + st.reps, 0), 0),
    avgIntensity: 0,
    prCount: 0,
    notes: log.notes || '',
    weekNumber: log.weekNumber,
    source: log.source ?? log.provenanceSource,
    provenanceSource: log.provenanceSource ?? log.source,
    planSnapshotId: log.planSnapshotId,
    plannedSessionId: log.plannedSessionId,
    mesocycleWeek: 0,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Analytics
// ═══════════════════════════════════════════════════════════════════════════

export function getWorkoutStats(): WorkoutStats {
  const sessions = loadSessions();
  const bestLifts: Record<string, { weight: number; reps: number; date: string }> = {};
  let prCount = 0;
  const exerciseFreq: Record<string, number> = {};

  for (const sess of sessions) {
    if (!Array.isArray(sess.exercises)) continue;
    for (const ex of sess.exercises) {
      if (!ex || !ex.exerciseName) continue;
      exerciseFreq[ex.exerciseName] = (exerciseFreq[ex.exerciseName] || 0) + 1;
      if (!Array.isArray(ex.sets)) continue;
      for (const set of ex.sets) {
        if (!set) continue;
        if (set.isPR) prCount++;
        const key = ex.exerciseName;
        const estRM = epley1RM(set.weightKg, set.reps);
        if (!bestLifts[key] || estRM > epley1RM(bestLifts[key].weight, bestLifts[key].reps)) {
          bestLifts[key] = { weight: set.weightKg, reps: set.reps, date: sess.date };
        }
      }
    }
  }

  // Weekly volume (ISO week + ISO year — недели разных лет не схлопываются)
  const weekMap = new Map<string, { year: number; week: number; volume: number; sessions: number }>();
  for (const sess of sessions) {
    const weekNum = getISOWeekNumber(sess.date);
    const year = getISOWeekYear(sess.date);
    const key = `${year}-W${weekNum}`;
    if (!weekMap.has(key)) weekMap.set(key, { year, week: weekNum, volume: 0, sessions: 0 });
    const w = weekMap.get(key)!;
    w.volume += sess.totalVolume;
    w.sessions++;
  }

  // Streak
  let streak = 0;
  const dates = [...new Set(sessions.map((s) => s.date))].sort().reverse();
  const today = new Date();
  for (let i = 0; i < dates.length; i++) {
    const expected = new Date(today);
    expected.setDate(expected.getDate() - i);
    if (dates[i] === localIsoDate(expected)) streak++;
    else break;
  }

  return {
    totalSessions: sessions.length,
    totalVolume: sessions.reduce((s, sess) => s + sess.totalVolume, 0),
    totalSets: sessions.reduce((s, sess) => s + sess.totalSets, 0),
    totalReps: sessions.reduce((s, sess) => s + sess.totalReps, 0),
    bestLifts,
    prCount,
    streak,
    weeklyVolume: [...weekMap.values()]
      .sort((a, b) => a.year - b.year || a.week - b.week)
      .map(({ year, week, volume, sessions }) => ({ week, year, volume, sessions })),
    exerciseFrequency: exerciseFreq,
  };
}

export function getRecentPRs(limit: number = 5): { exercise: string; weight: number; reps: number; date: string }[] {
  const sessions = loadSessions();
  const prs: { exercise: string; weight: number; reps: number; date: string }[] = [];

  for (const sess of sessions) {
    if (!Array.isArray(sess.exercises)) continue;
    for (const ex of sess.exercises) {
      if (!ex || !Array.isArray(ex.sets)) continue;
      for (const set of ex.sets) {
        if (set && set.isPR)
          prs.push({ exercise: ex.exerciseName, weight: set.weightKg, reps: set.reps, date: sess.date });
      }
    }
  }

  return prs.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

export function exportToCSV(): WorkoutCSV {
  const sessions = loadSessions();
  const headers = ['Date', 'Exercise', 'Set', 'Weight', 'Reps', 'RPE', 'RIR', '1RM', 'PR', 'Session Focus'];
  const rows: string[][] = [];

  for (const sess of sessions) {
    if (!Array.isArray(sess.exercises)) continue;
    for (const ex of sess.exercises) {
      if (!ex || !Array.isArray(ex.sets)) continue;
      for (const set of ex.sets) {
        if (!set) continue;
        const estRM = epley1RM(set.weightKg, set.reps);
        rows.push([
          sess.date,
          ex.exerciseName,
          String(set.setNumber),
          String(set.weightKg),
          String(set.reps),
          String(set.rpe),
          String(set.rir),
          String(estRM),
          set.isPR ? 'Yes' : 'No',
          sess.focus,
        ]);
      }
    }
  }

  return { headers, rows };
}

/** Разбить CSV-строку с учётом кавычек; поддерживает запятую и точку с запятой. */
export function splitCSVRow(line: string): string[] {
  const commas = (line.match(/,/g) || []).length;
  const semis = (line.match(/;/g) || []).length;
  const sep = semis > commas ? ';' : ',';
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/**
 * importSessionsFromCSV — импорт тренировок из CSV (форматы exportToCSV и экспорта хаба:
 * date,exercise,set,weight,reps[,rpe[,rir[,notes]]] и Date,Exercise,Set,Weight,Reps,RPE,RIR,1RM,PR,Focus).
 * Группирует по дате → сессии, по упражнению → упражнения, пересчитывает тоталы/1RM/avgRPE,
 * weekNumber = ISO-неделя даты, isPR — по росту e1RM внутри упражнения.
 * Добавляет в he_workout_log_v2 (зеркалируется в IndexedDB при следующем чтении). */
export function importSessionsFromCSV(text: string): {
  importedSessions: number;
  importedSets: number;
  errors: string[];
} {
  const errors: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { importedSessions: 0, importedSets: 0, errors: ['Пустой ввод.'] };

  // пропустить заголовок
  let start = 0;
  if (/^date/i.test(lines[0]) || /^"date/i.test(lines[0])) start = 1;

  const byDate: Record<
    string,
    { exName: string; setNumber: number; weight: number; reps: number; rpe: number; rir: number; notes: string }[]
  > = {};
  let lineNo = 0;
  for (let i = start; i < lines.length; i++) {
    lineNo = i + 1;
    const cols = splitCSVRow(lines[i]);
    if (cols.length < 5) {
      errors.push(`Строка ${lineNo}: мало колонок (нужно ≥5: date,exercise,set,weight,reps).`);
      continue;
    }
    const [date, exercise, setStr, weightStr, repsStr, rpeStr, rirStr, notesCol] = cols;
    if (!/^\d{4}-\d{2}-\d{2}/.test(date)) {
      errors.push(`Строка ${lineNo}: дата не YYYY-MM-DD («${date}»).`);
      continue;
    }
    const set = parseInt(setStr) || 1;
    const weight = parseFloat(weightStr);
    const reps = parseInt(repsStr);
    if (isNaN(weight) || isNaN(reps)) {
      errors.push(`Строка ${lineNo}: вес/повт не число.`);
      continue;
    }
    if (weight > SET_LIMITS.maxWeightKg || weight <= 0) {
      errors.push(`Строка ${lineNo}: вес вне лимита (0..${SET_LIMITS.maxWeightKg}).`);
      continue;
    }
    if (reps > SET_LIMITS.maxReps || reps <= 0) {
      errors.push(`Строка ${lineNo}: повторения вне лимита (1..${SET_LIMITS.maxReps}).`);
      continue;
    }
    const rpe = rpeStr ? parseFloat(rpeStr) || 0 : 0;
    const rirRaw = rirStr !== undefined && rirStr !== '' ? parseFloat(rirStr) : 2;
    const rir = isNaN(rirRaw) ? 2 : rirRaw;
    // 8-я колонка: заметка (в экспорте хаба), либо 1RM/PR/фокус (в экспорте движка) — берём только текст.
    const notes = notesCol !== undefined && !/^-?\d+(\.\d+)?$/.test(notesCol) ? notesCol : '';
    if (!byDate[date]) byDate[date] = [];
    byDate[date].push({ exName: exercise || 'Упражнение', setNumber: set, weight, reps, rpe, rir, notes });
  }

  const newSessions: WorkoutSession[] = [];
  let importedSets = 0;
  Object.keys(byDate)
    .sort()
    .forEach((date) => {
      const rows = byDate[date];
      const byEx: Record<string, typeof rows> = {};
      rows.forEach((r) => {
        if (!byEx[r.exName]) byEx[r.exName] = [];
        byEx[r.exName].push(r);
      });
      const exercises: WorkoutExercise[] = Object.keys(byEx).map((exName, oi) => {
        const exRows = byEx[exName].sort((a, b) => a.setNumber - b.setNumber);
        // PR пересчитывается по росту e1RM внутри упражнения
        let maxE1RM = 0;
        const sets: WorkoutSet[] = exRows.map((r, si) => {
          const e1 = epley1RM(r.weight, r.reps);
          const isPR = e1 > maxE1RM;
          maxE1RM = Math.max(maxE1RM, e1);
          return {
            setNumber: si + 1,
            weightKg: r.weight,
            reps: r.reps,
            rpe: r.rpe,
            rir: r.rir,
            isPR,
            notes: r.notes || '',
          };
        });
        const totalVolume = sets.reduce((s, x) => s + x.weightKg * x.reps, 0);
        const best1RM = Math.max(0, ...sets.map((s) => epley1RM(s.weightKg, s.reps)));
        const rpes = sets.map((s) => s.rpe).filter((r) => r > 0);
        const avgRPE = rpes.length > 0 ? rpes.reduce((a: number, b: number) => a + b, 0) / rpes.length : 0;
        return {
          exerciseId: exName,
          exerciseName: exName,
          pattern: '',
          muscleGroup: '',
          order: oi,
          sets,
          totalVolume,
          best1RM,
          avgRPE,
        };
      });
      const totalVolume = exercises.reduce((s, e) => s + e.totalVolume, 0);
      const totalSets = exercises.reduce((s, e) => s + e.sets.length, 0);
      const totalReps = exercises.reduce((s, e) => s + e.sets.reduce((ss: number, x: WorkoutSet) => ss + x.reps, 0), 0);
      importedSets += totalSets;
      const weekNumber = getISOWeekNumber(date);
      const prCount = exercises.reduce((s, e) => s + e.sets.filter((x) => x.isPR).length, 0);
      newSessions.push({
        sessionId: 'imp_' + date + '_' + Math.random().toString(36).slice(2, 8),
        date,
        startTime: '00:00',
        endTime: '00:00',
        durationMin: 0,
        focus: 'Импорт CSV',
        exercises,
        totalVolume,
        totalSets,
        totalReps,
        avgIntensity: 0,
        prCount,
        notes: 'Импортировано из CSV',
        weekNumber,
        mesocycleWeek: weekNumber % 4 || 4,
      });
    });

  if (newSessions.length > 0) {
    const existing = loadSessions();
    // дедуп: проверяем date + exercise name + weight + reps
    const existingKeys = new Set(
      existing.flatMap((s) =>
        (s.exercises || []).flatMap((ex) =>
          (ex.sets || []).map((st) => `${s.date}|${ex.exerciseName}|${st.weightKg}|${st.reps}`),
        ),
      ),
    );
    const toAdd = newSessions.filter(
      (s) =>
        !s.exercises.some((ex) =>
          (ex.sets || []).some((st) => existingKeys.has(`${s.date}|${ex.exerciseName}|${st.weightKg}|${st.reps}`)),
        ),
    );
    saveSessions([...toAdd, ...existing]);
    return { importedSessions: toAdd.length, importedSets, errors };
  }
  return { importedSessions: 0, importedSets: 0, errors: errors.length ? errors : ['Нет валидных строк.'] };
}
export function getLastSession(): WorkoutSession | null {
  const sessions = loadSessions();
  return sessions.length > 0 ? sessions[0] : null;
}

/**
 * Сессии локальной календарной недели (Пн–Вс), в которую попадает `iso`.
 *
 * Считать «тренировок на неделе» по `weekNumber` нельзя: в журнале две шкалы —
 * номер недели ПЛАНА (его пишут плеер и виджет, 1..N) и ISO-неделя года (её пишет
 * CSV-импорт). Кольцо виджета искало ISO-номер и на плановой сессии показывало
 * «0 из 4». Неделя здесь — по дате сессии, как в `computeWeeklyBreakdown`.
 */
export function getSessionsInWeek(iso: string): WorkoutSession[] {
  const start = mondayOfIso(iso);
  if (!start) return [];
  return loadSessions().filter((s) => mondayOfIso(s.date || '') === start);
}

export interface CachedProgress {
  exerciseName: string;
  bestWeight: number;
  bestReps: number;
  bestE1RM: number;
  totalVolume: number;
  totalSets: number;
  sessions: number;
  lastDate: string;
  trend: 'up' | 'down' | 'stable';
  weightDelta: number;
  e1RMDelta: number;
  cachedAt: number;
}

interface CachedStats {
  totalSessions: number;
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  prCount: number;
  streak: number;
  cachedAt: number;
}

function readCache<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed?.cachedAt && Date.now() - parsed.cachedAt > CACHE_TTL) {
      localStorage.removeItem(key);
      return fallback;
    }
    return parsed?.data ?? fallback;
  } catch {
    return fallback;
  }
}

function writeCache<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify({ data, cachedAt: Date.now() }));
  } catch {}
}

export function cacheExerciseProgress(progress: CachedProgress[]) {
  writeCache(PROGRESS_CACHE_KEY, progress);
}

export function loadCachedExerciseProgress(): CachedProgress[] {
  return readCache<CachedProgress[]>(PROGRESS_CACHE_KEY, []);
}

export function cacheSessionStats(stats: Omit<CachedStats, 'cachedAt'>) {
  writeCache(STATS_CACHE_KEY, { ...stats, cachedAt: Date.now() });
}

export function loadCachedSessionStats(): Omit<CachedStats, 'cachedAt'> | null {
  const cached = readCache<CachedStats | undefined>(STATS_CACHE_KEY, undefined);
  if (!cached || !cached.cachedAt) return null;
  if (Date.now() - cached.cachedAt > CACHE_TTL) {
    localStorage.removeItem(STATS_CACHE_KEY);
    return null;
  }
  const { cachedAt, ...rest } = cached;
  return rest;
}

export function getCachedProgressForExercise(name: string): CachedProgress | null {
  const all = loadCachedExerciseProgress();
  const exact = all.find((p) => p.exerciseName.toLowerCase() === name.toLowerCase());
  if (exact) return exact;
  const partial = all.find(
    (p) =>
      name.toLowerCase().includes(p.exerciseName.toLowerCase()) ||
      p.exerciseName.toLowerCase().includes(name.toLowerCase()),
  );
  return partial ?? null;
}

export interface ExerciseProgress {
  exerciseName: string;
  firstDate: string;
  lastDate: string;
  sessions: number;
  totalSets: number;
  totalVolume: number;
  bestWeight: number;
  bestReps: number;
  bestE1RM: number;
  avgRPE: number;
  trend: 'up' | 'down' | 'stable';
  weightDelta: number;
  e1RMDelta: number;
}

export function getExerciseProgress(name: string, limit: number = 20): ExerciseProgress | null {
  const sessions = loadSessions().slice(0, limit);
  const sets: { weightKg: number; reps: number; rpe: number; date: string }[] = [];
  let firstDate = '';
  let lastDate = '';
  for (const sess of sessions) {
    if (!Array.isArray(sess.exercises)) continue;
    for (const ex of sess.exercises) {
      if (!ex || !ex.sets?.length) continue;
      const matches =
        ex.exerciseName.toLowerCase().includes(name.toLowerCase()) ||
        ex.exerciseId.toLowerCase().includes(name.toLowerCase());
      if (!matches) continue;
      firstDate = firstDate ? (sess.date < firstDate ? sess.date : firstDate) : sess.date;
      lastDate = lastDate ? (sess.date > lastDate ? sess.date : lastDate) : sess.date;
      for (const st of ex.sets) {
        sets.push({ weightKg: st.weightKg, reps: st.reps, rpe: st.rpe, date: sess.date });
      }
    }
  }
  if (!sets.length) return null;
  const bestWeight = Math.max(...sets.map((s) => s.weightKg));
  const bestReps = Math.max(...sets.map((s) => s.reps));
  const bestE1RM = Math.max(...sets.map((s) => epley1RM(s.weightKg, s.reps)));
  const rpeSets = sets.filter((s) => s.rpe > 0);
  const avgRPE = rpeSets.length > 0 ? rpeSets.reduce((a, s) => a + s.rpe, 0) / rpeSets.length : 0;
  const half = Math.floor(sets.length / 2);
  const firstHalf = sets.slice(0, half);
  const secondHalf = sets.slice(-half || sets.length);
  const firstAvgE1RM = firstHalf.reduce((a, s) => a + epley1RM(s.weightKg, s.reps), 0) / firstHalf.length;
  const secondAvgE1RM = secondHalf.reduce((a, s) => a + epley1RM(s.weightKg, s.reps), 0) / secondHalf.length;
  const e1RMDelta = Number((secondAvgE1RM - firstAvgE1RM).toFixed(1));
  const firstAvgWeight = firstHalf.reduce((a, s) => a + s.weightKg, 0) / firstHalf.length;
  const secondAvgWeight = secondHalf.reduce((a, s) => a + s.weightKg, 0) / secondHalf.length;
  const weightDelta = Number((secondAvgWeight - firstAvgWeight).toFixed(1));
  const trend = e1RMDelta > 1 ? 'up' : e1RMDelta < -1 ? 'down' : 'stable';
  return {
    exerciseName: name,
    firstDate,
    lastDate,
    sessions: new Set(sets.map((s) => s.date)).size,
    totalSets: sets.length,
    totalVolume: sets.reduce((a, s) => a + s.weightKg * s.reps, 0),
    bestWeight,
    bestReps,
    bestE1RM,
    avgRPE: Number(avgRPE.toFixed(1)),
    trend,
    weightDelta,
    e1RMDelta,
  };
}

export interface VolumeTrendDay {
  date: string;
  volume: number;
  sets: number;
  sessions: number;
}

export function getVolumeTrend(days: number = 14): VolumeTrendDay[] {
  // Окно по датам, а не по числу сессий: последние `days` календарных дней.
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = localIsoDate(cutoff);
  const sessions = loadSessions().filter((s) => s.date >= cutoffStr);
  const map = new Map<string, { volume: number; sets: number; sessions: number }>();
  for (const sess of sessions) {
    const cur = map.get(sess.date) || { volume: 0, sets: 0, sessions: 0 };
    map.set(sess.date, {
      volume: cur.volume + sess.totalVolume,
      sets: cur.sets + sess.totalSets,
      sessions: cur.sessions + 1,
    });
  }
  return Array.from(map.entries())
    .map(([date, data]) => ({ date, ...data }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface SessionComparison {
  older: WorkoutSession | null;
  newer: WorkoutSession | null;
  volumeDelta: number;
  setsDelta: number;
  repsDelta: number;
  intensityDelta: number;
}

export function compareWithPrevious(session: WorkoutSession): SessionComparison {
  const sessions = loadSessions();
  const idx = sessions.findIndex((s) => s.sessionId === session.sessionId);
  const newer = session;
  const older = idx >= 0 && idx + 1 < sessions.length ? sessions[idx + 1] : null;
  if (!older) {
    return { older: null, newer, volumeDelta: 0, setsDelta: 0, repsDelta: 0, intensityDelta: 0 };
  }
  return {
    older,
    newer,
    volumeDelta: Number((newer.totalVolume - older.totalVolume).toFixed(0)),
    setsDelta: newer.totalSets - older.totalSets,
    repsDelta: newer.totalReps - older.totalReps,
    intensityDelta: Number((newer.avgIntensity - older.avgIntensity).toFixed(1)),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Bodyweight Exercise Progression
// ═══════════════════════════════════════════════════════════════════════════

const BODYWEIGHT_EXERCISE_PATTERNS = [
  /подтягиван/i,
  /отжиман/i,
  /планк/i,
  /скручиван/i,
  /подъём ног/i,
  /dip/i,
  /push.?up/i,
  /pull.?up/i,
  /plank/i,
  /crunch/i,
  /leg.?raise/i,
  /брусь/i,
  /колен/i,
  /ab/i,
];

export function isBodyweightExercise(exerciseName: string): boolean {
  return BODYWEIGHT_EXERCISE_PATTERNS.some((p) => p.test(exerciseName));
}

export interface BodyweightProgress {
  exerciseName: string;
  sessions: number;
  totalReps: number;
  bestRepsPerSet: number;
  totalVolume: number;
  avgRepsPerSession: number;
  trend: 'up' | 'down' | 'stable';
  lastDate: string;
}

export function getBodyweightProgress(name: string, limit: number = 30): BodyweightProgress | null {
  const sessions = loadSessions().slice(0, limit);
  const repsData: { reps: number; date: string }[] = [];
  let lastDate = '';
  let totalReps = 0;
  let bestRepsPerSet = 0;

  for (const sess of sessions) {
    if (!Array.isArray(sess.exercises)) continue;
    for (const ex of sess.exercises) {
      if (!ex || !ex.sets?.length) continue;
      const matches =
        ex.exerciseName.toLowerCase().includes(name.toLowerCase()) ||
        ex.exerciseId.toLowerCase().includes(name.toLowerCase());
      if (!matches) continue;

      const isBW = ex.sets.some((s) => s.weightKg === 0 || isBodyweightExercise(ex.exerciseName));
      if (!isBW) continue;

      lastDate = lastDate ? (sess.date > lastDate ? sess.date : lastDate) : sess.date;
      for (const st of ex.sets) {
        totalReps += st.reps;
        bestRepsPerSet = Math.max(bestRepsPerSet, st.reps);
        repsData.push({ reps: st.reps, date: sess.date });
      }
    }
  }

  if (!repsData.length) return null;

  const sessions2 = new Set(repsData.map((d) => d.date)).size;
  const avgRepsPerSession = Math.round(totalReps / Math.max(1, sessions2));

  // Trend: compare first half vs second half avg reps
  const half = Math.floor(repsData.length / 2);
  const firstHalf = repsData.slice(0, half);
  const secondHalf = repsData.slice(-half || repsData.length);
  const firstAvg = firstHalf.reduce((a, d) => a + d.reps, 0) / firstHalf.length;
  const secondAvg = secondHalf.reduce((a, d) => a + d.reps, 0) / secondHalf.length;
  const trend = secondAvg > firstAvg * 1.05 ? 'up' : secondAvg < firstAvg * 0.95 ? 'down' : 'stable';

  return {
    exerciseName: name,
    sessions: sessions2,
    totalReps,
    bestRepsPerSet,
    totalVolume: totalReps,
    avgRepsPerSession,
    trend,
    lastDate,
  };
}

export function getRecentBodyweightPRs(limit: number = 5): { exercise: string; bestReps: number; date: string }[] {
  const sessions = loadSessions();
  const prs: { exercise: string; bestReps: number; date: string }[] = [];

  for (const sess of sessions) {
    if (!Array.isArray(sess.exercises)) continue;
    for (const ex of sess.exercises) {
      if (!ex || !Array.isArray(ex.sets)) continue;
      const isBW = ex.sets.some((s) => s.weightKg === 0 || isBodyweightExercise(ex.exerciseName));
      if (!isBW) continue;
      const bestReps = Math.max(...ex.sets.map((s) => s.reps), 0);
      if (bestReps > 0) {
        prs.push({ exercise: ex.exerciseName, bestReps, date: sess.date });
      }
    }
  }

  // Group by exercise, take best per exercise
  const byExercise = new Map<string, { bestReps: number; date: string }>();
  for (const pr of prs) {
    const existing = byExercise.get(pr.exercise);
    if (
      !existing ||
      pr.bestReps > existing.bestReps ||
      (pr.bestReps === existing.bestReps && pr.date > existing.date)
    ) {
      byExercise.set(pr.exercise, { bestReps: pr.bestReps, date: pr.date });
    }
  }

  return Array.from(byExercise.entries())
    .map(([exercise, v]) => ({ exercise, ...v }))
    .sort((a, b) => b.bestReps - a.bestReps)
    .slice(0, limit);
}
