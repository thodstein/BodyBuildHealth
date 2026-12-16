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

export function suggestNextWeight(
  exercise: StrengthSportExercise,
  setIndex: number,
  log: SSessionSetLog[],
  planId?: string,
): number {
  const workSets = exercise.workSets || [];
  const idx = Math.max(0, Math.trunc(numOrZero(setIndex)));
  const plannedRaw = workSets[idx]?.weight ?? exercise.weight;
  const planned = Number.isFinite(Number(plannedRaw)) ? Number(plannedRaw) : 0;
  const entries = (Array.isArray(log) ? log : []).filter(
    (e) => e && e.exerciseId === exercise.id && (planId ? e.planId === planId : true),
  );
  if (!entries.length) return planned;
  let last = entries[0];
  for (const e of entries) {
    if (numOrZero(e.ts) >= numOrZero(last.ts)) last = e;
  }
  if (last.made) return planned;
  const actual = Number(last.actualWeightKg);
  return Number.isFinite(actual) ? actual : planned;
}

function plannedSetsForExercise(ex: StrengthSportExercise): number {
  const wsLen = Array.isArray(ex.workSets) ? ex.workSets.length : 0;
  if (wsLen > 0) return wsLen;
  const sets = Math.round(numOrZero(ex.sets));
  return sets > 0 ? sets : 0;
}

function sessionPlannedSets(session: StrengthSportSession | null | undefined): number {
  if (!session) return 0;
  return (session.exercises || []).reduce((a, ex) => a + plannedSetsForExercise(ex), 0);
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
  const list = Array.isArray(log) ? log : [];
  const sessionLogs = list.filter(
    (e) => e && e.planId === plan?.id && Number(e.week) === weekNo && Number(e.day) === dayNo,
  );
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
    // Лучший e1RM того же упражнения по логам плана ДО текущей сессии (ts < min ts сессии).
    let prevBestKg: number | null = null;
    if (Number.isFinite(minTs)) {
      for (const e of list) {
        if (!e || e.planId !== plan?.id || e.exerciseId !== exerciseId) continue;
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

function collectPrHits(list: SSessionSetLog[], prevMap: Map<string, number | null>): PrHit[] {
  const hits: PrHit[] = [];
  for (const e of list) {
    const exId = String(e.exerciseId ?? '');
    const wkNum = Number(e.week);
    if (!exId || !Number.isFinite(wkNum)) continue;
    const wk = Math.trunc(wkNum);
    const before = prevMap.get(`${exId}|${wk}`);
    if (before === null || before === undefined) continue;
    const e1 = estimateE1RM(numOrZero(e.actualWeightKg), numOrZero(e.actualReps));
    if (e1 > before) {
      hits.push({
        week: wk,
        exerciseId: exId,
        exerciseName: String(e.exerciseName ?? '') || exId,
        e1rmKg: e1,
        prevBestKg: before,
      });
    }
  }
  return hits;
}

export function cycleReport(plan: StrengthSportPlan, log: SSessionSetLog[]): CycleReport {
  const list = (Array.isArray(log) ? log : []).filter((e) => e && e.planId === plan?.id);
  const prevMap = prevWeekMaxE1rmMap(list);
  const prHits = collectPrHits(list, prevMap);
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
    const weekLogs = list.filter((e) => Number(e.week) === weekNo);
    const loggedSets = weekLogs.length;
    const madeSets = weekLogs.filter((e) => e.made === true).length;
    const volumeKg = round1(weekLogs.reduce((a, e) => a + numOrZero(e.actualWeightKg) * numOrZero(e.actualReps), 0));
    const missedReps = weekLogs.reduce((a, e) => a + Math.max(0, numOrZero(e.missedReps)), 0);
    const madePct = loggedSets > 0 ? Math.round((madeSets / loggedSets) * 1000) / 10 : null;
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
  const list = (Array.isArray(log) ? log : []).filter((e) => e && e.planId === plan?.id);
  const prevMap = prevWeekMaxE1rmMap(list);
  const prHits = collectPrHits(list, prevMap);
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
  // Один PR на упражнение в неделю — лучший e1RM этой недели выше максимума более ранних недель.
  const prByWeekExercise = new Map<string, PrHit>();
  for (const h of prHits) {
    const key = `${h.week}|${h.exerciseId}`;
    const cur = prByWeekExercise.get(key);
    if (!cur || h.e1rmKg > cur.e1rmKg) prByWeekExercise.set(key, h);
  }
  if (!prByWeekExercise.size) {
    lines.push('— пока нет (нужны записи более ранних недель для сравнения)');
  } else {
    const sorted = Array.from(prByWeekExercise.values()).sort((a, b) => a.week - b.week || b.e1rmKg - a.e1rmKg);
    for (const h of sorted) {
      lines.push(
        `★ Неделя ${h.week} · ${h.exerciseName}: e1RM ${round1(h.e1rmKg)} кг (было ${round1(h.prevBestKg)} кг)`,
      );
    }
  }
  lines.push('');
  lines.push('e1RM — оценка Эпли (ориентир, не результат).');
  lines.push('Все данные локальны: хранятся только на этом устройстве.');
  return lines.join('\n');
}
