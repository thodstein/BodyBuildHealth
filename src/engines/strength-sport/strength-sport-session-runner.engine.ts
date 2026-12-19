/**
 * strength-sport-session-runner.engine.ts — движок тренажёра тренировки ТА/стронга:
 * сет-за-сетом (make/miss на повтор), локальный журнал сетов, e1RM (оценка Эпли),
 * сводка сессии и отчёт цикла.
 *
 * Хранилище — только localStorage (ключ SESSION_LOG_KEY), без сети. Журнал ограничен
 * SESSION_LOG_CAP записями; при отсутствии localStorage/ошибке чтения-записи функции
 * не бросают, а возвращают пустой список/false.
 *
 * e1RM здесь — оценка по формуле Эпли (weight * (1 + reps / 30)), а не измеренный
 * максимум: в UI и тексте отчёта она подписана как ориентир.
 */
import { localIsoDate } from '../../core/local-date';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportWeek,
} from './strength-sport.types';
import { canonicalPlanLogs } from './strength-sport-plan-history.engine';
import { plannedSetsForExerciseSS } from './strength-sport-aggregates';

export const SESSION_LOG_KEY = 'he_ss_session_log_v1';
export const SESSION_LOG_CAP = 5000;

export interface SSessionSetLog {
  id: string;
  planId: string;
  date: string; // YYYY-MM-DD
  week: number;
  day: number;
  sessionTag: string;
  exerciseId: string;
  exerciseName: string;
  setIndex: number; // 0-based
  targetWeightKg: number;
  targetReps: number;
  actualWeightKg: number;
  actualReps: number;
  missedReps: number; // max(0, targetReps - actualReps)
  made: boolean; // !markedMiss && actualReps >= targetReps
  rpe?: number;
  note?: string;
  ts: number;
}

function isLogEntry(x: unknown): x is SSessionSetLog {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function numOrZero(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Конечный ts записи журнала или null (отсутствие/NaN/Infinity → null). */
function finiteLogTs(e: Partial<SSessionSetLog>): number | null {
  const raw = (e as { ts?: unknown }).ts;
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function loadSessionLog(): SSessionSetLog[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(SESSION_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isLogEntry).slice(-SESSION_LOG_CAP);
  } catch {
    return [];
  }
}

export function saveSessionLog(list: SSessionSetLog[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const arr = (Array.isArray(list) ? list : []).filter(isLogEntry);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(arr.slice(-SESSION_LOG_CAP)));
    return true;
  } catch {
    return false;
  }
}

export function appendSessionSetLog(list: SSessionSetLog[], entry: SSessionSetLog): SSessionSetLog[] {
  const base = (Array.isArray(list) ? list : []).filter((x) => isLogEntry(x) && x.id !== entry.id);
  return [...base, entry].slice(-SESSION_LOG_CAP);
}

/** Ключ слота как в canonicalPlanLogs (planId|week|day|exerciseId|setIndex), иначе id, иначе null. */
function logSlotKey(log: Partial<SSessionSetLog> | null | undefined): string | null {
  if (!log || typeof log !== 'object') return null;
  const exId = log.exerciseId != null ? String(log.exerciseId) : '';
  if (exId !== '') {
    return `k:${String(log.planId ?? '')}|${Number(log.week)}|${log.day != null ? Number(log.day) : ''}|${exId}|${
      log.setIndex != null ? Number(log.setIndex) : ''
    }`;
  }
  if (typeof log.id === 'string' && log.id !== '') return `id:${log.id}`;
  return null;
}

/**
 * Upsert записи журнала по слоту (planId|week|day|exerciseId|setIndex — та же политика,
 * что в canonicalPlanLogs): повторная запись того же сета заменяет прежнюю и встаёт в конец.
 * Без ключа — append. Вход не мутируется.
 */
export function upsertSessionSetLog(list: SSessionSetLog[], entry: SSessionSetLog): SSessionSetLog[] {
  const base = (Array.isArray(list) ? list : []).filter(isLogEntry);
  const key = logSlotKey(entry);
  const kept = key === null ? base : base.filter((x) => logSlotKey(x) !== key);
  return [...kept, entry].slice(-SESSION_LOG_CAP);
}

export function makeSetLog(params: {
  planId: string;
  week: number;
  day: number;
  sessionTag: string;
  exerciseId: string;
  exerciseName: string;
  setIndex: number;
  targetWeightKg: number;
  targetReps: number;
  actualWeightKg: number;
  actualReps: number;
  rpe?: number;
  note?: string;
  date?: string;
  now?: number;
  markedMiss?: boolean;
}): SSessionSetLog {
  const ts = typeof params.now === 'number' && Number.isFinite(params.now) ? params.now : Date.now();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(params.date ?? '')) ? String(params.date) : localIsoDate(new Date(ts));
  const week = Math.max(0, Math.trunc(numOrZero(params.week)));
  const day = Math.max(0, Math.trunc(numOrZero(params.day)));
  const setIndex = Math.max(0, Math.trunc(numOrZero(params.setIndex)));
  const targetWeightKg = Math.max(0, numOrZero(params.targetWeightKg));
  const targetReps = Math.max(0, Math.round(numOrZero(params.targetReps)));
  const actualWeightKg = Math.max(0, numOrZero(params.actualWeightKg));
  const actualReps = Math.max(0, Math.round(numOrZero(params.actualReps)));
  const missedReps = Math.max(0, targetReps - actualReps);
  const made = !params.markedMiss && actualReps >= targetReps;
  // Идентификатор сета детерминирован в пределах план/дата/неделя/день/упражнение/сет:
  // повторная запись того же сета в тот же день заменяет запись (dedup в appendSessionSetLog).
  const id = [
    String(params.planId ?? ''),
    date,
    `w${week}`,
    `d${day}`,
    String(params.exerciseId ?? ''),
    `s${setIndex}`,
  ].join('|');
  const entry: SSessionSetLog = {
    id,
    planId: String(params.planId ?? ''),
    date,
    week,
    day,
    sessionTag: String(params.sessionTag ?? ''),
    exerciseId: String(params.exerciseId ?? ''),
    exerciseName: String(params.exerciseName ?? ''),
    setIndex,
    targetWeightKg,
    targetReps,
    actualWeightKg,
    actualReps,
    missedReps,
    made,
    ts,
  };
  if (typeof params.rpe === 'number' && Number.isFinite(params.rpe)) entry.rpe = params.rpe;
  if (typeof params.note === 'string' && params.note !== '') entry.note = params.note;
  return entry;
}

/** Оценка e1RM по формуле Эпли (ориентир, не результат). */
export function estimateE1RM(weightKg: number, reps: number): number {
  const w = Number(weightKg);
  const r = Number(reps);
  if (!Number.isFinite(w) || !Number.isFinite(r) || w <= 0 || r <= 0) return 0;
  return w * (1 + r / 30);
}

/**
 * Подсказка веса следующего сета: если последняя (по ts, затем порядку в массиве) запись
 * упражнения в переданной истории сделана (made) — плановый вес workSets[setIndex] (или
 * вес упражнения), если промах — фактический вес последней записи (без автоповышения).
 * Для пользы на первой сессии недели передавайте все канонические логи плана
 * (historyLogsForPlan) с planId: фильтр по exerciseId + planId, история прошлых недель
 * учитывается. Сравнение по сетам/неделям — как раньше: последняя запись упражнения по ts.
 * Если передан currentSession ({ week, day }), записи будущих сессий (позже текущей)
 * игнорируются: просмотр более ранней недели не должен брать вес из будущих логов.
 */
export function suggestNextWeight(
  exercise: StrengthSportExercise,
  setIndex: number,
  log: SSessionSetLog[],
  planId?: string,
  currentSession?: { week: number; day: number },
): number {
  const workSets = exercise.workSets || [];
  const idx = Math.max(0, Math.trunc(numOrZero(setIndex)));
  const plannedRaw = workSets[idx]?.weight ?? exercise.weight;
  const planned = Number.isFinite(Number(plannedRaw)) ? Number(plannedRaw) : 0;
  const curWeek = currentSession ? Number(currentSession.week) : NaN;
  const curDay = currentSession ? Number(currentSession.day) : NaN;
  const hasCurrent = Number.isFinite(curWeek) && Number.isFinite(curDay);
  const entries = (Array.isArray(log) ? log : []).filter((e) => {
    if (!e || e.exerciseId !== exercise.id) return false;
    if (planId && e.planId !== planId) return false;
    if (!hasCurrent) return true;
    const w = Number(e.week);
    const d = Number(e.day);
    if (!Number.isFinite(w) || !Number.isFinite(d)) return false;
    return w < curWeek || (w === curWeek && d <= curDay);
  });
  if (!entries.length) return planned;
  let last = entries[0];
  for (const e of entries) {
    if (numOrZero(e.ts) >= numOrZero(last.ts)) last = e;
  }
  if (last.made) return planned;
  const actual = Number(last.actualWeightKg);
  return Number.isFinite(actual) ? actual : planned;
}

// Плановые сеты — единая политика plannedSetsForExerciseSS (strength-sport-aggregates):
// workSets.length (даже [] → 0), иначе целое sets >= 0; согласовано с weekPlannedStats/buildLogProgress.
function sessionPlannedSets(session: StrengthSportSession | null | undefined): number {
  if (!session) return 0;
  return (session.exercises || []).reduce((a, ex) => a + plannedSetsForExerciseSS(ex), 0);
}

function findWeek(plan: StrengthSportPlan, weekNo: number): StrengthSportWeek | undefined {
  const weeks = plan?.weeksData || [];
  const found = weeks.find((w) => Number(w.week) === weekNo);
  if (found) return found;
  const idx = Math.trunc(weekNo) - 1;
  return idx >= 0 && idx < weeks.length ? weeks[idx] : undefined;
}

function findSession(week: StrengthSportWeek | undefined, dayNo: number): StrengthSportSession | undefined {
  const list = week?.sessions || [];
  const found = list.find((s) => Number(s.day) === dayNo);
  if (found) return found;
  const idx = Math.trunc(dayNo) - 1;
  return idx >= 0 && idx < list.length ? list[idx] : undefined;
}

export interface ExerciseE1rmSummary {
  exerciseId: string;
  exerciseName: string;
  e1rmKg: number;
  bestWeightKg: number;
  prevBestKg: number | null;
  isPr: boolean;
}

export interface SessionSummary {
  plannedSets: number;
  loggedSets: number;
  madeSets: number;
  missedSets: number;
  missedReps: number;
  volumeKg: number;
  completionPct: number;
  e1rmByExercise: Record<string, ExerciseE1rmSummary>;
  prs: ExerciseE1rmSummary[];
  totalSetsPlanned?: number;
}

export function sessionSummary(
  plan: StrengthSportPlan,
  log: SSessionSetLog[],
  ref: { week: number; day: number },
): SessionSummary {
  const weekNo = Math.trunc(numOrZero(ref?.week));
  const dayNo = Math.trunc(numOrZero(ref?.day));
  const week = findWeek(plan, weekNo);
  const session = findSession(week, dayNo);
  const plannedSets = sessionPlannedSets(session);
  // Канонические логи плана (canonicalPlanLogs): дедуп слота/id до расчёта сводки,
  // дубли одной записи с разными id/датой не завышают сеты/объём/промахи.
  const canonical = canonicalPlanLogs(plan, Array.isArray(log) ? log : []);
  const sessionLogs = canonical.filter((e) => Number(e.week) === weekNo && Number(e.day) === dayNo);
  const loggedSets = sessionLogs.length;
  const madeSets = sessionLogs.filter((e) => e.made === true).length;
  const missedSets = loggedSets - madeSets;
  const missedReps = sessionLogs.reduce((a, e) => a + Math.max(0, numOrZero(e.missedReps)), 0);
  const volumeKg = round1(sessionLogs.reduce((a, e) => a + numOrZero(e.actualWeightKg) * numOrZero(e.actualReps), 0));
  const completionPct = plannedSets > 0 ? Math.min(100, Math.round((loggedSets / plannedSets) * 1000) / 10) : 0;

  const byExercise = new Map<string, SSessionSetLog[]>();
  for (const e of sessionLogs) {
    const id = String(e.exerciseId ?? '');
    if (!id) continue;
    const arr = byExercise.get(id);
    if (arr) arr.push(e);
    else byExercise.set(id, [e]);
  }
  const planNameById = new Map<string, string>();
  if (session) {
    for (const ex of session.exercises || []) planNameById.set(ex.id, ex.name);
  }

  const e1rmByExercise: Record<string, ExerciseE1rmSummary> = {};
  for (const [exerciseId, entries] of byExercise) {
    let e1rmKg = 0;
    let bestWeightKg = 0;
    let minTs = Infinity;
    let exerciseName = '';
    for (const e of entries) {
      const weight = numOrZero(e.actualWeightKg);
      const e1 = estimateE1RM(weight, numOrZero(e.actualReps));
      if (e1 > e1rmKg) e1rmKg = e1;
      if (weight > bestWeightKg) bestWeightKg = weight;
      const ts = Number(e.ts);
      if (Number.isFinite(ts) && ts < minTs) minTs = ts;
      if (e.exerciseName) exerciseName = e.exerciseName;
    }
    if (!exerciseName) exerciseName = planNameById.get(exerciseId) ?? exerciseId;
    // Лучший e1RM того же упражнения по КАНОНИЧЕСКИМ логам плана ДО текущей сессии
    // (ts < min ts сессии): дубли слота не искажают prevBest (canonicalPlanLogs).
    let prevBestKg: number | null = null;
    if (Number.isFinite(minTs)) {
      for (const e of canonical) {
        if (String(e.exerciseId ?? '') !== exerciseId) continue;
        const ts = Number(e.ts);
        if (!Number.isFinite(ts) || ts >= minTs) continue;
        const e1 = estimateE1RM(numOrZero(e.actualWeightKg), numOrZero(e.actualReps));
        if (prevBestKg === null || e1 > prevBestKg) prevBestKg = e1;
      }
    }
    const isPr = prevBestKg != null && e1rmKg > prevBestKg;
    e1rmByExercise[exerciseId] = {
      exerciseId,
      exerciseName,
      e1rmKg,
      bestWeightKg,
      prevBestKg,
      isPr,
    };
  }
  const prs = Object.values(e1rmByExercise).filter((x) => x.isPr);
  return {
    plannedSets,
    loggedSets,
    madeSets,
    missedSets,
    missedReps,
    volumeKg,
    completionPct,
    e1rmByExercise,
    prs,
    totalSetsPlanned: plannedSets,
  };
}

export interface CycleWeekReport {
  week: number;
  phase: string;
  plannedSets: number;
  loggedSets: number;
  volumeKg: number;
  madePct: number | null;
  missedReps: number;
  prs: number;
}

export interface CycleReport {
  weeks: CycleWeekReport[];
  plannedSets: number;
  loggedSets: number;
  volumeKg: number;
  madePct: number | null;
  missedReps: number;
}

/**
 * Для каждого (exerciseId, week) — максимум e1RM во всех СТРОГО более ранних неделях лога.
 * null означает, что истории по упражнению в более ранних неделях нет (не PR).
 */
function prevWeekMaxE1rmMap(list: SSessionSetLog[]): Map<string, number | null> {
  const byExercise = new Map<string, Map<number, number>>();
  for (const e of list) {
    const exId = String(e.exerciseId ?? '');
    if (!exId) continue;
    const wkNum = Number(e.week);
    if (!Number.isFinite(wkNum)) continue;
    const wk = Math.trunc(wkNum);
    const e1 = estimateE1RM(numOrZero(e.actualWeightKg), numOrZero(e.actualReps));
    let weeks = byExercise.get(exId);
    if (!weeks) {
      weeks = new Map<number, number>();
      byExercise.set(exId, weeks);
    }
    const cur = weeks.get(wk);
    if (cur === undefined || e1 > cur) weeks.set(wk, e1);
  }
  const out = new Map<string, number | null>();
  for (const [exId, weeks] of byExercise) {
    const sorted = Array.from(weeks.keys()).sort((a, b) => a - b);
    let runningMax: number | null = null;
    for (const wk of sorted) {
      out.set(`${exId}|${wk}`, runningMax);
      const best = weeks.get(wk) ?? 0;
      runningMax = runningMax === null ? best : Math.max(runningMax, best);
    }
  }
  return out;
}

interface PrHit {
  week: number;
  exerciseId: string;
  exerciseName: string;
  e1rmKg: number;
  prevBestKg: number;
}

/**
 * Уникальные PR-хиты по каноническим логам плана: одно событие на (week, exerciseId) —
 * лучший e1RM упражнения этой недели выше максимума строго более ранних недель
 * (prevWeekMaxE1rmMap). При равном e1RM выбор детерминирован: больший конечный ts,
 * затем более поздняя позиция в массиве. Недели вне plan.weeksData отфильтрованы.
 */
function collectCanonicalPrHits(plan: StrengthSportPlan, canonical: SSessionSetLog[]): PrHit[] {
  const prevMap = prevWeekMaxE1rmMap(canonical);
  type BestRow = { hit: PrHit; ts: number | null; index: number };
  const bestByKey = new Map<string, BestRow>();
  for (let i = 0; i < canonical.length; i++) {
    const e = canonical[i];
    const exId = String(e.exerciseId ?? '');
    const wkNum = Number(e.week);
    if (!exId || !Number.isFinite(wkNum)) continue;
    const wk = Math.trunc(wkNum);
    const before = prevMap.get(`${exId}|${wk}`);
    if (before === null || before === undefined) continue;
    const e1 = estimateE1RM(numOrZero(e.actualWeightKg), numOrZero(e.actualReps));
    if (!(e1 > before)) continue;
    const key = `${wk}|${exId}`;
    const cand: BestRow = {
      hit: {
        week: wk,
        exerciseId: exId,
        exerciseName: String(e.exerciseName ?? '') || exId,
        e1rmKg: e1,
        prevBestKg: before,
      },
      ts: finiteLogTs(e),
      index: i,
    };
    const prev = bestByKey.get(key);
    if (!prev) {
      bestByKey.set(key, cand);
      continue;
    }
    let better = cand.hit.e1rmKg > prev.hit.e1rmKg;
    if (cand.hit.e1rmKg === prev.hit.e1rmKg) {
      if (cand.ts !== null && prev.ts !== null && cand.ts !== prev.ts) better = cand.ts > prev.ts;
      else if (cand.index !== prev.index) better = cand.index > prev.index;
      else better = false;
    }
    if (better) bestByKey.set(key, cand);
  }
  const planWeekNos = new Set<number>();
  for (const w of plan?.weeksData || []) {
    const no = Number(w?.week);
    if (Number.isFinite(no)) planWeekNos.add(Math.trunc(no));
  }
  return Array.from(bestByKey.values())
    .map((x) => x.hit)
    .filter((h) => planWeekNos.has(h.week));
}

export function cycleReport(plan: StrengthSportPlan, log: SSessionSetLog[]): CycleReport {
  // Канонические логи плана (canonicalPlanLogs): фильтр planId/дедуп до недельных метрик и PR.
  const canonical = canonicalPlanLogs(plan, Array.isArray(log) ? log : []);
  const prHits = collectCanonicalPrHits(plan, canonical);
  const planWeeks = plan?.weeksData || [];
  const weeks: CycleWeekReport[] = [];
  let totalPlanned = 0;
  let totalLogged = 0;
  let totalMade = 0;
  let totalVolume = 0;
  let totalMissedReps = 0;
  for (const w of planWeeks) {
    const weekNo = Math.trunc(numOrZero(w.week));
    const plannedSets = (w.sessions || []).reduce((a, s) => a + sessionPlannedSets(s), 0);
    const weekLogs = canonical.filter((e) => Number(e.week) === weekNo);
    const loggedSets = weekLogs.length;
    const madeSets = weekLogs.filter((e) => e.made === true).length;
    const volumeKg = round1(weekLogs.reduce((a, e) => a + numOrZero(e.actualWeightKg) * numOrZero(e.actualReps), 0));
    const missedReps = weekLogs.reduce((a, e) => a + Math.max(0, numOrZero(e.missedReps)), 0);
    const madePct = loggedSets > 0 ? Math.round((madeSets / loggedSets) * 1000) / 10 : null;
    // Уникальные PR-события упражнений недели — тот же расчёт, что в cyclePrEvents.
    const prs = prHits.filter((h) => h.week === weekNo).length;
    weeks.push({
      week: weekNo,
      phase: String(w.phase ?? ''),
      plannedSets,
      loggedSets,
      volumeKg,
      madePct,
      missedReps,
      prs,
    });
    totalPlanned += plannedSets;
    totalLogged += loggedSets;
    totalMade += madeSets;
    totalVolume += volumeKg;
    totalMissedReps += missedReps;
  }
  return {
    weeks,
    plannedSets: totalPlanned,
    loggedSets: totalLogged,
    volumeKg: round1(totalVolume),
    madePct: totalLogged > 0 ? Math.round((totalMade / totalLogged) * 1000) / 10 : null,
    missedReps: totalMissedReps,
  };
}

export interface CyclePrEvent {
  week: number;
  exerciseId: string;
  exerciseName: string;
  e1rmKg: number; // round1 (0.1)
  prevBestKg: number; // round1 (0.1) — лучший e1RM в строго более ранних неделях
}

/**
 * PR-события по e1RM по тому же критерию, что cycleReport.weeks[].prs:
 * канонический лог плана (canonicalPlanLogs: planId + дедуп сетов/дублей); одно событие
 * на (week, exerciseId) — лучший e1RM недели > лучшего e1RM того же упражнения в строго
 * более ранних неделях (prevWeekMaxE1rmMap); только недели из plan.weeksData.
 * Порядок: неделя ↑, e1rmKg ↓, exerciseId. Вход не мутируется.
 */
export function cyclePrEvents(plan: StrengthSportPlan, log: SSessionSetLog[]): CyclePrEvent[] {
  const canonical = canonicalPlanLogs(plan, Array.isArray(log) ? log : []);
  const hits = collectCanonicalPrHits(plan, canonical);
  return hits
    .map((h) => ({
      week: h.week,
      exerciseId: h.exerciseId,
      exerciseName: h.exerciseName,
      e1rmKg: round1(h.e1rmKg),
      prevBestKg: round1(h.prevBestKg),
    }))
    .sort((a, b) => a.week - b.week || b.e1rmKg - a.e1rmKg || a.exerciseId.localeCompare(b.exerciseId));
}

const REPORT_PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  integration: 'интеграция',
  peaking: 'пик',
  deload: 'разгрузка',
  transition: 'переход',
};

export function buildSessionReportText(plan: StrengthSportPlan, log: SSessionSetLog[]): string {
  const report = cycleReport(plan, log);
  // PR-секция — ровно события cyclePrEvents (канонические логи, одно событие на (week, exerciseId)).
  const prEvents = cyclePrEvents(plan, log);
  const lines: string[] = [];
  lines.push(`Отчёт цикла: план ${plan?.id ?? '—'} · ${plan?.weeks ?? report.weeks.length} нед`);
  if (!report.weeks.length) {
    lines.push('В плане нет недель.');
  }
  for (const w of report.weeks) {
    const phase = REPORT_PHASE_RU[w.phase] || w.phase || '—';
    const makeText = w.madePct == null ? '—' : `${w.madePct}%`;
    lines.push(
      `Неделя ${w.week} (${phase}): план ${w.plannedSets} сетов · сделано ${w.loggedSets} · объём ${w.volumeKg} кг · make ${makeText} · промахи ${w.missedReps} повт. · PR ${w.prs}`,
    );
  }
  const totalMake = report.madePct == null ? '—' : `${report.madePct}%`;
  lines.push(
    `Итог цикла: план ${report.plannedSets} сетов · сделано ${report.loggedSets} · объём ${report.volumeKg} кг · make ${totalMake} · промахи ${report.missedReps} повт.`,
  );
  lines.push('');
  lines.push('PR по неделям:');
  if (!prEvents.length) {
    lines.push('— пока нет (нужны записи более ранних недель для сравнения)');
  } else {
    for (const h of prEvents) {
      lines.push(`★ Неделя ${h.week} · ${h.exerciseName}: e1RM ${h.e1rmKg} кг (было ${h.prevBestKg} кг)`);
    }
  }
  lines.push('');
  lines.push('e1RM — оценка Эпли (ориентир, не результат).');
  lines.push('Все данные локальны: хранятся только на этом устройстве.');
  return lines.join('\n');
}

export type SessionAnalyticsBandId = '<70' | '70-80' | '80-90' | '>=90' | 'unknown';

export interface SessionAnalyticsBand {
  band: SessionAnalyticsBandId;
  attempts: number;
  made: number;
  makePct: number | null;
}

export interface SessionAnalyticsExercise {
  exerciseId: string;
  exerciseName: string;
  attempts: number;
  made: number;
  makePct: number | null;
}

export interface SessionLogAnalytics {
  totalSets: number;
  madeSets: number;
  missedSets: number;
  makePct: number | null;
  byExercise: SessionAnalyticsExercise[];
  byBand: SessionAnalyticsBand[];
  recent7dVolumeKg: number;
  prev7dVolumeKg: number;
  volumeDeltaPct: number | null;
  advisories: Array<{ id: string; text: string }>;
  note: string;
}

const ANALYTICS_BANDS: SessionAnalyticsBandId[] = ['<70', '70-80', '80-90', '>=90', 'unknown'];
const ANALYTICS_DAY_MS = 86_400_000;
const ANALYTICS_NOTE =
  'make/miss и объём — из вашего локального дневника сессий; эвристики приложения (РКИ в ТА нет), не автоправка веса.';

function makePctOf(made: number, attempts: number): number | null {
  if (!(attempts > 0)) return null;
  return Math.round((made / attempts) * 1000) / 10;
}

/** Запланированный % от ПМ для записи лога: неделя → день → упражнение → workSets[setIndex].pct. */
export function plannedPctForLogEntry(
  plan: StrengthSportPlan | null | undefined,
  entry: SSessionSetLog,
): number | null {
  if (!plan || !Array.isArray(plan.weeksData)) return null;
  const weekNo = Number(entry.week);
  const dayNo = Number(entry.day);
  const setNo = Number(entry.setIndex);
  if (!Number.isFinite(weekNo) || !Number.isFinite(dayNo) || !Number.isFinite(setNo)) return null;
  const week = findWeek(plan, Math.trunc(weekNo));
  const session = findSession(week, Math.trunc(dayNo));
  if (!session) return null;
  const exId = String(entry.exerciseId ?? '');
  const ex = (session.exercises || []).find((x) => x && String(x.id) === exId);
  if (!ex) return null;
  const ws = Array.isArray(ex.workSets) ? ex.workSets[Math.trunc(setNo)] : undefined;
  const pct = Number(ws?.pct);
  return Number.isFinite(pct) && pct > 0 ? pct : null;
}

export function bandForPct(pct: number | null): SessionAnalyticsBandId {
  if (pct == null || !Number.isFinite(pct) || pct <= 0) return 'unknown';
  if (pct < 70) return '<70';
  if (pct < 80) return '70-80';
  if (pct < 90) return '80-90';
  return '>=90';
}

/**
 * Аналитика журнала сессий: make/miss по упражнениям и %-зонам плана, объём за 7 д
 * против предыдущих 7 д и эвристические advisory. Только факты локального дневника;
 * эвристики приложения (РКИ в ТА нет), не автоправка веса и не медицинские нормы.
 */
export function sessionLogAnalytics(
  plan: StrengthSportPlan | null | undefined,
  log: SSessionSetLog[],
  opts?: { nowMs?: number },
): SessionLogAnalytics {
  // Канонические записи (canonicalPlanLogs): при plan.id — фильтр по planId + дедуп ключа сета/id,
  // при plan == null/без id — все записи, ключ включает planId. Дубли не завышают счётчики/объём.
  const entries = canonicalPlanLogs(plan, Array.isArray(log) ? log : []);
  const totalSets = entries.length;
  let madeSets = 0;
  for (const e of entries) if (e.made === true) madeSets += 1;
  const missedSets = totalSets - madeSets;
  const makePct = makePctOf(madeSets, totalSets);

  const exMap = new Map<string, { exerciseName: string; attempts: number; made: number }>();
  const bandAcc = new Map<SessionAnalyticsBandId, { attempts: number; made: number }>();
  for (const b of ANALYTICS_BANDS) bandAcc.set(b, { attempts: 0, made: 0 });
  for (const e of entries) {
    const exId = String(e.exerciseId ?? '');
    let row = exMap.get(exId);
    if (!row) {
      row = { exerciseName: '', attempts: 0, made: 0 };
      exMap.set(exId, row);
    }
    row.attempts += 1;
    if (e.made === true) row.made += 1;
    const name = String(e.exerciseName ?? '').trim();
    if (name) row.exerciseName = name;

    const band = bandForPct(plannedPctForLogEntry(plan, e));
    const acc = bandAcc.get(band)!;
    acc.attempts += 1;
    if (e.made === true) acc.made += 1;
  }

  const byExercise: SessionAnalyticsExercise[] = Array.from(exMap.entries()).map(([exerciseId, row]) => ({
    exerciseId,
    exerciseName: row.exerciseName || exerciseId,
    attempts: row.attempts,
    made: row.made,
    makePct: makePctOf(row.made, row.attempts),
  }));
  byExercise.sort((a, b) => b.attempts - a.attempts || a.exerciseName.localeCompare(b.exerciseName, 'ru'));

  const byBand: SessionAnalyticsBand[] = ANALYTICS_BANDS.map((band) => {
    const acc = bandAcc.get(band)!;
    return {
      band,
      attempts: acc.attempts,
      made: acc.made,
      makePct: makePctOf(acc.made, acc.attempts),
    };
  });

  const nowMs = typeof opts?.nowMs === 'number' && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const weekAgoMs = nowMs - 7 * ANALYTICS_DAY_MS;
  const twoWeeksAgoMs = nowMs - 14 * ANALYTICS_DAY_MS;
  let recentVol = 0;
  let prevVol = 0;
  for (const e of entries) {
    const ts = Number(e.ts);
    if (!Number.isFinite(ts)) continue;
    const vol = Math.max(0, numOrZero(e.actualWeightKg)) * Math.max(0, numOrZero(e.actualReps));
    if (ts >= weekAgoMs && ts <= nowMs) recentVol += vol;
    else if (ts >= twoWeeksAgoMs && ts < weekAgoMs) prevVol += vol;
  }
  const recent7dVolumeKg = round1(recentVol);
  const prev7dVolumeKg = round1(prevVol);
  const volumeDeltaPct =
    prev7dVolumeKg > 0 ? round1(((recent7dVolumeKg - prev7dVolumeKg) / prev7dVolumeKg) * 100) : null;

  const advisories: Array<{ id: string; text: string }> = [];
  for (const ex of byExercise) {
    if (ex.attempts >= 6 && ex.makePct != null && ex.makePct < 70) {
      advisories.push({
        id: `backoff_${ex.exerciseId}`,
        text: `«${ex.exerciseName}»: засчитано ${ex.makePct}% попыток — эвристика приложения (РКИ в ТА нет): рассмотрите разгрузку/снижение интенсивности и обсудите с тренером.`,
      });
    }
  }
  const topBand = byBand.find((b) => b.band === '>=90');
  if (topBand && topBand.attempts >= 4 && topBand.makePct != null && topBand.makePct < 60) {
    advisories.push({
      id: 'top_band',
      text: `В зоне ≥90% засчитано ${topBand.makePct}% (${topBand.made}/${topBand.attempts}) — эвристика приложения: проверьте восстановление/свежесть и обсудите с тренером.`,
    });
  }
  if (volumeDeltaPct != null && prev7dVolumeKg > 0 && volumeDeltaPct <= -30) {
    const drop = round1(Math.abs(volumeDeltaPct));
    advisories.push({
      id: 'volume_drop',
      text: `Объём за 7 д упал на ${drop}% к прошлой неделе — эвристика приложения: запланированная разгрузка или повод обсудить план с тренером.`,
    });
  }

  return {
    totalSets,
    madeSets,
    missedSets,
    makePct,
    byExercise,
    byBand,
    recent7dVolumeKg,
    prev7dVolumeKg,
    volumeDeltaPct,
    advisories,
    note: ANALYTICS_NOTE,
  };
}

/** Текстовая версия аналитики журнала (для копирования/отчёта). */
export function formatSessionAnalyticsText(
  plan: StrengthSportPlan | null | undefined,
  log: SSessionSetLog[],
  opts?: { nowMs?: number },
): string {
  const a = sessionLogAnalytics(plan, log, opts);
  const pctText = (p: number | null) => (p == null ? '—' : `${p}%`);
  const lines: string[] = [];
  lines.push(`Make/miss: сделано ${a.madeSets}/${a.totalSets} (${pctText(a.makePct)})`);
  if (a.byExercise.length) {
    lines.push('По упражнениям:');
    for (const ex of a.byExercise) {
      lines.push(`${ex.exerciseName}: ${ex.made}/${ex.attempts} (${pctText(ex.makePct)})`);
    }
  }
  const bands = a.byBand.filter((b) => b.attempts > 0);
  if (bands.length) {
    lines.push('По зонам %:');
    for (const b of bands) {
      lines.push(`Зона ${b.band}: ${b.made}/${b.attempts} (${pctText(b.makePct)})`);
    }
  }
  if (a.recent7dVolumeKg === 0 && a.prev7dVolumeKg === 0) {
    lines.push('Объём 7 д: нет данных');
  } else if (a.volumeDeltaPct == null) {
    lines.push(`Объём 7 д: ${a.recent7dVolumeKg} кг (Δ нет данных к прошлой неделе)`);
  } else {
    const sign = a.volumeDeltaPct > 0 ? '+' : '';
    lines.push(`Объём 7 д: ${a.recent7dVolumeKg} кг (Δ ${sign}${a.volumeDeltaPct}% к прошлой неделе)`);
  }
  for (const adv of a.advisories) lines.push(`! ${adv.text}`);
  lines.push(a.note);
  return lines.join('\n');
}

/**
 * Убирает последнюю по ts запись журнала (при равных ts — последнюю в массиве),
 * при необходимости только среди записей фильтра planId/week/day.
 * Входной массив не мутируется; если подходящих записей нет — removed=null.
 */
export function popLastSessionSetLog(
  log: SSessionSetLog[],
  filter?: { planId?: string; week?: number; day?: number },
): { log: SSessionSetLog[]; removed: SSessionSetLog | null } {
  const arr = Array.isArray(log) ? log : [];
  let bestIdx = -1;
  let bestTs = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const e = arr[i];
    if (!e || typeof e !== 'object') continue;
    if (filter) {
      if (filter.planId !== undefined && e.planId !== filter.planId) continue;
      if (filter.week !== undefined && Number(e.week) !== Number(filter.week)) continue;
      if (filter.day !== undefined && Number(e.day) !== Number(filter.day)) continue;
    }
    const ts = Number(e.ts);
    const safeTs = Number.isFinite(ts) ? ts : -Infinity;
    if (bestIdx === -1 || safeTs >= bestTs) {
      bestIdx = i;
      bestTs = safeTs;
    }
  }
  if (bestIdx === -1) return { log: [...arr], removed: null };
  const removed = arr[bestIdx];
  return { log: [...arr.slice(0, bestIdx), ...arr.slice(bestIdx + 1)], removed };
}
