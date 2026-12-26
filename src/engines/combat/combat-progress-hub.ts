/**
 * combat-progress-hub.ts — P1-3: единый агрегатор «Прогресс» планировщика единоборств.
 *
 * ЗАЧЕМ. Динамика бойца жила в разных карточках: 1ПМ-журнал, вес и весогонка,
 * готовность, HRV, ACWR, «план vs факт». Здесь — чистый детерминированный слой
 * данных для экрана «Прогресс» (`cb-progress-hub.tsx`): только агрегация и
 * честные пустые состояния (null/[]), без выдуманных точек, порогов и прогнозов.
 *
 * ЧТО ИСПОЛЬЗУЕТСЯ (без дублирования арифметики):
 *  • adherence — `buildCombatPlanFact` + `combatPlanProgress` (план/факт по датам);
 *  • e1RM — журнал 1ПМ, Epley (`epley1RM`), имя упражнения из библиотеки;
 *  • вес — `buildWeightSeries` (тренд/ETA), `weighTrajectory`,
 *    `cutDeviation`/`cutWeightAdvice` из `combat-measurements.engine`;
 *  • готовность — `evaluateCombatReadiness` (чек-ин строго на сегодня);
 *  • HRV — `hrvFromHistory`/`hrvGrade`/`hrvEwma`/`lnRmssdReport` (без storage);
 *  • ACWR — `buildAcwrSeries` (7/28 по дневной нагрузке sRPE × минуты).
 *
 * ИНВАРИАНТЫ.
 *  • Функция чистая: системное время/RNG/localStorage не читаются, `today` и все
 *    ряды инжектируются. Без валидного `today` зависящие от даты сводки
 *    (adherence, чек-ин, совет по темпу, отклонение от плана) — null.
 *  • Один замер — ещё не тренд: `trend`/`changeKg`/`changePct` и темп сгонки
 *    остаются null, пока точек меньше двух (у советов — свои пороги движков).
 *  • HRV/ACWR — ориентир, не медицинский прогноз (подписи в note).
 */
import type { CombatPlan } from './combat.types';
import type { WorkoutSession } from '../workout-logger.engine';
import type { Combat1RmEntry } from './combat-1rm-journal';
import {
  normalizeWeighIns,
  weighTrajectory,
  cutDeviation,
  cutWeightAdvice,
  type WeighIn,
  type CutDeviation,
  type CutWeightAdvice,
} from './combat-measurements.engine';
import {
  evaluateCombatReadiness,
  normalizeCombatReadinessHistory,
  type CombatReadinessCheckin,
  type CombatReadinessHistoryEntry,
  type CombatReadinessLevel,
  type CombatReadinessVerdict,
} from './combat-readiness.engine';
import { combatPlanProgress, combatIsoUtcMs, type CombatPlanProgress } from './combat-plan-progress';
import { buildCombatPlanFact, type CombatPlanFact } from './combat-plan-fact.engine';
import { getCombatExerciseInfo } from './combat-exercise-library';
import { epley1RM } from '../e1rm';
import { buildAcwrSeries, buildWeightSeries, type AcwrPoint, type WeightPoint } from './combat-graphs';
import { hrvFromHistory, hrvGrade, hrvEwma, lnRmssdReport, type LnRmssdReport } from './combat-monitoring.engine';
import { isIsoDate, shiftIsoDate } from '../../core/local-date';

export interface CombatDailyLoad {
  date: string;
  load: number;
}

export interface CombatProgressInput {
  plan?: CombatPlan | null;
  sessions?: WorkoutSession[];
  oneRm?: Combat1RmEntry[];
  weighIns?: WeighIn[];
  /** Чек-ин готовности (обычно `readCombatReadiness()` — только на сегодня). */
  readiness?: CombatReadinessCheckin | null;
  /** История чек-инов (журнал прошлых дней; из storage её читает вызывающий). */
  readinessHistory?: CombatReadinessHistoryEntry[] | null;
  hrvHistory?: number[];
  dailyLoads?: CombatDailyLoad[];
  /** Локальная дата «сегодня» (YYYY-MM-DD), инжектируется снаружи. */
  today?: string | null;
}

export interface CombatE1RmPoint {
  date: string;
  e1rm: number;
}

export type CombatE1RmTrend = 'up' | 'down' | 'flat';

export interface CombatE1RmExercise {
  exerciseId: string;
  name: string;
  bestE1rm: number;
  bestDate: string;
  bestWeightKg: number;
  bestReps: number;
  latestE1rm: number;
  latestDate: string;
  latestWeightKg: number;
  latestReps: number;
  series: CombatE1RmPoint[];
  pointsCount: number;
  /** null — один замер, тренда ещё нет. */
  trend: CombatE1RmTrend | null;
  changeKg: number | null;
  changePct: number | null;
}

export interface CombatE1RmSummary {
  exercises: CombatE1RmExercise[];
  totalEntries: number;
  note: string;
}

export interface CombatWeightProgress {
  points: WeightPoint[];
  count: number;
  firstKg: number | null;
  firstDate: string | null;
  latestKg: number | null;
  latestDate: string | null;
  targetKg: number | null;
  trendKgPerWeek: number | null;
  etaToTargetDays: number | null;
  note: string;
  /** Темп сгона из `weighTrajectory`: положительный = вес идёт вниз. */
  cutRateKgPerWeek: number | null;
  cutLevel: 'cutting' | 'holding' | 'gaining' | null;
  cutDays: number | null;
  advice: CutWeightAdvice | null;
  deviation: CutDeviation | null;
}

export interface CombatReadinessSummary {
  active: boolean;
  checkin: CombatReadinessCheckin | null;
  verdict: CombatReadinessVerdict | null;
  /** Чек-ин был передан, но не на сегодняшнюю дату (вчерашний не действует). */
  stale: boolean;
  note: string;
  /** История чек-инов: точки по датам, среднее за 7 дней и тренд (ориентир, не оценка). */
  history: {
    points: Array<{ date: string; score: number; level: CombatReadinessLevel }>;
    count: number;
    average7d: number | null;
    trend: 'up' | 'down' | 'flat' | null;
    note: string;
  };
}

export interface CombatHrvSummary {
  /** Валидные замеры (10–250 мс). */
  readings: number;
  last: number | null;
  mean: number | null;
  sd: number | null;
  ewma: number | null;
  grade: 'optimal' | 'caution' | 'dangerous' | null;
  /** ≥7 валидных замеров — база для оценок есть. */
  hasTrend: boolean;
  note: string;
  lnRmssd: LnRmssdReport | null;
}

export interface CombatAcwrSummary {
  points: AcwrPoint[];
  count: number;
  latest: AcwrPoint | null;
  /** Различные дни с ненулевой нагрузкой. */
  loadDays: number;
  note: string;
}

export interface CombatProgressHub {
  today: string | null;
  hasAnyData: boolean;
  /** null — плана нет или не передана валидная дата «сегодня». */
  planFact: CombatPlanFact | null;
  planProgress: CombatPlanProgress | null;
  e1rm: CombatE1RmSummary;
  weight: CombatWeightProgress;
  readiness: CombatReadinessSummary;
  hrv: CombatHrvSummary;
  acwr: CombatAcwrSummary;
}

/**
 * Дневные AU из записей дневника: канон sRPE × минуты (или готовое поле `load`).
 * Запись без нагрузки не даёт нулевой день — она просто не считается; битые даты
 * и неположительные значения отбрасываются. Чистая функция, порядок по дате.
 */
export function aggregateCombatDailyLoads(rows: unknown[]): CombatDailyLoad[] {
  const byDate = new Map<string, number>();
  for (const raw of Array.isArray(rows) ? rows : []) {
    const e = raw as any;
    const date = String(e?.date ?? '').slice(0, 10);
    if (!isIsoDate(date)) continue;
    const load = Number(e?.load);
    const rpe = Number(e?.sRPE ?? e?.rpe);
    const dur = Number(e?.durationMin);
    const au =
      Number.isFinite(load) && load > 0
        ? load
        : Number.isFinite(rpe) && rpe > 0 && Number.isFinite(dur) && dur > 0
          ? rpe * dur
          : 0;
    if (au > 0) byDate.set(date, (byDate.get(date) ?? 0) + au);
  }
  return [...byDate.entries()]
    .map(([date, load]) => ({ date, load }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

interface CleanOneRm {
  date: string;
  exerciseId: string;
  weightKg: number;
  reps: number;
  e1rm: number;
}

function cleanOneRmEntry(raw: Combat1RmEntry): CleanOneRm | null {
  if (!raw || typeof raw !== 'object') return null;
  const date = typeof raw.date === 'string' ? raw.date : '';
  if (!isIsoDate(date)) return null;
  const exerciseId = String(raw.exerciseId ?? '')
    .trim()
    .toLowerCase();
  if (!exerciseId) return null;
  const weightKg = Number(raw.weightKg);
  const reps = Number(raw.reps);
  if (!Number.isFinite(weightKg) || weightKg < 1 || weightKg > 500) return null;
  if (!Number.isFinite(reps) || reps < 1 || reps > 30) return null;
  const e1rm = epley1RM(weightKg, reps);
  if (!(e1rm > 0)) return null;
  return { date, exerciseId, weightKg, reps, e1rm };
}

function exerciseName(exerciseId: string): string {
  try {
    const name = getCombatExerciseInfo(exerciseId)?.name;
    return typeof name === 'string' && name.trim() ? name.trim() : exerciseId;
  } catch {
    return exerciseId;
  }
}

function buildE1RmSummary(entries: Combat1RmEntry[] | undefined): CombatE1RmSummary {
  const clean: CleanOneRm[] = [];
  for (const raw of Array.isArray(entries) ? entries : []) {
    const e = cleanOneRmEntry(raw);
    if (e) clean.push(e);
  }
  const byExercise = new Map<string, CleanOneRm[]>();
  for (const e of clean) {
    const list = byExercise.get(e.exerciseId);
    if (list) list.push(e);
    else byExercise.set(e.exerciseId, [e]);
  }
  const exercises: CombatE1RmExercise[] = [];
  for (const [exerciseId, list] of byExercise) {
    list.sort((a, b) => (a.date === b.date ? a.e1rm - b.e1rm : a.date < b.date ? -1 : 1));
    // Одна запись на дату ожидается из журнала; внешние дубли схлопываем
    // детерминированно в лучший e1RM за день.
    const series: CleanOneRm[] = [];
    for (const e of list) {
      const prev = series[series.length - 1];
      if (prev && prev.date === e.date) series[series.length - 1] = e;
      else series.push(e);
    }
    let best = series[0];
    for (const e of series) if (e.e1rm > best.e1rm) best = e;
    const first = series[0];
    const latest = series[series.length - 1];
    const pointsCount = series.length;
    const delta = pointsCount >= 2 ? latest.e1rm - first.e1rm : null;
    const trend: CombatE1RmTrend | null = delta === null ? null : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
    const changePct = delta !== null && first.e1rm > 0 ? Math.round((delta / first.e1rm) * 1000) / 10 : null;
    exercises.push({
      exerciseId,
      name: exerciseName(exerciseId),
      bestE1rm: best.e1rm,
      bestDate: best.date,
      bestWeightKg: best.weightKg,
      bestReps: best.reps,
      latestE1rm: latest.e1rm,
      latestDate: latest.date,
      latestWeightKg: latest.weightKg,
      latestReps: latest.reps,
      series: series.map((p) => ({ date: p.date, e1rm: p.e1rm })),
      pointsCount,
      trend,
      changeKg: delta,
      changePct,
    });
  }
  exercises.sort((a, b) => {
    if (b.bestE1rm !== a.bestE1rm) return b.bestE1rm - a.bestE1rm;
    return a.exerciseId < b.exerciseId ? -1 : a.exerciseId > b.exerciseId ? 1 : 0;
  });
  const totalEntries = clean.length;
  return {
    exercises,
    totalEntries,
    note: totalEntries
      ? 'Лучший расчётный 1ПМ по журналу (Epley), без нормативов.'
      : 'Пока нет записей 1ПМ — журнал заполняется из тестовой недели или вручную.',
  };
}

function finitePositive(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function buildWeightProgress(input: {
  weighIns: WeighIn[] | undefined;
  plan: CombatPlan | null;
  planProgress: CombatPlanProgress | null;
  today: string | null;
}): CombatWeightProgress {
  const rows = normalizeWeighIns(Array.isArray(input.weighIns) ? input.weighIns : []);
  const snap: any = input.plan?.inputSnapshot || {};
  const protocol = snap?.weightCutProtocol || null;
  const limit = finitePositive(snap?.weightClassLimitKg);
  const protoTarget = finitePositive(protocol?.targetWeightKg);
  const targetKg = limit !== null && limit > 30 ? limit : protoTarget;
  const startKg = finitePositive(snap?.bodyweightKg ?? snap?.bodyweight ?? protocol?.startWeightKg);
  const weeksRaw = Number(snap?.weeks ?? protocol?.weeksOut);
  const weeks = Number.isFinite(weeksRaw) && weeksRaw > 0 ? Math.round(weeksRaw) : null;

  const series = buildWeightSeries(
    rows.map((r) => ({ date: r.date, kg: r.weightKg })),
    { targetKg },
  );
  const traj = weighTrajectory(rows);
  const points = series.points;
  const first = points.length ? points[0] : null;
  const latest = points.length ? points[points.length - 1] : null;

  // Фаза для совета по темпу — как в замерах лагеря: от дней до боя, не от Date.now.
  const dFight = input.planProgress?.daysToFight ?? null;
  const phase: 'prep' | 'taper' | 'fight_week' | null =
    dFight === null || dFight < 0 ? null : dFight <= 7 ? 'fight_week' : dFight <= 21 ? 'taper' : 'prep';
  const sex = snap?.sex === 'male' || snap?.sex === 'female' ? snap.sex : undefined;

  // Сегодня инжектировано и валидно — тогда советы/отклонение детерминированы.
  // Без валидного today эти движки ушли бы в системные часы, поэтому null.
  const advice = input.today && rows.length > 0 ? cutWeightAdvice(rows, { today: input.today, sex, phase }) : null;
  const deviation =
    input.today && rows.length > 0 ? cutDeviation(rows, { startKg, targetKg, weeks, today: input.today }) : null;

  return {
    points,
    count: points.length,
    firstKg: first ? first.kg : null,
    firstDate: first ? first.date : null,
    latestKg: latest ? latest.kg : null,
    latestDate: latest ? latest.date : null,
    targetKg,
    trendKgPerWeek: series.trendKgPerWeek,
    etaToTargetDays: series.etaToTargetDays,
    note: series.note,
    cutRateKgPerWeek: traj ? traj.perWeek : null,
    cutLevel: traj ? traj.level : null,
    cutDays: traj ? traj.days : null,
    advice,
    deviation,
  };
}

type CombatReadinessTrend = 'up' | 'down' | 'flat';
type CombatReadinessHistoryPoint = { date: string; score: number; level: CombatReadinessLevel };

function buildReadinessHistory(input: {
  entries: CombatReadinessHistoryEntry[] | null | undefined;
  today: string | null;
}): CombatReadinessSummary['history'] {
  // Та же очистка, что у storage-лоадера (единый нормализатор движка):
  // валидная дата/балл 0..100/зона, дубли дат — последняя, порядок, хвост ≤ CAP.
  const points: CombatReadinessHistoryPoint[] = normalizeCombatReadinessHistory(input.entries);
  const count = points.length;
  let average7d: number | null = null;
  if (input.today && isIsoDate(input.today)) {
    // Окно [today-6 .. today] включительно; пустое окно → null (не выдумываем 0).
    const from = shiftIsoDate(input.today, -6);
    const windowScores = points.filter((p) => p.date >= from && p.date <= input.today!).map((p) => p.score);
    if (windowScores.length > 0) {
      const sum = windowScores.reduce((acc, v) => acc + v, 0);
      average7d = Math.round((sum / windowScores.length) * 10) / 10;
    }
  }
  let trend: CombatReadinessTrend | null = null;
  if (count >= 2) {
    const first = points[0].score;
    const latest = points[count - 1].score;
    trend = latest > first ? 'up' : latest < first ? 'down' : 'flat';
  }
  const note =
    count === 0
      ? 'История чек-инов пока пуста — она заполняется при сохранении чек-ина.'
      : count === 1
        ? '1 чек-ин в истории — тренд появится со второго.'
        : average7d == null
          ? !input.today || !isIsoDate(input.today)
            ? 'Дата «сегодня» не передана — среднее за 7 дней не рассчитано; показан тренд по всей истории.'
            : 'За последние 7 дней чек-инов нет — показан тренд по всей истории.'
          : 'Среднее за 7 дней и тренд — по вашим чек-инам; ориентир, не медицинская оценка.';
  return { points, count, average7d, trend, note };
}

function buildReadinessSummary(input: {
  readiness: CombatReadinessCheckin | null | undefined;
  readinessHistory?: CombatReadinessHistoryEntry[] | null;
  today: string | null;
}): CombatReadinessSummary {
  const history = buildReadinessHistory({ entries: input.readinessHistory, today: input.today });
  const raw = input.readiness;
  if (!raw || typeof raw !== 'object') {
    return {
      active: false,
      checkin: null,
      verdict: null,
      stale: false,
      note: 'Чек-ина на сегодня нет — вчерашний не действует.',
      history,
    };
  }
  if (!input.today) {
    return {
      active: false,
      checkin: null,
      verdict: null,
      stale: false,
      note: 'Дата «сегодня» не передана — чек-ин не привязан ко дню.',
      history,
    };
  }
  const numsOk =
    typeof raw.sleepHours === 'number' &&
    Number.isFinite(raw.sleepHours) &&
    typeof raw.soreness010 === 'number' &&
    Number.isFinite(raw.soreness010) &&
    typeof raw.energy010 === 'number' &&
    Number.isFinite(raw.energy010) &&
    typeof raw.stress010 === 'number' &&
    Number.isFinite(raw.stress010);
  if (!numsOk || raw.date !== input.today) {
    return {
      active: false,
      checkin: null,
      verdict: null,
      stale: true,
      note: 'Чек-ин не на сегодня — вчерашний не действует.',
      history,
    };
  }
  const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
  const checkin: CombatReadinessCheckin = {
    date: input.today,
    sleepHours: clamp(raw.sleepHours, 0, 14),
    soreness010: clamp(raw.soreness010, 0, 10),
    energy010: clamp(raw.energy010, 0, 10),
    stress010: clamp(raw.stress010, 0, 10),
  };
  const verdict = evaluateCombatReadiness(checkin);
  return { active: true, checkin, verdict, stale: false, note: verdict.summary, history };
}

function buildHrvSummary(history: number[] | undefined): CombatHrvSummary {
  const valid = (Array.isArray(history) ? history : []).filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 10 && v < 250,
  );
  const readings = valid.length;
  const h = hrvFromHistory(valid);
  const ewma = hrvEwma(valid);
  const grade = h ? hrvGrade(h.last, h.mean, h.sd) : null;
  const lnRmssd = readings >= 21 ? lnRmssdReport(valid) : null;
  let note: string;
  if (readings === 0) note = 'HRV-замеров нет — добавьте утренние замеры RMSSD.';
  else if (!h || !grade) note = `Мало данных для HRV-тренда: ${readings} из 7 замеров.`;
  else note = `${grade.note}. Ориентир, не медицинский прогноз.`;
  return {
    readings,
    last: h ? h.last : readings ? valid[readings - 1] : null,
    mean: h ? Math.round(h.mean) : null,
    sd: h ? Math.round(h.sd) : null,
    ewma,
    grade: grade ? grade.grade : null,
    hasTrend: !!h,
    note,
    lnRmssd,
  };
}

function buildAcwrSummary(dailyLoads: CombatDailyLoad[] | undefined): CombatAcwrSummary {
  const rows = (Array.isArray(dailyLoads) ? dailyLoads : []).filter(
    (r) => r && isIsoDate(r.date) && Number.isFinite(Number(r.load)) && Number(r.load) > 0,
  );
  const points = buildAcwrSeries(rows);
  const loadDays = new Set(rows.map((r) => r.date)).size;
  const latest = points.length ? points[points.length - 1] : null;
  let note: string;
  if (latest) {
    note = 'ACWR 7/28 по дневной нагрузке sRPE × минуты — ориентир, не прогноз травмы.';
  } else if (loadDays === 0) {
    note = 'Пока нет данных нагрузки (sRPE × минуты) для ACWR.';
  } else {
    const ms = rows
      .map((r) => combatIsoUtcMs(r.date))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    const spanDays = ms.length ? Math.round((ms[ms.length - 1] - ms[0]) / 86400000) + 1 : 0;
    note =
      spanDays < 28
        ? `Для базы ACWR нужно ≥28 календарных дней нагрузки (сейчас ${spanDays} дн.).`
        : 'Недостаточно нагрузки в 28-дневном окне для базы ACWR.';
  }
  return { points, count: points.length, latest, loadDays, note };
}

/** Собрать детерминированную сводку «Прогресс» из инжектированных рядов. */
export function buildCombatProgressHub(input: CombatProgressInput = {}): CombatProgressHub {
  const today = isIsoDate(input?.today) ? String(input.today) : null;
  const plan = input?.plan && typeof input.plan === 'object' ? input.plan : null;
  const sessions = Array.isArray(input?.sessions) ? input.sessions : [];

  const planProgress = plan ? combatPlanProgress(plan, today) : null;
  const planFact = plan && today ? buildCombatPlanFact({ plan, sessions, today }) : null;
  const e1rm = buildE1RmSummary(input?.oneRm);
  const weight = buildWeightProgress({ weighIns: input?.weighIns, plan, planProgress, today });
  const readiness = buildReadinessSummary({
    readiness: input?.readiness,
    readinessHistory: input?.readinessHistory,
    today,
  });
  const hrv = buildHrvSummary(input?.hrvHistory);
  const acwr = buildAcwrSummary(input?.dailyLoads);

  const hasAnyData = !!(
    plan ||
    sessions.length > 0 ||
    e1rm.exercises.length > 0 ||
    weight.count > 0 ||
    readiness.active ||
    readiness.history.count > 0 ||
    hrv.readings > 0 ||
    acwr.loadDays > 0
  );

  return {
    today,
    hasAnyData,
    planFact,
    planProgress,
    e1rm,
    weight,
    readiness,
    hrv,
    acwr,
  };
}
