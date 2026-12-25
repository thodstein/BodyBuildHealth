/**
 * arm-plan-progress.ts — детерминированная сводка и календарный прогресс ARM-плана.
 *
 * Назначение: дать UI (Home, PlanViewer) честные числа о плане без скрытых мутаций:
 * сколько недель/сессий/подходов, пик объёма, средняя длительность и на какой
 * неделе плана находится спортсмен по дате старта.
 *
 * Правила:
 *  - никакого системного времени/случайности: `todayIso` передаётся аргументом;
 *  - даты — локальные ISO-дни `YYYY-MM-DD`, арифметика в UTC, чтобы не ловить DST;
 *  - если дата старта не записана/невалидна — `status: 'unknown'`, без выдумок;
 *  - «завершён» = сегодняшний день >= (старт + weeks*7 дней), т.е. после последней недели.
 */
import type { ArmPlan, ArmWeek } from './arm-types';

export interface ArmPlanStats {
  weeks: number;
  totalSessions: number;
  totalSets: number;
  peakWeek: number | null;
  peakSets: number;
  avgSessionMinutes: number | null;
  totalMinutes: number | null;
  deloadWeeks: number;
  peakingWeeks: number;
  startIso: string | null;
}

export interface ArmPlanProgress {
  status: 'unknown' | 'before' | 'active' | 'completed';
  startIso: string | null;
  /** Номер недели плана (поле week), в которой находится сегодняшний день. */
  currentWeek: number | null;
  /** 0-based индекс недели в массиве weeks. */
  currentWeekIndex: number | null;
  elapsedWeeks: number | null;
  daysIntoPlan: number | null;
  daysUntilStart: number | null;
  weekPhase: string | null;
}

const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Разобрать локальный ISO-день в UTC-полночь (мс). Невалидная дата → null. */
export function parseArmIsoDay(iso: unknown): number | null {
  const m = ISO_DAY_RE.exec(String(iso ?? '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return ms;
}

/** Единый ISO-старт плана: `inputSnapshot.planStartWeek` / `planStartDate` / корневые поля. */
export function armPlanStartIso(plan: ArmPlan | null | undefined): string | null {
  if (!plan) return null;
  const snap: any = plan.inputSnapshot || {};
  const raw = snap.planStartWeek || snap.planStartDate || (plan as any).planStartWeek || (plan as any).planStartDate;
  return parseArmIsoDay(raw) != null ? String(raw).trim() : null;
}

function planStartIso(plan: ArmPlan | null | undefined): string | null {
  return armPlanStartIso(plan);
}

function weekSets(w: ArmWeek): number {
  let n = 0;
  for (const s of w.sessions || []) for (const ex of s.exercises || []) n += Number(ex.sets) || 0;
  return n;
}

function weekMinutes(w: ArmWeek): number {
  let n = 0;
  for (const s of w.sessions || []) {
    const m = Number(s.durationMin);
    if (Number.isFinite(m) && m > 0) n += m;
  }
  return n;
}

function weekSessions(w: ArmWeek): number {
  return Array.isArray(w.sessions) ? w.sessions.length : 0;
}

/** Сводные числа плана; пустой/битый план даёт нули без исключений. */
export function armPlanStats(plan: ArmPlan | null | undefined): ArmPlanStats {
  const weeks: ArmWeek[] = Array.isArray(plan?.weeks) ? plan!.weeks : [];
  let totalSessions = 0;
  let totalSets = 0;
  let totalMinutes = 0;
  let timedSessions = 0;
  let peakWeek: number | null = null;
  let peakSets = 0;
  let deloadWeeks = 0;
  let peakingWeeks = 0;
  for (let i = 0; i < weeks.length; i++) {
    const w = weeks[i];
    const sets = weekSets(w);
    const sessions = weekSessions(w);
    totalSessions += sessions;
    totalSets += sets;
    for (const s of w.sessions || []) {
      const m = Number(s.durationMin);
      if (Number.isFinite(m) && m > 0) {
        totalMinutes += m;
        timedSessions += 1;
      }
    }
    if (sets > peakSets) {
      peakSets = sets;
      peakWeek = Number.isFinite(Number(w.week)) ? Number(w.week) : i + 1;
    }
    if (w.deload || w.phase === 'deload') deloadWeeks += 1;
    if (String(w.phase) === 'peaking' || String(w.phase) === 'realization') peakingWeeks += 1;
  }
  const avgSessionMinutes = timedSessions > 0 ? Math.round(totalMinutes / timedSessions) : null;
  return {
    weeks: weeks.length,
    totalSessions,
    totalSets,
    peakWeek,
    peakSets,
    avgSessionMinutes,
    totalMinutes: timedSessions > 0 ? Math.round(totalMinutes) : null,
    deloadWeeks,
    peakingWeeks,
    startIso: planStartIso(plan),
  };
}

/**
 * Календарный прогресс плана на дату `todayIso`.
 * Сегодня внутри недели N (`0 <= daysIntoPlan < weeks*7`) → status 'active', currentWeek = неделя N.
 */
export function armPlanProgress(plan: ArmPlan | null | undefined, todayIso: string): ArmPlanProgress {
  const weeks: ArmWeek[] = Array.isArray(plan?.weeks) ? plan!.weeks : [];
  const startIso = planStartIso(plan);
  const startMs = parseArmIsoDay(startIso);
  const todayMs = parseArmIsoDay(todayIso);
  const base: ArmPlanProgress = {
    status: 'unknown',
    startIso,
    currentWeek: null,
    currentWeekIndex: null,
    elapsedWeeks: null,
    daysIntoPlan: null,
    daysUntilStart: null,
    weekPhase: null,
  };
  if (startMs == null || todayMs == null || weeks.length === 0) return base;
  const DAY = 86400000;
  const daysIntoPlan = Math.floor((todayMs - startMs) / DAY);
  if (daysIntoPlan < 0) {
    return { ...base, status: 'before', daysIntoPlan, daysUntilStart: -daysIntoPlan };
  }
  const totalDays = weeks.length * 7;
  if (daysIntoPlan >= totalDays) {
    return { ...base, status: 'completed', daysIntoPlan, elapsedWeeks: weeks.length };
  }
  const idx = Math.min(weeks.length - 1, Math.floor(daysIntoPlan / 7));
  const wk = weeks[idx];
  return {
    ...base,
    status: 'active',
    currentWeek: Number.isFinite(Number(wk.week)) ? Number(wk.week) : idx + 1,
    currentWeekIndex: idx,
    elapsedWeeks: Math.floor(daysIntoPlan / 7),
    daysIntoPlan,
    weekPhase: wk.phase ? String(wk.phase) : null,
  };
}

/** Человекочитаемая дата ISO-дня: `2027-01-04` → `04.01.2027` (для UI без Intl-зависимостей). */
export function formatArmIsoDateRu(iso: unknown): string {
  const m = ISO_DAY_RE.exec(String(iso ?? '').trim());
  if (!m) return String(iso ?? '');
  return `${m[3]}.${m[2]}.${m[1]}`;
}
