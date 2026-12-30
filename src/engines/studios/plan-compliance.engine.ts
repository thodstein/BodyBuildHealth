/**
 * plan-compliance.engine.ts — L-Pd4: «план против факта» по неделям для ComplianceCard.
 *
 * ЧИСТЫЙ расчёт: `buildPlanCompliance` принимает сырые строки/данные и ничего не читает
 * из localStorage/DOM (тестируется фикстурами, детерминирован по `today`). Чтение
 * хранилища вынесено в `readPlanComplianceInputs()` (guard'ы на SSR/тесты).
 *
 * ИСТОЧНИК ПЛАНА (по приоритету):
 *  1) программа из `he_pl_runtime_src.programId` → `he_user_programs` (или единственная
 *     переданная программа без sidecar): план по неделям = число сессий/дней с
 *     упражнениями в каждой неделе программы (ББ/hybrid/arm/combat —
 *     `weeks[].sessions[].blocks`, ПЛ — `pl.customWeeks[].days[].exercises`);
 *  2) `he_pl_runtime` (то, что реально опубликовано в выполнение) — одна текущая
 *     неделя: дни с упражнениями (семантика `readAdherencePlan`);
 *  3) плана нет — `[]` (честное «нет данных», а не 0%).
 *
 * ОКНА НЕДЕЛЬ:
 *  - Якорь — `startDate` из `he_pl_runtime_src`/`he_pl_runtime`. Sidecar/runtime помнят
 *    ОПУБЛИКОВАННУЮ неделю `week`, поэтому старт недели 1 = startDate − 7·(week−1);
 *    окно недели w = [anchor + 7·(w−1), anchor + 7·w − 1].
 *  - Без якоря: если у сессий есть `weekNumber` — счёт по нему; иначе ISO-недели
 *    относительно `today` (опубликованная неделя = текущая ISO-неделя).
 *  - «Сделано» = число уникальных дат сессий в окне (или с `weekNumber === week`);
 *    сверх плана не обрезается (реальный факт, например 150%).
 *  - `weekNumber` бывает двух шкал: плановая неделя (workout-logger) и ISO-неделя года
 *    (CSV-импорт). С якорем `startDate` `weekNumber` не используется — только даты.
 *    Без якоря: ISO-шкала засчитывается, только если ВСЕ размеченные сессии совпали
 *    с ISO-неделей своей даты (окна ISO-недель относительно `today`); если хотя бы
 *    одна размеченная сессия противоречит ISO-неделе своей даты — плановая шкала
 *    (счёт по `weekNumber`). Одиночное случайное совпадение (плановая неделя 1 в
 *    ISO-неделе 1 января) не переводит весь лог в ISO-шкалу.
 *  - `finished` = окно недели закончилось раньше `today` (для плановых `weekNumber`
 *    без якоря — неделя < текущей опубликованной); `inProgress` = неделя уже
 *    началась, но ещё идёт. Текущую неделю нельзя считать провалом для делода.
 *  - Недели с planned=0 и done=0 отбрасываются; будущие недели (старт > today) без
 *    факта — тоже. Если недель в программе больше `maxWeeks` (по умолчанию 8),
 *    окно строится вокруг текущей/активной недели (якорь+today, runtime week), а
 *    при неизвестной текущей — берутся последние `maxWeeks` недель.
 *  - ПЛ из шаблона цикла (`sourceCycleId` без `customWeeks`) готовит вызывающий
 *    слой (`programForDivision` + `getCycleById`) до передачи в движок — движок
 *    остаётся чистым и не импортирует UI.
 *
 * Битая/отсутствующая запись → `[]`, без исключений.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { readAdherencePlan, weekStartOf } from '../coach/coach-adherence.engine';
import { loadUserPrograms } from '../user-program/program-store';
import type { UserProgram } from '../user-program/user-program.types';

/** Строка приверженности: поля 1-в-1 совпадают с `ComplianceWeek` (StudioPeriodizationExtras). */
export interface PlanComplianceWeek {
  week: number;
  planned: number;
  done: number;
  adherencePct: number;
  /** Неделя целиком завершилась раньше `today` (окно недели закончилось). */
  finished: boolean;
  /** Неделя уже началась, но ещё не закончилась (идёт прямо сейчас). */
  inProgress: boolean;
}

/** Минимум сессии дневника, нужный расчёту. */
export interface PlanComplianceSessionInput {
  date: string;
  weekNumber?: number;
}

export interface PlanComplianceInput {
  program?: UserProgram | null;
  runtimeRaw?: string | null;
  runtimeSrcRaw?: string | null;
  sessions: PlanComplianceSessionInput[];
  today: string;
  maxWeeks?: number;
}

export const PLAN_COMPLIANCE_DEFAULT_MAX_WEEKS = 8;
/** Порог «ниже 70%» (как в ComplianceCard): недели ниже него — повод предложить делод. */
export const PLAN_COMPLIANCE_LOW_PCT = 70;

const WORKOUT_LOG_KEY = 'he_workout_log_v2';
const PL_RUNTIME_KEY = 'he_pl_runtime';
const PL_RUNTIME_SRC_KEY = 'he_pl_runtime_src';

/* ───────────────────────── Парсинг сырых записей ───────────────────────── */

function toPositiveInt(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && Math.trunc(n) >= 1 ? Math.trunc(n) : null;
}

function toIsoDay(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  return isIsoDate(day) ? day : null;
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export interface PlanRuntimeSourceParsed {
  programId: string;
  week: number | null;
  startDate: string | null;
}

/** `he_pl_runtime_src` (сырой JSON) → безопасная форма; битый/пустой → null. */
export function parsePlanRuntimeSource(raw: string | null | undefined): PlanRuntimeSourceParsed | null {
  const obj = parseJsonObject(raw);
  if (!obj) return null;
  const programId = typeof obj.programId === 'string' ? obj.programId.trim() : '';
  const week = toPositiveInt(obj.week);
  const startDate = toIsoDay(obj.startDate);
  if (!programId && week == null && !startDate) return null;
  return { programId, week, startDate };
}

function parseRuntimeMeta(raw: string | null | undefined): { week: number | null; startDate: string | null } {
  const obj = parseJsonObject(raw);
  if (!obj) return { week: null, startDate: null };
  return { week: toPositiveInt(obj.week), startDate: toIsoDay(obj.startDate) };
}

function normalizeSessions(sessions: unknown): PlanComplianceSessionInput[] {
  if (!Array.isArray(sessions)) return [];
  const out: PlanComplianceSessionInput[] = [];
  for (const raw of sessions) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { date?: unknown; weekNumber?: unknown };
    const date = toIsoDay(item.date);
    if (!date) continue;
    const weekNumber = toPositiveInt(item.weekNumber);
    out.push(weekNumber != null ? { date, weekNumber } : { date });
  }
  return out;
}

/** Сессии из сырого `he_workout_log_v2` (или массива): только `{date, weekNumber?}`. */
export function parseWorkoutSessionsRaw(raw: string | null | undefined): PlanComplianceSessionInput[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    return normalizeSessions(JSON.parse(raw));
  } catch {
    return [];
  }
}

/* ───────────────────────── План программы по неделям ───────────────────────── */

export interface ProgramWeekPlan {
  week: number;
  planned: number;
}

function countBbLikeWeeks(weeks: unknown): ProgramWeekPlan[] {
  if (!Array.isArray(weeks)) return [];
  const out: ProgramWeekPlan[] = [];
  weeks.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const w = raw as { week?: unknown; sessions?: unknown };
    const week = toPositiveInt(w.week) ?? index + 1;
    const sessions = Array.isArray(w.sessions) ? w.sessions : [];
    let planned = 0;
    for (const session of sessions) {
      if (!session || typeof session !== 'object') continue;
      const blocks = (session as { blocks?: unknown }).blocks;
      if (Array.isArray(blocks) && blocks.length > 0) planned += 1;
    }
    out.push({ week, planned });
  });
  return out.sort((a, b) => a.week - b.week);
}

function countPlWeeks(weeks: unknown): ProgramWeekPlan[] {
  if (!Array.isArray(weeks)) return [];
  const out: ProgramWeekPlan[] = [];
  weeks.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const w = raw as { week?: unknown; days?: unknown };
    const week = toPositiveInt(w.week) ?? index + 1;
    const days = Array.isArray(w.days) ? w.days : [];
    let planned = 0;
    for (const day of days) {
      if (!day || typeof day !== 'object') continue;
      const exercises = (day as { exercises?: unknown }).exercises;
      if (Array.isArray(exercises) && exercises.length > 0) planned += 1;
    }
    out.push({ week, planned });
  });
  return out.sort((a, b) => a.week - b.week);
}

/** Число запланированных сессий по неделям программы (без выдуманных значений). */
export function programPlannedSessionsByWeek(program: UserProgram | null | undefined): ProgramWeekPlan[] {
  if (!program || typeof program !== 'object') return [];
  const anyProgram = program as unknown as Record<string, any>;
  const direction = String(program.meta?.direction || '');
  if (direction === 'pl') return countPlWeeks(program.pl?.customWeeks);
  if (program.bb) return countBbLikeWeeks(program.bb.weeks);
  if (program.hybrid) return countBbLikeWeeks(program.hybrid.bbWeeks);
  if (anyProgram.arm) return countBbLikeWeeks(anyProgram.arm.weeks);
  if (anyProgram.combat) return countBbLikeWeeks(anyProgram.combat.weeks);
  if (program.pl?.customWeeks) return countPlWeeks(program.pl.customWeeks);
  return [];
}

/**
 * Выбрать программу для приверженности: `he_pl_runtime_src.programId` → программа;
 * без sidecar/с пустым programId — только если программа ровно одна. Иначе null
 * (тогда работает runtime-план или честное «нет данных»).
 */
export function pickComplianceProgram(
  programs: UserProgram[] | null | undefined,
  runtimeSrcRaw?: string | null,
): UserProgram | null {
  const list = Array.isArray(programs)
    ? programs.filter((p) => !!p && typeof p === 'object' && typeof p.meta?.id === 'string' && !!p.meta.id)
    : [];
  if (list.length === 0) return null;
  const src = parsePlanRuntimeSource(runtimeSrcRaw);
  const srcId = src?.programId || '';
  if (srcId) return list.find((p) => p.meta.id === srcId) ?? null;
  return list.length === 1 ? list[0] : null;
}

/* ───────────────────────── Подсчёт факта ───────────────────────── */

function uniqueDatesInWindow(sessions: PlanComplianceSessionInput[], start: string, end: string): number {
  const unique = new Set<string>();
  for (const s of sessions) {
    if (s.date >= start && s.date <= end) unique.add(s.date);
  }
  return unique.size;
}

function uniqueDatesByWeekNumber(sessions: PlanComplianceSessionInput[], week: number): number {
  const unique = new Set<string>();
  for (const s of sessions) {
    if (s.weekNumber === week) unique.add(s.date);
  }
  return unique.size;
}

function pctOf(done: number, planned: number): number {
  return planned > 0 ? Math.round((done / planned) * 100) : 0;
}

/* ───────────────────────── ISO-недели и статус недели ───────────────────────── */

/** ISO-неделя года (1..53) для календарной даты YYYY-MM-DD; 0 — битая дата. */
export function isoWeekNumber(iso: string): number {
  if (!isIsoDate(iso)) return 0;
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function utcDayNumber(iso: string): number | null {
  if (!isIsoDate(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function daysBetween(from: string, to: string): number | null {
  const a = utcDayNumber(from);
  const b = utcDayNumber(to);
  return a == null || b == null ? null : b - a;
}

/**
 * Шкала `weekNumber` у сессий дневника:
 *  - 'none' — поля нет ни у одной сессии (считаем по датам ISO-недель);
 *  - 'iso' — ISO-неделя года (CSV-импорт): ВСЕ размеченные сессии совпали с
 *    ISO-неделей своей даты;
 *  - 'plan' — плановая неделя (workout-logger): хотя бы одна размеченная сессия
 *    противоречит ISO-неделе своей даты. Одиночное совпадение (плановая неделя 1
 *    в ISO-неделе 1 января) не переводит весь лог в ISO-шкалу.
 */
type WeekNumberScale = 'none' | 'plan' | 'iso';

function detectWeekNumberScale(sessions: PlanComplianceSessionInput[]): WeekNumberScale {
  const tagged = sessions.filter((s) => typeof s.weekNumber === 'number');
  if (tagged.length === 0) return 'none';
  for (const s of tagged) {
    if (s.weekNumber !== isoWeekNumber(s.date)) return 'plan';
  }
  return 'iso';
}

function weekStateFromWindow(
  weekStart: string | null,
  today: string | null,
): { finished: boolean; inProgress: boolean } {
  if (!weekStart || !today) return { finished: false, inProgress: false };
  const weekEnd = shiftIsoDate(weekStart, 6);
  const finished = weekEnd < today;
  const inProgress = !finished && weekStart <= today;
  return { finished, inProgress };
}

function weekStateFromNumber(planWeek: number, currentWeek: number): { finished: boolean; inProgress: boolean } {
  return { finished: planWeek < currentWeek, inProgress: planWeek === currentWeek };
}

/* ───────────────────────── Основной расчёт ───────────────────────── */

function buildPlanComplianceUnsafe(input: PlanComplianceInput): PlanComplianceWeek[] {
  if (!input || typeof input !== 'object') return [];
  const sessions = normalizeSessions(input.sessions);
  const today = toIsoDay(input.today);
  const maxWeeksRaw = Number(input.maxWeeks);
  const maxWeeks =
    Number.isFinite(maxWeeksRaw) && maxWeeksRaw >= 1 ? Math.trunc(maxWeeksRaw) : PLAN_COMPLIANCE_DEFAULT_MAX_WEEKS;

  const src = parsePlanRuntimeSource(input.runtimeSrcRaw);
  const runtimeMeta = parseRuntimeMeta(input.runtimeRaw);
  const runtimePlan = readAdherencePlan(input.runtimeRaw);

  const weekNumberScale = detectWeekNumberScale(sessions);
  // Плановая шкала weekNumber работает только без якоря: с якорем — строго даты.
  const usePlanWeekNumbers = weekNumberScale === 'plan';
  // startDate — старт ОПУБЛИКОВАННОЙ недели week; если sidecar не дал дату, берём runtime.
  const pubStart = src?.startDate ?? runtimeMeta.startDate;
  const pubWeek = src?.startDate ? (src.week ?? runtimeMeta.week) : (runtimeMeta.week ?? src?.week ?? null);
  // Якорь недели 1: startDate − 7·(week−1). Без даты — оценка от текущей ISO-недели.
  const realAnchor = pubStart ? (pubWeek && pubWeek > 1 ? shiftIsoDate(pubStart, -7 * (pubWeek - 1)) : pubStart) : null;
  const relativeAnchor = today ? shiftIsoDate(weekStartOf(today), -7 * ((pubWeek ?? 1) - 1)) : null;

  const program = input.program ?? null;
  const srcProgramId = src?.programId || '';
  const programMatched = !!program?.meta?.id && (srcProgramId ? srcProgramId === program.meta.id : true);
  const planWeeks = programMatched ? programPlannedSessionsByWeek(program) : [];

  if (planWeeks.length > 0) {
    // Окно maxWeeks: вокруг текущей/активной недели, а не первые maxWeeks недель программы.
    let windowStart = 1;
    let windowEnd = Number.POSITIVE_INFINITY;
    if (planWeeks.length > maxWeeks) {
      const lastWeek = planWeeks[planWeeks.length - 1].week;
      let currentWeek: number | null = null;
      if (realAnchor && today) {
        const diff = daysBetween(realAnchor, today);
        if (diff != null) currentWeek = Math.floor(diff / 7) + 1;
      }
      if (currentWeek == null && pubWeek != null) currentWeek = pubWeek;
      if (currentWeek != null) {
        const activeWeek = Math.max(1, Math.min(currentWeek, lastWeek));
        windowEnd = activeWeek;
        windowStart = Math.max(1, activeWeek - maxWeeks + 1);
      } else {
        windowEnd = lastWeek;
        windowStart = Math.max(1, lastWeek - maxWeeks + 1);
      }
    }
    const currentWeekForNumbers = pubWeek ?? 1;
    const out: PlanComplianceWeek[] = [];
    for (const plan of planWeeks) {
      if (out.length >= maxWeeks) break;
      if (plan.week < windowStart || plan.week > windowEnd) continue;
      let weekStart: string | null = null;
      let done = 0;
      let state: { finished: boolean; inProgress: boolean };
      if (realAnchor) {
        weekStart = shiftIsoDate(realAnchor, 7 * (plan.week - 1));
        done = uniqueDatesInWindow(sessions, weekStart, shiftIsoDate(weekStart, 6));
        state = weekStateFromWindow(weekStart, today);
      } else if (usePlanWeekNumbers) {
        done = uniqueDatesByWeekNumber(sessions, plan.week);
        weekStart = relativeAnchor ? shiftIsoDate(relativeAnchor, 7 * (plan.week - 1)) : null;
        state = weekStateFromNumber(plan.week, currentWeekForNumbers);
      } else if (relativeAnchor) {
        weekStart = shiftIsoDate(relativeAnchor, 7 * (plan.week - 1));
        done = uniqueDatesInWindow(sessions, weekStart, shiftIsoDate(weekStart, 6));
        state = weekStateFromWindow(weekStart, today);
      } else {
        state = { finished: false, inProgress: false };
      }
      const planned = plan.planned;
      if (planned === 0 && done === 0) continue;
      if (today && done === 0 && weekStart && weekStart > today) continue;
      out.push({
        week: plan.week,
        planned,
        done,
        adherencePct: pctOf(done, planned),
        finished: state.finished,
        inProgress: state.inProgress,
      });
    }
    return out;
  }

  // Плана-программы нет/не сопоставлена — одна текущая неделя из he_pl_runtime.
  if (!runtimePlan || runtimePlan.sessionsPerWeek <= 0) return [];
  const planned = runtimePlan.sessionsPerWeek;
  const week = pubWeek ?? 1;
  let done = 0;
  let weekStart: string | null = null;
  let state: { finished: boolean; inProgress: boolean } = { finished: false, inProgress: false };
  if (pubStart) {
    weekStart = pubStart;
    done = uniqueDatesInWindow(sessions, pubStart, shiftIsoDate(pubStart, 6));
    state = weekStateFromWindow(weekStart, today);
  } else if (usePlanWeekNumbers) {
    done = uniqueDatesByWeekNumber(sessions, week);
    weekStart = today ? weekStartOf(today) : null;
    state = weekStateFromWindow(weekStart, today);
  } else if (today) {
    weekStart = weekStartOf(today);
    done = uniqueDatesInWindow(sessions, weekStart, shiftIsoDate(weekStart, 6));
    state = weekStateFromWindow(weekStart, today);
  }
  if (planned === 0 && done === 0) return [];
  if (today && done === 0 && weekStart && weekStart > today) return [];
  return [
    {
      week,
      planned,
      done,
      adherencePct: pctOf(done, planned),
      finished: state.finished,
      inProgress: state.inProgress,
    },
  ];
}

/** «План против факта» по неделям; битые/отсутствующие данные → `[]`, не бросает. */
export function buildPlanCompliance(input: PlanComplianceInput): PlanComplianceWeek[] {
  try {
    return buildPlanComplianceUnsafe(input);
  } catch {
    return [];
  }
}

/* ───────────────────────── Чтение хранилища (side-effect helper) ───────────────────────── */

export interface PlanComplianceInputs {
  programs: UserProgram[];
  runtimeRaw: string | null;
  runtimeSrcRaw: string | null;
  sessions: PlanComplianceSessionInput[];
  today: string;
}

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Снимок сырых входов из localStorage для UI: программы, runtime, sidecar, сессии
 * дневника (безопасный парсинг) и сегодняшняя календарная дата.
 */
export function readPlanComplianceInputs(): PlanComplianceInputs {
  let programs: UserProgram[] = [];
  try {
    programs = loadUserPrograms();
  } catch {
    programs = [];
  }
  const runtimeRaw = readStorage(PL_RUNTIME_KEY);
  const runtimeSrcRaw = readStorage(PL_RUNTIME_SRC_KEY);
  const sessions = parseWorkoutSessionsRaw(readStorage(WORKOUT_LOG_KEY));
  let today = '';
  try {
    today = localIsoDate();
  } catch {
    /* среда без Date — сегодня неизвестно, расчёт останется честным */
  }
  return { programs, runtimeRaw, runtimeSrcRaw, sessions, today };
}
