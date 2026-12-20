/**
 * training-recap.engine.ts — месячный отчёт и «Год в цифрах» (S3).
 *
 * Чистые функции без DOM/React/localStorage:
 *  • buildMonthlyRecap(workouts, ym) — календарный месяц: тренировки, подходы,
 *    тоннаж, измеренное время (только duration > 0; иначе null), топ-упражнение,
 *    мышцы, рекорды из buildWorkoutSummary, сравнение с прошлым месяцем
 *    (дельты null без базы), серия недель;
 *  • buildYearInReview(workouts, year, todayIso) — год: честный порог eligibility
 *    (≥12 тренировок и первая запись до 1 ноября), последние 5 PR, лучший месяц,
 *    прошлый год и дельты, среднее тренировок в неделю, серия недель;
 *  • buildRecapSlides(data, mode, units?) — слайды для оверлея/PNG-карточки
 *    (units по умолчанию 'metric'; числа в данных всегда канонические кг).
 *  • архив месячных снимков в localStorage (`he_training_recap_archive_v1`,
 *    версия 1, до 24 записей, newest ym first; битый JSON → пусто, quota → ok:false).
 *
 * Все даты — локальный календарь (`core/local-date.ts`) и канонические
 * диапазоны `monthRange` / `filterWorkoutsByRange`. Нет базы — null/«нет базы»,
 * нет длительности — null, пустой период — hasData:false, без выдуманных нулей.
 */
import type { WorkoutLog } from '../core/types';
import { isIsoDate, localIsoDate, mondayOfIso, parseLocalIsoDate } from '../core/local-date';
import { formatSetReps, formatTonnage, formatWeight, type ProfileUnits } from '../core/profile-units';
import { streakWeeks } from './body-map.engine';
import {
  buildWorkoutSummary,
  filterWorkoutsByRange,
  monthRange,
  type MuscleKey,
  type WorkoutSummary,
} from './workout-summary.engine';
import { RU_SETS, RU_TRAININGS, RU_WEEKS, ruCount, type RuPluralForms } from './ru-plural';

const RU_RECORDS: RuPluralForms = ['рекорд', 'рекорда', 'рекордов'];

export interface RecapPr {
  exercise: string;
  weight: number;
  reps: number;
  e1rm: number;
  date: string;
}

export interface RecapTopExercise {
  name: string;
  sets: number;
  tonnageKg: number;
  bestE1RM: number;
}

export interface RecapMuscle {
  muscle: MuscleKey;
  label: string;
  sets: number;
}

export interface MonthlyRecap {
  ym: string;
  /** «Декабрь 2026». */
  label: string;
  from: string;
  to: string;
  workouts: number;
  sets: number;
  tonnageKg: number;
  /** Сумма только измеренных duration > 0, мин; null — длительностей нет. */
  durationMin: number | null;
  topExercise: RecapTopExercise | null;
  /** Топ-4 мышцы по числу подходов. */
  topMuscles: RecapMuscle[];
  /** Последние PR периода (движок сводки отдаёт до 20 свежих). */
  prs: RecapPr[];
  /** Всего PR за период (`summary.totals.prs`) — счётчик не режется лимитом списка. */
  prTotal: number;
  prev: { ym: string; label: string; workouts: number; tonnageKg: number; sets: number } | null;
  deltas: { workoutsPct: number | null; tonnagePct: number | null; setsPct: number | null };
  streakWeeks: number;
  hasData: boolean;
}

export interface YearInReview {
  year: number;
  eligible: boolean;
  reason: string | null;
  workouts: number;
  sets: number;
  tonnageKg: number;
  durationMin: number | null;
  /** Часы только из измеренной длительности; null — время не записано. */
  hours: number | null;
  topExercise: RecapTopExercise | null;
  topMuscles: RecapMuscle[];
  /** Последние 5 рекордов из summary.prs (свежие сверху). */
  topPrs: RecapPr[];
  /** Всего PR за год (`summary.totals.prs`). */
  prTotal: number;
  activeMonths: number;
  bestMonth: { ym: string; label: string; workouts: number; tonnageKg: number } | null;
  prevYear: { year: number; workouts: number; tonnageKg: number } | null;
  deltas: { workoutsPct: number | null; tonnagePct: number | null };
  /** Среднее тренировок в неделю от первой тренировки года до конца периода. */
  weeklyAverage: number | null;
  streakWeeks: number;
  firstWorkoutDate: string | null;
  hasData: boolean;
}

export interface RecapRow {
  label: string;
  value: string;
}

export interface RecapSlide {
  id: string;
  kicker: string;
  title: string;
  value?: string;
  sub?: string;
  rows?: RecapRow[];
  /** Выделить значение акцентом (обзорный слайд). */
  accent?: boolean;
}

// ───────────────────────────────────────────────────────────────────────────
// Архив месячных снимков (localStorage, S3)
// ───────────────────────────────────────────────────────────────────────────

export const RECAP_ARCHIVE_KEY = 'he_training_recap_archive_v1';
export const RECAP_ARCHIVE_VERSION = 1 as const;
export const RECAP_ARCHIVE_LIMIT = 24;

export interface RecapArchiveEntry {
  version: 1;
  /** Момент сохранения, ISO (событие во времени — UTC допустим). */
  savedAt: string;
  ym: string;
  label: string;
  /** Канонические данные месяца (кг, без пересчёта в единицы профиля). */
  data: MonthlyRecap;
}

export interface RecapArchiveSaveResult {
  ok: boolean;
  saved: boolean;
  updated: boolean;
  archive: RecapArchiveEntry[];
  error?: string;
}

export interface RecapArchiveDeleteResult {
  ok: boolean;
  archive: RecapArchiveEntry[];
  error?: string;
}

function isValidYm(ym: unknown): ym is string {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym ?? '').trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return y >= 1970 && y <= 3000 && mo >= 1 && mo <= 12;
}

function safeArchiveStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function normalizeArchiveEntry(raw: unknown): RecapArchiveEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (Number(r.version) !== RECAP_ARCHIVE_VERSION) return null;
  const ym = typeof r.ym === 'string' ? r.ym.trim() : '';
  if (!isValidYm(ym)) return null;
  const savedAt = typeof r.savedAt === 'string' ? r.savedAt.trim() : '';
  if (!savedAt) return null;
  const rawData = r.data;
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) return null;
  const data = rawData as MonthlyRecap;
  if (data.ym !== undefined && data.ym !== ym) return null;
  const label =
    typeof r.label === 'string' && r.label.trim()
      ? r.label
      : typeof data.label === 'string' && data.label.trim()
        ? data.label
        : formatMonthLabel(ym);
  return {
    version: RECAP_ARCHIVE_VERSION,
    savedAt,
    ym,
    label,
    data: {
      ...data,
      ym,
      label: typeof data.label === 'string' && data.label.trim() ? data.label : label,
    },
  };
}

/** Новые ym первыми; дубли по ym схлопываются (свежий savedAt), хвост режется до лимита. */
function normalizeArchiveList(list: unknown): RecapArchiveEntry[] {
  if (!Array.isArray(list)) return [];
  const byYm = new Map<string, RecapArchiveEntry>();
  for (const raw of list) {
    const entry = normalizeArchiveEntry(raw);
    if (!entry) continue;
    const prev = byYm.get(entry.ym);
    if (!prev || String(entry.savedAt) >= String(prev.savedAt)) byYm.set(entry.ym, entry);
  }
  return Array.from(byYm.values())
    .sort((a, b) => (a.ym < b.ym ? 1 : a.ym > b.ym ? -1 : 0))
    .slice(0, RECAP_ARCHIVE_LIMIT);
}

/** Снимки месяцев из localStorage (новые ym первыми); битый JSON/SSR → []. */
export function loadRecapArchive(): RecapArchiveEntry[] {
  const storage = safeArchiveStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECAP_ARCHIVE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : [];
    return normalizeArchiveList(list);
  } catch {
    return [];
  }
}

/**
 * Сохранить/обновить снимок месяца по ym (без дублей), newest 24 по ym.
 * Ошибка квоты/недоступное хранилище → ok:false + error, не бросает.
 */
export function saveMonthlyRecapSnapshot(recap: MonthlyRecap, opts?: { savedAt?: string }): RecapArchiveSaveResult {
  const existing = loadRecapArchive();
  try {
    const ymRaw = recap && typeof recap === 'object' ? String((recap as { ym?: unknown }).ym ?? '').trim() : '';
    if (!isValidYm(ymRaw)) {
      return {
        ok: false,
        saved: false,
        updated: false,
        archive: existing,
        error: 'Некорректный снимок месяца — сохранять нечего',
      };
    }
    const ym = ymRaw;
    const label = typeof recap.label === 'string' && recap.label.trim() ? recap.label : formatMonthLabel(ym);
    const savedAt =
      typeof opts?.savedAt === 'string' && opts.savedAt.trim() ? opts.savedAt.trim() : new Date().toISOString();
    const updated = existing.some((e) => e.ym === ym);
    const entry: RecapArchiveEntry = {
      version: RECAP_ARCHIVE_VERSION,
      savedAt,
      ym,
      label,
      data: { ...recap, ym, label },
    };
    const archive = normalizeArchiveList([entry, ...existing.filter((e) => e.ym !== ym)]);
    const storage = safeArchiveStorage();
    if (!storage) {
      return {
        ok: false,
        saved: false,
        updated: false,
        archive: existing,
        error: 'Хранилище недоступно — снимок не сохранён',
      };
    }
    storage.setItem(RECAP_ARCHIVE_KEY, JSON.stringify(archive));
    return { ok: true, saved: true, updated, archive };
  } catch {
    return {
      ok: false,
      saved: false,
      updated: false,
      archive: existing,
      error: 'Не удалось сохранить снимок: хранилище переполнено или недоступно',
    };
  }
}

/** Удалить снимок месяца из архива (если есть). */
export function deleteRecapSnapshot(ym: string): RecapArchiveDeleteResult {
  const existing = loadRecapArchive();
  const safeYm = String(ym ?? '').trim();
  if (!isValidYm(safeYm)) {
    return { ok: false, archive: existing, error: 'Некорректный месяц снимка' };
  }
  const archive = existing.filter((e) => e.ym !== safeYm);
  const storage = safeArchiveStorage();
  if (!storage) {
    return { ok: false, archive: existing, error: 'Хранилище недоступно — снимок не удалён' };
  }
  try {
    storage.setItem(RECAP_ARCHIVE_KEY, JSON.stringify(archive));
    return { ok: true, archive };
  } catch {
    return {
      ok: false,
      archive: existing,
      error: 'Не удалось удалить снимок: хранилище недоступно',
    };
  }
}

// ───────────────────────────────────────────────────────────────────────────
// Утилиты дат/чисел
// ───────────────────────────────────────────────────────────────────────────

const pad2 = (n: number): string => String(n).padStart(2, '0');

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const fmtInt = (n: unknown): string => Math.round(num(n)).toLocaleString('ru-RU');

const fmtDecimal = (n: unknown): string => {
  const v = Math.round(num(n) * 10) / 10;
  return v.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
};

function formatMonthLabel(ym: string): string {
  const range = monthRange(ym);
  if (!range.label) return ym;
  const clean = range.label.replace(/\s*г\.\s*$/i, '').trim();
  if (!clean) return ym;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function formatDateRu(iso: string): string {
  const d = parseLocalIsoDate(String(iso || '').slice(0, 10));
  if (!d) return String(iso || '—');
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function formatDateShort(iso: string): string {
  const d = parseLocalIsoDate(String(iso || '').slice(0, 10));
  if (!d) return '';
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`;
}

function normalizeYm(ym: string, fallbackIso: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym ?? '').trim());
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (y >= 1970 && y <= 3000 && mo >= 1 && mo <= 12) return `${m[1]}-${m[2]}`;
  }
  const fb = /^(\d{4})-(\d{2})/.exec(String(fallbackIso ?? ''));
  return fb ? `${fb[1]}-${fb[2]}` : localIsoDate().slice(0, 7);
}

function shiftYm(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split('-').map(Number);
  const total = (Number.isFinite(y) ? y : 1970) * 12 + ((Number.isFinite(m) ? m : 1) - 1) + Math.trunc(deltaMonths);
  const ny = Math.floor(total / 12);
  const nm = (((total % 12) + 12) % 12) + 1;
  return `${String(ny).padStart(4, '0')}-${pad2(nm)}`;
}

function safeToday(todayIso?: string): string {
  const iso = String(todayIso ?? '').slice(0, 10);
  return isIsoDate(iso) ? iso : localIsoDate();
}

/** Валидные записи с настоящей календарной датой (битые/пустые пропускаются). */
function validWorkouts(workouts: WorkoutLog[]): WorkoutLog[] {
  if (!Array.isArray(workouts)) return [];
  return workouts.filter((w): w is WorkoutLog => {
    if (!w || typeof w !== 'object') return false;
    const d = String((w as { date?: unknown }).date ?? '').slice(0, 10);
    return isIsoDate(d);
  });
}

function dateOf(w: WorkoutLog): string {
  return String(w?.date ?? '').slice(0, 10);
}

function inRange(list: WorkoutLog[], from: string, to: string): WorkoutLog[] {
  if (!from || !to) return [];
  return filterWorkoutsByRange(list, from, to);
}

/** Сумма только реально записанных длительностей > 0; null — если их нет вовсе. */
function measuredDurationMin(list: WorkoutLog[]): number | null {
  let sum = 0;
  let count = 0;
  for (const w of list) {
    const d = Number((w as { duration?: unknown })?.duration);
    if (Number.isFinite(d) && d > 0) {
      sum += d;
      count += 1;
    }
  }
  if (count === 0) return null;
  return Math.round(sum);
}

/** Цель недели для серии: только явное число 1..7; пусто/0/мусор → null (серия фактом). */
function normalizeGoalWeeks(goalWeeks: number | null | undefined): number | null {
  const g = Math.round(Number(goalWeeks));
  return Number.isFinite(g) && g > 0 ? Math.min(7, g) : null;
}

function pctDelta(cur: number, prev: number): number | null {
  const c = num(cur);
  const p = num(prev);
  if (!(p > 0)) return null;
  const v = Math.round(((c - p) / p) * 1000) / 10;
  return Number.isFinite(v) ? v : null;
}

function pickTopExercise(summary: WorkoutSummary): RecapTopExercise | null {
  const list = (Array.isArray(summary.exercises) ? summary.exercises : []).filter((e) => e && e.sets > 0);
  if (list.length === 0) return null;
  const top = list
    .slice()
    .sort(
      (a, b) =>
        b.sets - a.sets ||
        b.tonnageKg - a.tonnageKg ||
        b.bestE1RM - a.bestE1RM ||
        String(a.name).localeCompare(String(b.name), 'ru'),
    )[0];
  return {
    name: String(top.name || 'Упражнение'),
    sets: Math.max(0, Math.round(num(top.sets))),
    tonnageKg: Math.max(0, Math.round(num(top.tonnageKg))),
    bestE1RM: Math.max(0, Math.round(num(top.bestE1RM))),
  };
}

function pickTopMuscles(summary: WorkoutSummary, limit = 4): RecapMuscle[] {
  const list = (Array.isArray(summary.muscles) ? summary.muscles : []).filter((m) => m && m.sets > 0);
  return list
    .slice()
    .sort((a, b) => b.sets - a.sets || b.tonnageKg - a.tonnageKg || String(a.muscle).localeCompare(String(b.muscle)))
    .slice(0, limit)
    .map((m) => ({
      muscle: m.muscle,
      label: String(m.label || m.muscle),
      sets: Math.max(0, Math.round(num(m.sets))),
    }));
}

function mapPrs(summary: WorkoutSummary, limit?: number): RecapPr[] {
  const list = (Array.isArray(summary.prs) ? summary.prs : []).filter((p) => p && p.exercise);
  const chosen = limit != null ? list.slice(0, Math.max(0, limit)) : list;
  return chosen.map((p) => ({
    exercise: String(p.exercise).trim() || 'Упражнение',
    weight: Math.max(0, Math.round(num(p.weight) * 10) / 10),
    reps: Math.max(0, Math.round(num(p.reps))),
    e1rm: Math.max(0, Math.round(num(p.e1rm))),
    date: String(p.date || '').slice(0, 10),
  }));
}

/** Тоннаж одной записи по тем же правилам, что buildWorkoutSummary (для лучшего месяца). */
function rawWorkoutTonnage(w: WorkoutLog): number {
  let total = 0;
  const exercises = Array.isArray((w as { exercises?: unknown })?.exercises)
    ? (w as { exercises: unknown[] }).exercises
    : [];
  for (const ex of exercises) {
    if (!ex || typeof ex !== 'object') continue;
    const sets = Array.isArray((ex as { sets?: unknown }).sets) ? (ex as { sets: unknown[] }).sets : [];
    for (const st of sets) {
      if (!st || typeof st !== 'object') continue;
      const s = st as { weight?: unknown; weightKg?: unknown; reps?: unknown };
      const weight = num(s.weight ?? s.weightKg);
      const reps = num(s.reps);
      if (weight <= 0 && reps <= 0) continue;
      total += weight * reps;
    }
  }
  return total;
}

function calendarDaysBetween(fromIso: string, toIso: string): number {
  const a = parseLocalIsoDate(fromIso);
  const b = parseLocalIsoDate(toIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/** Эффективный конец периода: не позже сегодняшнего дня, если период уже идёт/прошёл. */
function effectiveEnd(from: string, to: string, today: string): string {
  if (to && to < today) return to;
  if (from && today < from) return to;
  return today;
}

function limitedToEnd(list: WorkoutLog[], endIso: string): WorkoutLog[] {
  return list.filter((w) => dateOf(w) <= endIso);
}

// ───────────────────────────────────────────────────────────────────────────
// Месячный отчёт
// ───────────────────────────────────────────────────────────────────────────

/** Месячный отчёт по календарному месяцу `ym` (YYYY-MM). */
export function buildMonthlyRecap(
  workouts: WorkoutLog[],
  ym: string,
  todayIso?: string,
  /** Цель тренировок в неделю (как в «Итогах»/виджете «Серия»); не задана/0 → серия фактом. */
  goalWeeks?: number | null,
): MonthlyRecap {
  const today = safeToday(todayIso);
  const safeYm = normalizeYm(ym, today);
  const range = monthRange(safeYm);
  const from = range.from;
  const to = range.to;
  const label = formatMonthLabel(safeYm);

  const all = validWorkouts(workouts);
  const monthWorkouts = inRange(all, from, to);
  const baseline = from ? all.filter((w) => dateOf(w) < from) : [];
  const summary = buildWorkoutSummary(monthWorkouts, baseline);

  const sessions = Math.max(0, Math.round(num(summary.totals.sessions)));
  const sets = Math.max(0, Math.round(num(summary.totals.sets)));
  const tonnageKg = Math.max(0, Math.round(num(summary.totals.tonnageKg)));
  const durationMin = measuredDurationMin(monthWorkouts);

  const prevYm = shiftYm(safeYm, -1);
  const prevRange = monthRange(prevYm);
  const prevWorkouts = inRange(all, prevRange.from, prevRange.to);
  const hasPrev = prevWorkouts.length > 0;
  const prevSummary = hasPrev ? buildWorkoutSummary(prevWorkouts) : null;
  const prev =
    hasPrev && prevSummary
      ? {
          ym: prevYm,
          label: formatMonthLabel(prevYm),
          workouts: Math.max(0, Math.round(num(prevSummary.totals.sessions))),
          tonnageKg: Math.max(0, Math.round(num(prevSummary.totals.tonnageKg))),
          sets: Math.max(0, Math.round(num(prevSummary.totals.sets))),
        }
      : null;

  const deltas = prev
    ? {
        workoutsPct: pctDelta(sessions, prev.workouts),
        tonnagePct: pctDelta(tonnageKg, prev.tonnageKg),
        setsPct: pctDelta(sets, prev.sets),
      }
    : { workoutsPct: null, tonnagePct: null, setsPct: null };

  const end = effectiveEnd(from, to, today);
  const weekStreak = mondayOfIso(end) ? streakWeeks(limitedToEnd(all, end), normalizeGoalWeeks(goalWeeks), end) : 0;

  return {
    ym: safeYm,
    label,
    from,
    to,
    workouts: sessions,
    sets,
    tonnageKg,
    durationMin,
    topExercise: pickTopExercise(summary),
    topMuscles: pickTopMuscles(summary, 4),
    prs: mapPrs(summary),
    prTotal: Math.max(0, Math.round(num(summary.totals?.prs))),
    prev,
    deltas,
    streakWeeks: weekStreak,
    hasData: monthWorkouts.length > 0,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// «Год в цифрах»
// ───────────────────────────────────────────────────────────────────────────

/** Год в цифрах по календарному году; todayIso — для серии и среднего в неделю. */
export function buildYearInReview(
  workouts: WorkoutLog[],
  year: number,
  todayIso?: string,
  /** Цель тренировок в неделю (как в «Итогах»/виджете «Серия»); не задана/0 → серия фактом. */
  goalWeeks?: number | null,
): YearInReview {
  const today = safeToday(todayIso);
  const rawYear = Math.trunc(Number(year));
  const safeYear = Number.isFinite(rawYear) && rawYear >= 1970 && rawYear <= 3000 ? rawYear : Number(today.slice(0, 4));
  const from = `${safeYear}-01-01`;
  const to = `${safeYear}-12-31`;
  const prevFrom = `${safeYear - 1}-01-01`;
  const prevTo = `${safeYear - 1}-12-31`;

  const all = validWorkouts(workouts);
  const yearWorkouts = inRange(all, from, to);
  const baseline = all.filter((w) => dateOf(w) < from);
  const summary = buildWorkoutSummary(yearWorkouts, baseline);
  const prevYearWorkouts = inRange(all, prevFrom, prevTo);
  const prevSummary = prevYearWorkouts.length > 0 ? buildWorkoutSummary(prevYearWorkouts) : null;

  const sessions = Math.max(0, Math.round(num(summary.totals.sessions)));
  const sets = Math.max(0, Math.round(num(summary.totals.sets)));
  const tonnageKg = Math.max(0, Math.round(num(summary.totals.tonnageKg)));
  const durationMin = measuredDurationMin(yearWorkouts);
  const hours = durationMin != null && durationMin > 0 ? Math.round((durationMin / 60) * 10) / 10 : null;

  const dates = yearWorkouts.map(dateOf).filter(Boolean).sort();
  const firstWorkoutDate = dates.length > 0 ? dates[0] : null;

  const monthAgg = new Map<string, { ym: string; workouts: number; tonnageKg: number }>();
  for (const w of yearWorkouts) {
    const wYm = dateOf(w).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(wYm)) continue;
    const acc = monthAgg.get(wYm) || { ym: wYm, workouts: 0, tonnageKg: 0 };
    acc.workouts += 1;
    acc.tonnageKg += rawWorkoutTonnage(w);
    monthAgg.set(wYm, acc);
  }
  const monthRows = Array.from(monthAgg.values())
    .map((m) => ({ ym: m.ym, workouts: m.workouts, tonnageKg: Math.max(0, Math.round(m.tonnageKg)) }))
    .sort((a, b) => b.tonnageKg - a.tonnageKg || b.workouts - a.workouts || a.ym.localeCompare(b.ym));
  const bestMonth = monthRows.length > 0 ? { ...monthRows[0], label: formatMonthLabel(monthRows[0].ym) } : null;

  const prevYear = prevSummary
    ? {
        year: safeYear - 1,
        workouts: Math.max(0, Math.round(num(prevSummary.totals.sessions))),
        tonnageKg: Math.max(0, Math.round(num(prevSummary.totals.tonnageKg))),
      }
    : null;

  const deltas = prevYear
    ? {
        workoutsPct: pctDelta(sessions, prevYear.workouts),
        tonnagePct: pctDelta(tonnageKg, prevYear.tonnageKg),
      }
    : { workoutsPct: null, tonnagePct: null };

  // Честный порог: год считается показательным, только если есть ≥12 тренировок
  // и первая запись года — до 1 ноября (иначе «итоги» года вводят в заблуждение).
  let eligible = true;
  let reason: string | null = null;
  if (sessions < 12) {
    eligible = false;
    reason = `Пока мало данных для года: нужно ≥12 тренировок до ноября (сейчас ${sessions})`;
  } else if (!firstWorkoutDate || firstWorkoutDate > `${safeYear}-10-31`) {
    eligible = false;
    reason = `Пока мало данных для года: первая тренировка года — ${
      firstWorkoutDate ? formatDateRu(firstWorkoutDate) : 'нет данных'
    }, нужно начать до 1 ноября`;
  }

  const end = effectiveEnd(from, to, today);
  const weekStreak = mondayOfIso(end) ? streakWeeks(limitedToEnd(all, end), normalizeGoalWeeks(goalWeeks), end) : 0;

  let weeklyAverage: number | null = null;
  if (sessions > 0 && firstWorkoutDate) {
    const spanDays = calendarDaysBetween(firstWorkoutDate, end) + 1;
    const weeks = Math.max(1, spanDays / 7);
    const avg = Math.round((sessions / weeks) * 10) / 10;
    weeklyAverage = Number.isFinite(avg) ? avg : null;
  }

  return {
    year: safeYear,
    eligible,
    reason,
    workouts: sessions,
    sets,
    tonnageKg,
    durationMin,
    hours,
    topExercise: pickTopExercise(summary),
    topMuscles: pickTopMuscles(summary, 4),
    topPrs: mapPrs(summary, 5),
    prTotal: Math.max(0, Math.round(num(summary.totals?.prs))),
    activeMonths: monthAgg.size,
    bestMonth,
    prevYear,
    deltas,
    weeklyAverage,
    streakWeeks: weekStreak,
    firstWorkoutDate,
    hasData: yearWorkouts.length > 0,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Слайды для оверлея и PNG-карточки
// ───────────────────────────────────────────────────────────────────────────

function durationText(minutes: number | null): string {
  if (minutes == null || !Number.isFinite(minutes)) return 'нет данных';
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${fmtInt(m)} мин`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${fmtInt(h)} ч` : `${fmtInt(h)} ч ${fmtInt(rem)} мин`;
}

function hoursText(hours: number | null): string {
  if (hours == null || !Number.isFinite(hours)) return 'нет данных';
  return `${fmtDecimal(hours)} ч`;
}

/** Тоннаж в единицах профиля; в метрике сохраняем привычную запятую «1,8 т». */
function tonnageValue(kg: number, units: ProfileUnits): string {
  const text = formatTonnage(kg, units);
  return units === 'metric' ? text.replace('.', ',') : text;
}

function tonnageText(kg: number, units: ProfileUnits): string {
  return kg > 0 ? tonnageValue(kg, units) : 'без внешнего веса';
}

function pctText(pct: number | null): string {
  if (pct == null || !Number.isFinite(pct)) return 'нет базы для сравнения';
  if (pct === 0) return '= без изменений';
  const abs = fmtDecimal(Math.abs(pct));
  return pct > 0 ? `+${abs}%` : `−${abs}%`;
}

function prRow(p: RecapPr, units: ProfileUnits): RecapRow {
  const parts: string[] = [];
  if (p.weight > 0 && p.reps > 0) parts.push(formatSetReps(p.weight, p.reps, units));
  else if (p.reps > 0) parts.push(`×${p.reps}`);
  if (p.e1rm > 0) parts.push(`e1RM ${formatWeight(p.e1rm, units)}`);
  if (p.date) {
    const d = formatDateShort(p.date);
    if (d) parts.push(d);
  }
  return {
    label: p.exercise || 'Упражнение',
    value: parts.length > 0 ? parts.join(' · ') : '—',
  };
}

function topExerciseSlide(top: RecapTopExercise | null, units: ProfileUnits): RecapSlide | null {
  if (!top) return null;
  const subParts: string[] = [];
  if (top.tonnageKg > 0) subParts.push(`Тоннаж ${tonnageValue(top.tonnageKg, units)}`);
  subParts.push(ruCount(top.sets, RU_SETS));
  return {
    id: 'top-exercise',
    kicker: 'ТОП-УПРАЖНЕНИЕ',
    title: top.name,
    value: top.bestE1RM > 0 ? `e1RM ${formatWeight(top.bestE1RM, units)}` : ruCount(top.sets, RU_SETS),
    sub: subParts.join(' · '),
    rows: [
      { label: 'Подходы', value: fmtInt(top.sets) },
      { label: 'Тоннаж', value: tonnageText(top.tonnageKg, units) },
      { label: 'Лучший e1RM', value: top.bestE1RM > 0 ? formatWeight(top.bestE1RM, units) : 'нет данных' },
    ],
  };
}

function musclesSlide(muscles: RecapMuscle[], kicker: string, title: string): RecapSlide {
  if (muscles.length === 0) {
    return {
      id: 'muscles',
      kicker,
      title,
      sub: 'Нет записанных подходов — распределение по мышцам не построить',
    };
  }
  return {
    id: 'muscles',
    kicker,
    title,
    sub: `Больше всего подходов: ${muscles[0].label}`,
    rows: muscles.map((m) => ({ label: m.label, value: ruCount(m.sets, RU_SETS) })),
  };
}

function emptySlide(mode: 'month' | 'year', title: string): RecapSlide {
  return {
    id: 'empty',
    kicker: mode === 'year' ? 'ГОД В ЦИФРАХ' : 'ИТОГИ МЕСЯЦА',
    title: title || (mode === 'year' ? 'Год' : 'Месяц'),
    sub: 'Пока нет тренировок за период — запишите первую',
  };
}

function buildMonthSlides(d: MonthlyRecap, units: ProfileUnits): RecapSlide[] {
  if (!d.hasData) return [emptySlide('month', d.label)];
  const slides: RecapSlide[] = [];

  const subParts: string[] = [d.sets > 0 ? ruCount(d.sets, RU_SETS) : 'подходы не записаны'];
  if (d.tonnageKg > 0) subParts.push(tonnageValue(d.tonnageKg, units));
  slides.push({
    id: 'overview',
    kicker: 'МЕСЯЦ В ЦИФРАХ',
    title: d.label,
    value: ruCount(d.workouts, RU_TRAININGS),
    sub: subParts.join(' · '),
    rows: [
      { label: 'Время', value: durationText(d.durationMin) },
      { label: 'Подходы', value: d.sets > 0 ? fmtInt(d.sets) : 'не записаны' },
      { label: 'Рекорды', value: d.prTotal > 0 ? fmtInt(d.prTotal) : 'нет новых' },
      { label: 'Серия недель', value: d.streakWeeks > 0 ? ruCount(d.streakWeeks, RU_WEEKS) : 'нет серии' },
    ],
    accent: true,
  });

  const topEx = topExerciseSlide(d.topExercise, units);
  if (topEx) slides.push(topEx);

  if (d.prs.length > 0 || d.prTotal > 0) {
    const shown = d.prs.slice(0, 6);
    const rows = shown.map((p) => prRow(p, units));
    const rest = Math.max(0, d.prTotal - shown.length);
    if (rest > 0) {
      rows.push({ label: 'И ещё', value: ruCount(rest, RU_RECORDS) });
    }
    slides.push({
      id: 'prs',
      kicker: 'РЕКОРДЫ',
      title: 'Рекорды месяца',
      value: fmtInt(d.prTotal),
      sub: 'новые рекорды e1RM за месяц',
      rows,
    });
  } else {
    slides.push({
      id: 'prs',
      kicker: 'РЕКОРДЫ',
      title: 'Рекорды месяца',
      sub: 'Новых рекордов в этом месяце нет',
    });
  }

  slides.push(musclesSlide(d.topMuscles, 'МЫШЦЫ', 'Мышцы месяца'));

  slides.push({
    id: 'regularity',
    kicker: 'РЕГУЛЯРНОСТЬ',
    title: 'Серия и сравнение',
    value: d.streakWeeks > 0 ? ruCount(d.streakWeeks, RU_WEEKS) : 'Пока без серии',
    sub: d.prev
      ? `Прошлый месяц (${d.prev.label}): ${ruCount(d.prev.workouts, RU_TRAININGS)} · ${tonnageText(d.prev.tonnageKg, units)}`
      : 'В прошлом месяце тренировок не было — сравнивать не с чем',
    rows: [
      { label: 'Тренировки', value: pctText(d.deltas.workoutsPct) },
      { label: 'Тоннаж', value: pctText(d.deltas.tonnagePct) },
      { label: 'Подходы', value: pctText(d.deltas.setsPct) },
    ],
  });

  return slides;
}

function buildYearSlides(d: YearInReview, units: ProfileUnits): RecapSlide[] {
  if (!d.hasData) return [emptySlide('year', String(d.year))];
  const slides: RecapSlide[] = [];

  const subParts: string[] = [d.sets > 0 ? ruCount(d.sets, RU_SETS) : 'подходы не записаны'];
  if (d.tonnageKg > 0) subParts.push(tonnageValue(d.tonnageKg, units));
  const timeValue =
    d.durationMin == null
      ? 'нет данных'
      : d.hours != null
        ? `${hoursText(d.hours)} (${fmtInt(d.durationMin)} мин)`
        : durationText(d.durationMin);
  slides.push({
    id: 'overview',
    kicker: 'ГОД В ЦИФРАХ',
    title: String(d.year),
    value: ruCount(d.workouts, RU_TRAININGS),
    sub: subParts.join(' · '),
    rows: [
      { label: 'Время', value: timeValue },
      { label: 'Активных месяцев', value: `${fmtInt(d.activeMonths)} из 12` },
      {
        label: 'В среднем в неделю',
        value: d.weeklyAverage != null ? `${fmtDecimal(d.weeklyAverage)} трен./нед` : 'нет данных',
      },
      { label: 'Серия недель', value: d.streakWeeks > 0 ? ruCount(d.streakWeeks, RU_WEEKS) : 'нет серии' },
    ],
    accent: true,
  });

  const topEx = topExerciseSlide(d.topExercise, units);
  if (topEx) slides.push(topEx);

  if (d.topPrs.length > 0 || d.prTotal > 0) {
    slides.push({
      id: 'prs',
      kicker: 'РЕКОРДЫ ГОДА',
      title: 'Рекорды года',
      value: fmtInt(d.prTotal),
      sub: 'самые свежие рекорды e1RM за год',
      rows: d.topPrs.map((p) => prRow(p, units)),
    });
  } else {
    slides.push({
      id: 'prs',
      kicker: 'РЕКОРДЫ ГОДА',
      title: 'Рекорды года',
      sub: 'Новых рекордов за год нет',
    });
  }

  slides.push(musclesSlide(d.topMuscles, 'МЫШЦЫ ГОДА', 'Мышцы года'));

  slides.push({
    id: 'regularity',
    kicker: 'РЕГУЛЯРНОСТЬ',
    title: 'Серия и сравнение',
    value: d.streakWeeks > 0 ? ruCount(d.streakWeeks, RU_WEEKS) : 'Пока без серии',
    sub: d.bestMonth
      ? `Лучший месяц: ${d.bestMonth.label} — ${tonnageText(d.bestMonth.tonnageKg, units)}`
      : 'Лучший месяц не определить',
    rows: [
      {
        label: 'Лучший месяц',
        value: d.bestMonth
          ? `${ruCount(d.bestMonth.workouts, RU_TRAININGS)} · ${tonnageText(d.bestMonth.tonnageKg, units)}`
          : 'нет данных',
      },
      {
        label: 'Прошлый год',
        value: d.prevYear
          ? `${d.prevYear.year}: ${ruCount(d.prevYear.workouts, RU_TRAININGS)}${
              d.prevYear.tonnageKg > 0 ? ` · ${tonnageValue(d.prevYear.tonnageKg, units)}` : ''
            }`
          : 'в прошлом году тренировок не было',
      },
      { label: 'Тренировки к прошлому году', value: pctText(d.deltas.workoutsPct) },
      { label: 'Тоннаж к прошлому году', value: pctText(d.deltas.tonnagePct) },
      {
        label: 'Первая тренировка года',
        value: d.firstWorkoutDate ? formatDateRu(d.firstWorkoutDate) : 'нет данных',
      },
    ],
  });

  return slides;
}

/**
 * Слайды месячного отчёта / «Года в цифрах»: без NaN/undefined и пустых значений.
 * Числа в data — канонические кг; units влияет только на отображаемые строки слайдов.
 */
export function buildRecapSlides(
  data: MonthlyRecap | YearInReview,
  mode: 'month' | 'year',
  units: ProfileUnits = 'metric',
): RecapSlide[] {
  const safeUnits: ProfileUnits = units === 'imperial' ? 'imperial' : 'metric';
  try {
    if (mode === 'year') return buildYearSlides(data as YearInReview, safeUnits);
    return buildMonthSlides(data as MonthlyRecap, safeUnits);
  } catch {
    return [emptySlide(mode, mode === 'year' ? '' : 'Месяц')];
  }
}
