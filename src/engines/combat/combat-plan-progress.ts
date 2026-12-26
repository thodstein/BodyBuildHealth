/**
 * combat-plan-progress.ts — детерминированная сводка и календарный прогресс
 * плана единоборств (для главной планировщика и HUD плана).
 *
 * Без системного времени и RNG: `todayIso` передаётся снаружи (UI — localIsoDate),
 * даты считаются в UTC-днях, поэтому результат воспроизводим в тестах.
 */
import type { CombatPlan } from './combat.types';
import { isIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';
import { cbSessionTagName } from './combat-builder.engine';

export interface CombatPlanSummary {
  weeks: number;
  sessions: number;
  totalSets: number;
  totalTonnage: number;
  deloads: number;
  testWeeks: number;
  phases: string[];
  startDate: string | null;
  fightDate: string | null;
  discipline: string;
  goal: string;
  level: string;
  styleVariant: string | null;
  hasWeightCut: boolean;
}

export type CombatPlanProgressStatus = 'unscheduled' | 'not_started' | 'active' | 'finished';

export interface CombatPlanProgress {
  status: CombatPlanProgressStatus;
  startDate: string | null;
  endDate: string | null;
  todayIso: string | null;
  totalDays: number;
  dayIndex: number | null;
  currentWeek: number | null;
  totalWeeks: number;
  percent: number;
  daysToFight: number | null;
  currentPhase: string | null;
  currentDeload: boolean;
  currentTaper: boolean;
  currentTestWeek: boolean;
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** UTC-миллисекунды для ISO-даты (YYYY-MM-DD) или null для невалидной. */
export function combatIsoUtcMs(iso: string | null | undefined): number | null {
  const s = String(iso ?? '');
  if (!ISO_RE.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const ms = Date.UTC(y!, m! - 1, d!);
  if (!Number.isFinite(ms)) return null;
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m! - 1 || dt.getUTCDate() !== d) return null;
  return ms;
}

/** ISO-дата из UTC-миллисекунд. */
export function combatIsoFromUtcMs(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function snapshotString(plan: CombatPlan, key: string): string | null {
  const snap = (plan.inputSnapshot || {}) as any;
  const v = snap?.[key];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** Короткая сводка собранного плана для главной/карточек. */
export function combatPlanSummary(plan: CombatPlan | null | undefined): CombatPlanSummary | null {
  if (!plan || !Array.isArray(plan.weeksData) || plan.weeksData.length === 0) return null;
  let sessions = 0;
  let totalSets = 0;
  let totalTonnage = 0;
  let deloads = 0;
  let testWeeks = 0;
  const phases: string[] = [];
  for (const w of plan.weeksData) {
    const ws = Array.isArray(w.sessions) ? w.sessions : [];
    sessions += ws.length;
    totalSets += Number.isFinite(Number(w.totalSets)) ? Number(w.totalSets) : 0;
    totalTonnage += Number.isFinite(Number((w as any).totalTonnage)) ? Number((w as any).totalTonnage) : 0;
    if (w.deload) deloads += 1;
    if (w.testWeek || ws.some((s: any) => s?.sessionTag === 'test')) testWeeks += 1;
    if (w.phase && !phases.includes(w.phase)) phases.push(w.phase);
  }
  return {
    weeks: Number(plan.weeks) || plan.weeksData.length,
    sessions,
    totalSets,
    totalTonnage: Math.round(totalTonnage),
    deloads,
    testWeeks,
    phases,
    startDate: snapshotString(plan, 'startDate'),
    fightDate: snapshotString(plan, 'fightDate'),
    discipline: String(plan.discipline || ''),
    goal: String(plan.goal || ''),
    level: String(plan.level || ''),
    styleVariant: snapshotString(plan, 'styleVariant'),
    hasWeightCut: !!(plan.inputSnapshot as any)?.weightCutProtocol,
  };
}

/**
 * Календарный прогресс плана по дате старта и сегодняшней дате.
 * Если старт не задан/невалиден — status 'unscheduled' (без выдуманных процентов).
 */
export function combatPlanProgress(plan: CombatPlan | null | undefined, todayIso?: string | null): CombatPlanProgress {
  const totalWeeks =
    plan && Array.isArray(plan.weeksData) && plan.weeksData.length
      ? plan.weeksData.length
      : Math.max(0, Number(plan?.weeks) || 0);
  const totalDays = Math.max(0, totalWeeks * 7);
  const startDate = plan ? snapshotString(plan, 'startDate') : null;
  const fightDate = plan ? snapshotString(plan, 'fightDate') : null;
  const startMs = combatIsoUtcMs(startDate);
  const todayValid = combatIsoUtcMs(todayIso);
  const fightMs = combatIsoUtcMs(fightDate);
  const endDate = startMs != null && totalDays > 0 ? combatIsoFromUtcMs(startMs + (totalDays - 1) * 86400000) : null;
  const base: CombatPlanProgress = {
    status: 'unscheduled',
    startDate,
    endDate,
    todayIso: todayValid != null ? String(todayIso) : null,
    totalDays,
    dayIndex: null,
    currentWeek: null,
    totalWeeks,
    percent: 0,
    daysToFight: null,
    currentPhase: null,
    currentDeload: false,
    currentTaper: false,
    currentTestWeek: false,
  };
  if (startMs == null || totalDays <= 0) {
    if (todayValid != null && fightMs != null) {
      base.daysToFight = Math.round((fightMs - todayValid) / 86400000);
    }
    return base;
  }
  if (todayValid != null && fightMs != null) {
    base.daysToFight = Math.round((fightMs - todayValid) / 86400000);
  }
  if (todayValid == null) return base;
  const days = Math.floor((todayValid - startMs) / 86400000);
  if (days < 0) {
    return { ...base, status: 'not_started', currentWeek: 1, percent: 0 };
  }
  if (days >= totalDays) {
    return {
      ...base,
      status: 'finished',
      dayIndex: days + 1,
      currentWeek: totalWeeks,
      percent: 100,
    };
  }
  const currentWeek = Math.min(totalWeeks, Math.floor(days / 7) + 1);
  const wk: any = plan?.weeksData?.[currentWeek - 1];
  const sessions = Array.isArray(wk?.sessions) ? wk.sessions : [];
  return {
    ...base,
    status: 'active',
    dayIndex: days + 1,
    currentWeek,
    percent: Math.round((days / totalDays) * 100),
    currentPhase: wk?.phase ? String(wk.phase) : null,
    currentDeload: !!wk?.deload,
    currentTaper: !!wk?.taper,
    currentTestWeek: !!(wk?.testWeek || sessions.some((s: any) => s?.sessionTag === 'test')),
  };
}

export interface CombatNextSession {
  week: number;
  /** День недели 1=Пн … 7=Вс (как session.day в плане). */
  day: number;
  /** Плановая календарная дата (локальный календарь, как в plan-fact). */
  date: string;
  sessionTag: string;
  label: string;
  isToday: boolean;
}

function loggedDateSet(loggedDates?: Array<string | null | undefined>): Set<string> {
  const set = new Set<string>();
  for (const raw of loggedDates || []) {
    const d = String(raw || '').slice(0, 10);
    if (isIsoDate(d)) set.add(d);
  }
  return set;
}

/**
 * Ближайшая незакрытая плановая сессия (для блока «Сегодня» на главной).
 * Та же календарная арифметика, что в `buildCombatPlanFact`: session.day — день
 * недели, первое наступление с якоря (раньше старта +7), дальше каждые 7 дней.
 * `loggedDates` — даты журнала с подходами: закрытые даты пропускаются.
 */
export function nextCombatSession(
  plan: CombatPlan | null | undefined,
  todayIso: string | null | undefined,
  loggedDates: Array<string | null | undefined> = [],
): CombatNextSession | null {
  if (!plan || !Array.isArray(plan.weeksData) || !plan.weeksData.length) return null;
  const today = isIsoDate(todayIso) ? String(todayIso) : null;
  const anchor = plan.inputSnapshot?.startDate;
  if (today == null || !isIsoDate(anchor)) return null;
  const monday = mondayOfIso(String(anchor));
  if (!monday) return null;
  const done = loggedDateSet(loggedDates);
  const plannedDate = (week: number, day: number): string => {
    const raw = shiftIsoDate(monday, day - 1);
    const first = raw < String(anchor) ? shiftIsoDate(raw, 7) : raw;
    return shiftIsoDate(first, (week - 1) * 7);
  };
  const weeks = [...plan.weeksData].sort((a: any, b: any) => (Number(a?.week) || 0) - (Number(b?.week) || 0));
  for (const wk of weeks) {
    const weekNumRaw = Number((wk as any)?.week);
    const week = Number.isFinite(weekNumRaw) && weekNumRaw > 0 ? Math.trunc(weekNumRaw) : 0;
    if (!week) continue;
    const sessions = Array.isArray((wk as any)?.sessions) ? [...(wk as any).sessions] : [];
    const seenDates = new Set<string>();
    const sorted = sessions
      .map((s: any) => ({ s, day: Math.trunc(Number(s?.day)) }))
      .filter((x: any) => x.day >= 1 && x.day <= 7)
      .map((x: any) => ({ ...x, date: plannedDate(week, x.day) }))
      .sort((a: any, b: any) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.day - b.day));
    for (const item of sorted) {
      if (seenDates.has(item.date)) continue;
      seenDates.add(item.date);
      if (item.date < today || done.has(item.date)) continue;
      const tag = typeof item.s.sessionTag === 'string' ? item.s.sessionTag : '';
      const label = (tag && cbSessionTagName(tag)) || String(item.s.character || '') || `Сессия ${item.s.day}`;
      return { week, day: item.day, date: item.date, sessionTag: tag, label, isToday: item.date === today };
    }
  }
  return null;
}

/** «Сегодня» — ISO-дата в локальном поясе (UTC-безопасно для UI-тестов с явным today). */
export function combatTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
