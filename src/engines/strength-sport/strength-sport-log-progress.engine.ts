/**
 * strength-sport-log-progress.engine.ts — прогресс по журналу сессий ТА/стронга (волна 8).
 *
 * Чистый движок (без DOM/storage): переиспользует существующие sessionLogAnalytics,
 * cycleReport, sessionSummary и estimateE1RM (формула Эпли). Никаких новых порогов,
 * формул и PMID: advisories/PR/объёмы — ровно из существующих движков.
 * Данные только из локального журнала he_ss_session_log_v1; e1RM — ориентир, не результат.
 *
 * Модель лога v3 (волна 20): skipped закрывает слот (doneSets/loggedSets/weeks[].skippedSets/
 * totals.skippedSets/lifts[].skipped), но не является попыткой — не входит в attempts/made/
 * makePct/e1RM/вес/тоннаж/adherence/PR; occurrence различает дубли exerciseId в слотах.
 * Старые записи без skipped/occurrence считаются как раньше.
 *
 * Модель лога v4 (волна 21, F-5): event-unit записи (actualDistanceM/actualTimeSec > 0,
 * isEventUnitLog) — полноценные попытки (attempts/made/makePct/adherence/skipped), но
 * исключены из силовых метрик: e1RM/лучший вес/сделанный тоннаж в lifts/byWeek/weeks/totals,
 * e1RM-PR; плановый тоннаж event-упражнений (workSets с distanceM/timeCapS) в этом отчёте
 * также 0 (plannedStrengthTonnageForExercise). Недельный план/факт тоннаж пересчитан по
 * силовым попыткам в buildLogProgress; buildWeekProgress (plan-history) остаётся общим
 * (follow-up: вне разрешённых файлов волны 21b). Ивенты в своих единицах — eventRecords/
 * eventPrEvents (strength-sport-event-units.engine).
 */

import type { StrengthSportPlan } from './strength-sport.types';
import {
  buildWeekProgress,
  canonicalPlanLogs,
  isSkippedLog,
  plannedSetsForExerciseSS,
  uniquePlanLogsByWeek,
  type SSWeekProgress,
} from './strength-sport-plan-history.engine';
import {
  cyclePrEvents,
  cycleReport,
  estimateE1RM,
  sessionLogAnalytics,
  sessionSummary,
  type CyclePrEvent,
  type CycleReport,
  type SSessionSetLog,
  type SessionAnalyticsBand,
  type SessionAnalyticsExercise,
  type SessionLogAnalytics,
} from './strength-sport-session-runner.engine';
import {
  buildEventUnitPrEvents,
  buildEventUnitRecords,
  formatEventUnitPrText,
  formatEventUnitRecordText,
  isEventUnitLog,
  plannedStrengthTonnageForExercise,
  type EventUnitPrEvent,
  type EventUnitRecord,
} from './strength-sport-event-units.engine';

export type { CyclePrEvent };

export interface LogLiftWeekProgress {
  week: number;
  /** Число попыток лифта за неделю: уникальные канонические сеты без skipped (дедуп как в buildWeekProgress). */
  attempts: number;
  /** Сколько из попыток сделано (made === true). */
  made: number;
  /** Пропущенные слоты лифта за неделю (skipped: true): закрывают слот, но не попытка/тоннаж/e1RM. */
  skipped: number;
  /** Максимальный e1RM по попыткам лифта за неделю (оценка Эпли; 0 — нет валидных данных). */
  bestE1rmKg: number;
  /** Максимальный фактический вес по попыткам лифта за неделю, кг (0 — нет данных). */
  bestWeightKg: number;
  /** Плановое число сетов упражнения в этой неделе плана (workSets.length, иначе sets); 0 — недели/упражнения нет в плане. */
  plannedSets: number;
  /** Плановый тоннаж упражнения за неделю плана, кг (валидные workSets weight>0, reps>0; legacy-фолбэк sets*reps*weight; round1). */
  plannedTonnageKg: number;
  /** Фактический тоннаж по попыткам лифта за неделю, кг (round1). */
  doneTonnageKg: number;
  /** Adherence = попытки (attempts, без skipped) / плановые сеты, % (0..100, round1); null — плановых сетов нет. */
  adherencePct: number | null;
}

export interface LogLiftProgress extends SessionAnalyticsExercise {
  /** Максимальный e1RM по попыткам логов плана (оценка Эпли; 0 — нет валидных данных). */
  bestE1rmKg: number;
  /** Максимальный фактический вес, кг (0 — нет данных). */
  bestWeightKg: number;
  /** Плановое число сетов упражнения по ВСЕМ неделям плана (включая недели без факта; workSets.length, иначе sets). */
  plannedSets: number;
  /** Плановый тоннаж упражнения по всем неделям плана, кг (round1; валидные workSets, legacy-фолбэк sets*reps*weight). */
  plannedTonnageKg: number;
  /** Фактический тоннаж по попыткам лифта (валидные week>=1, day>=1), кг (round1). */
  doneTonnageKg: number;
  /** Adherence = попытки (attempts, без skipped) / плановые сеты по всему плану, % (0..100, round1); null — плана нет. */
  adherencePct: number | null;
  /** Пропущенные слоты лифта (skipped: true) по всем неделям: не попытки, но закрытые слоты. */
  skipped: number;
  /**
   * Недельная динамика лифта: только недели, где у лифта есть уникальные логи (включая skipped).
   * План-недели без факта в byWeek не добавляются, но входят в итоговые planned* тоталы.
   * Плановое упражнение без единого лога присутствует в lifts с attempts:0 / byWeek:[].
   */
  byWeek: LogLiftWeekProgress[];
}

export interface LogWeekProgress extends SSWeekProgress {
  /** Максимальный e1RM по логам плана этой недели (оценка Эпли; 0 — нет валидных данных). */
  bestE1rmKg: number;
  /** Максимальный фактический вес по логам плана этой недели, кг (0 — нет данных). */
  bestWeightKg: number;
}

export interface LogProgressTotals {
  plannedSets: number;
  /** Закрытые слоты (включая skipped). */
  doneSets: number;
  /** Пропущенные слоты (skipped: true) — не попытки. */
  skippedSets: number;
  madeSets: number;
  /** doneSets/plannedSets, % (закрытые слоты, включая skipped). */
  donePct: number;
  /** madeSets / попытки (doneSets − skippedSets), %. */
  madePct: number;
  tonnagePlannedKg: number;
  tonnageDoneKg: number;
}

export interface LogSessionProgress {
  week: number;
  day: number;
  date: string;
  sessionTag: string;
  plannedSets: number;
  /** Закрытые слоты сессии (включая skipped). */
  loggedSets: number;
  madeSets: number;
  missedSets: number;
  /** Пропущенные слоты (skipped: true) — не попытки. */
  skippedSets: number;
  madePct: number | null;
  completionPct: number;
  volumeKg: number;
}

export interface LogProgressReport {
  planId: string;
  hasLogs: boolean;
  analytics: SessionLogAnalytics;
  cycle: CycleReport;
  lifts: LogLiftProgress[];
  bands: SessionAnalyticsBand[];
  sessions: LogSessionProgress[];
  weeks: LogWeekProgress[];
  totals: LogProgressTotals;
  totalPrs: number;
  prEvents: CyclePrEvent[];
  /** F-5: лучшие результаты ивентов (дистанция/время/вес снаряда) по event-записям плана. */
  eventRecords: EventUnitRecord[];
  /** F-5: PR-события ивентов (хронологически; строгие улучшения к прошлому лучшему). */
  eventPrEvents: EventUnitPrEvent[];
  warnings: string[];
  note: string;
}

export interface LogProgressOptions {
  nowMs?: number;
  sessionLimit?: number;
}

const DEFAULT_SESSION_LIMIT = 8;

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function isObj(x: unknown): x is Record<string, any> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Конечное число или null (null/undefined/''/boolean/NaN/Infinity → null). */
function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Целое положительное число (week/day >= 1) или null. */
function positiveInt(v: unknown): number | null {
  const n = finiteNum(v);
  return n !== null && Number.isInteger(n) && n >= 1 ? n : null;
}

/** Adherence % (0..100, round1) или null, если плановых сетов нет (стиль round1 как makePct). */
function adherencePctOf(doneSets: number, plannedSets: number): number | null {
  if (!(plannedSets > 0)) return null;
  return Math.min(100, Math.max(0, round1((doneSets / plannedSets) * 100)));
}

/**
 * Сводка прогресса по журналу плана. plan == null → null.
 * Логи фильтруются по planId внутри существующих движков; вход не мутируется.
 */
export function buildLogProgress(
  plan: StrengthSportPlan | null | undefined,
  logs?: SSessionSetLog[] | null,
  opts: LogProgressOptions = {},
): LogProgressReport | null {
  if (!plan || !isObj(plan)) return null;
  const list = Array.isArray(logs) ? logs.filter((l) => isObj(l)) : [];
  const analytics = sessionLogAnalytics(plan, list, { nowMs: opts.nowMs });
  const cycle = cycleReport(plan, list);
  // Единая каноническая политика (canonicalPlanLogs): дедуп слотов/дублей до расчётов.
  const planLogs = canonicalPlanLogs(plan, list);
  const uniqByWeek = uniquePlanLogsByWeek(plan, list);

  // Лифты и их недельная динамика — по УНИКАЛЬНЫМ сетам (тот же дедуп uniquePlanLogsByWeek,
  // что в buildWeekProgress): дубли не завышают попытки/e1RM/вес. Аналитика
  // (report.analytics) и цикл (report.cycle) считаются по той же канонической политике.
  const planWeekOrder = new Map<number, number>();
  for (const wk of Array.isArray(plan.weeksData) ? plan.weeksData : []) {
    const weekNo = positiveInt(wk?.week);
    if (weekNo !== null && !planWeekOrder.has(weekNo)) planWeekOrder.set(weekNo, planWeekOrder.size);
  }
  const weekOrderOf = (weekNo: number): number => planWeekOrder.get(weekNo) ?? Number.MAX_SAFE_INTEGER;

  // План по лифту (exerciseId) из plan.weeksData: единая политика planned sets/тоннажа
  // (plannedSetsForExerciseSS/plannedTonnageForExerciseSS — как в recomputeWeekTotals
  // и buildWeekProgress). Только недели плана (целые >= 1), включая недели без факта —
  // они входят в итоговые planned* тоталы.
  interface PlanLiftWeekAgg {
    plannedSets: number;
    plannedTonnage: number;
  }
  const planLiftAgg = new Map<
    string,
    { name: string; plannedSets: number; plannedTonnage: number; weeks: Map<number, PlanLiftWeekAgg> }
  >();
  // F-5: плановый силовой тоннаж по неделям (event-упражнения с distanceM/timeCapS → 0;
  // пересчёт недель/тоталов в этом отчёте согласован с плановым тоннажем лифтов).
  const planWeekStrengthTonnage = new Map<number, number>();
  for (const wk of Array.isArray(plan.weeksData) ? plan.weeksData : []) {
    const weekNo = positiveInt((wk as any)?.week);
    if (weekNo === null) continue;
    for (const sess of Array.isArray(wk?.sessions) ? wk.sessions : []) {
      for (const ex of Array.isArray(sess?.exercises) ? sess.exercises : []) {
        const exId = String((ex as any)?.id ?? '');
        if (!exId) continue;
        const plannedSets = plannedSetsForExerciseSS(ex);
        // Event-сеты (дистанция/время) не смешиваются с силовым тоннажем.
        const plannedTonnage = plannedStrengthTonnageForExercise(ex);
        planWeekStrengthTonnage.set(weekNo, (planWeekStrengthTonnage.get(weekNo) ?? 0) + plannedTonnage);
        let row = planLiftAgg.get(exId);
        if (!row) {
          row = { name: '', plannedSets: 0, plannedTonnage: 0, weeks: new Map() };
          planLiftAgg.set(exId, row);
        }
        if (!row.name) {
          const name = String((ex as any)?.name ?? '').trim();
          if (name) row.name = name;
        }
        let wkRow = row.weeks.get(weekNo);
        if (!wkRow) {
          wkRow = { plannedSets: 0, plannedTonnage: 0 };
          row.weeks.set(weekNo, wkRow);
        }
        row.plannedSets += plannedSets;
        row.plannedTonnage += plannedTonnage;
        wkRow.plannedSets += plannedSets;
        wkRow.plannedTonnage += plannedTonnage;
      }
    }
  }

  const exAgg = new Map<
    string,
    {
      name: string;
      made: number;
      skipped: number;
      e1rm: number;
      weight: number;
      tonnage: number;
      weeks: Map<number, Array<Partial<SSessionSetLog>>>;
    }
  >();
  for (const [weekNo, weekLogs] of uniqByWeek) {
    // Валидные недели — только целые >= 1 (0/NaN/дробные не попадают в лифты/byWeek).
    if (!Number.isInteger(weekNo) || weekNo < 1) continue;
    for (const l of weekLogs) {
      // Невалидный день (0/NaN/дробный) — не факт валидной сессии (тот же фильтр, что в sessions).
      if (positiveInt(l.day) === null) continue;
      const exId = String(l.exerciseId ?? '');
      if (!exId) continue;
      let row = exAgg.get(exId);
      if (!row) {
        row = { name: '', made: 0, skipped: 0, e1rm: 0, weight: 0, tonnage: 0, weeks: new Map() };
        exAgg.set(exId, row);
      }
      const name = String(l.exerciseName ?? '').trim();
      if (name) row.name = name;
      // Политика skipped: пропуск закрывает слот (попадает в недельную динамику/счётчик skipped),
      // но не попытка — не входит в made/e1RM/вес/тоннаж/attempts/adherence.
      if (isSkippedLog(l as { skipped?: unknown })) {
        row.skipped += 1;
      } else {
        if (l.made === true) row.made += 1;
        // F-5: event-сеты (дистанция/время) — попытки/made, но не e1RM/вес/тоннаж.
        if (!isEventUnitLog(l)) {
          const w = num(l.actualWeightKg);
          const r = num(l.actualReps);
          const e1 = estimateE1RM(w, r);
          if (Number.isFinite(e1) && e1 > row.e1rm) row.e1rm = e1;
          if (w > row.weight) row.weight = w;
          const fw = finiteNum(l.actualWeightKg);
          const fr = finiteNum(l.actualReps);
          if (fw !== null && fr !== null) row.tonnage += fw * fr;
        }
      }
      const arr = row.weeks.get(weekNo);
      if (arr) arr.push(l);
      else row.weeks.set(weekNo, [l]);
    }
  }
  const loggedLifts: LogLiftProgress[] = Array.from(exAgg.entries()).map(([exerciseId, row]) => {
    const planRow = planLiftAgg.get(exerciseId);
    const weekNos = Array.from(row.weeks.keys()).sort((a, b) => weekOrderOf(a) - weekOrderOf(b) || a - b);
    let exAttempts = 0;
    const byWeek: LogLiftWeekProgress[] = weekNos.map((weekNo) => {
      const weekLogs = row.weeks.get(weekNo) ?? [];
      const planWeek = planRow?.weeks.get(weekNo);
      const plannedSets = planWeek?.plannedSets ?? 0;
      const plannedTonnage = planWeek?.plannedTonnage ?? 0;
      let madeW = 0;
      let skippedW = 0;
      let bestE1rm = 0;
      let bestWeight = 0;
      let doneTonnage = 0;
      for (const l of weekLogs) {
        if (isSkippedLog(l as { skipped?: unknown })) {
          skippedW += 1;
          continue;
        }
        if (l.made === true) madeW += 1;
        // F-5: event-сеты — попытки, но не e1RM/вес/тоннаж.
        if (!isEventUnitLog(l)) {
          const weight = num(l.actualWeightKg);
          const reps = num(l.actualReps);
          const e1 = estimateE1RM(weight, reps);
          if (Number.isFinite(e1) && e1 > bestE1rm) bestE1rm = e1;
          if (weight > bestWeight) bestWeight = weight;
          const fw = finiteNum(l.actualWeightKg);
          const fr = finiteNum(l.actualReps);
          if (fw !== null && fr !== null) doneTonnage += fw * fr;
        }
      }
      const attemptsW = weekLogs.length - skippedW;
      exAttempts += attemptsW;
      return {
        week: weekNo,
        attempts: attemptsW,
        made: madeW,
        skipped: skippedW,
        bestE1rmKg: round1(bestE1rm),
        bestWeightKg: round1(bestWeight),
        plannedSets,
        plannedTonnageKg: round1(plannedTonnage),
        doneTonnageKg: round1(doneTonnage),
        adherencePct: adherencePctOf(attemptsW, plannedSets),
      };
    });
    const plannedSetsTotal = planRow?.plannedSets ?? 0;
    return {
      exerciseId,
      exerciseName: row.name || exerciseId,
      attempts: exAttempts,
      made: row.made,
      makePct: exAttempts > 0 ? Math.round((row.made / exAttempts) * 1000) / 10 : null,
      bestE1rmKg: round1(row.e1rm),
      bestWeightKg: round1(row.weight),
      plannedSets: plannedSetsTotal,
      plannedTonnageKg: round1(planRow?.plannedTonnage ?? 0),
      doneTonnageKg: round1(row.tonnage),
      adherencePct: adherencePctOf(exAttempts, plannedSetsTotal),
      skipped: row.skipped,
      byWeek,
    };
  });
  // P2-4: плановые упражнения без единого лога не должны исчезать из adherence —
  // добавляем их с нулевым фактом (byWeek пуст: недельная динамика только по логам).
  const zeroLifts: LogLiftProgress[] = Array.from(planLiftAgg.entries())
    .filter(([exerciseId, row]) => row.plannedSets > 0 && !exAgg.has(exerciseId))
    .map(([exerciseId, row]) => ({
      exerciseId,
      exerciseName: row.name || exerciseId,
      attempts: 0,
      made: 0,
      makePct: null,
      bestE1rmKg: 0,
      bestWeightKg: 0,
      plannedSets: row.plannedSets,
      plannedTonnageKg: round1(row.plannedTonnage),
      doneTonnageKg: 0,
      adherencePct: adherencePctOf(0, row.plannedSets),
      skipped: 0,
      byWeek: [],
    }));
  const lifts = loggedLifts
    .concat(zeroLifts)
    .sort(
      (a, b) =>
        b.attempts - a.attempts ||
        a.exerciseName.localeCompare(b.exerciseName, 'ru') ||
        a.exerciseId.localeCompare(b.exerciseId, 'ru'),
    );

  // Сессии: группируем по week+day, метрики — через существующий sessionSummary.
  // Невалидные week/day (0/NaN/дробные/отрицательные) отбрасываются: только целые >= 1.
  const groups = new Map<string, { week: number; day: number; date: string; ts: number; sessionTag: string }>();
  for (const l of planLogs) {
    const week = positiveInt(l.week);
    const day = positiveInt(l.day);
    if (week === null || day === null) continue;
    const key = `${week}:${day}`;
    const ts = num(l.ts);
    const date = String(l.date ?? '');
    const cur = groups.get(key);
    if (!cur) {
      groups.set(key, {
        week,
        day,
        date,
        ts,
        sessionTag: String(l.sessionTag ?? ''),
      });
    } else {
      if (ts > cur.ts) cur.ts = ts;
      if (date && (!cur.date || date > cur.date)) cur.date = date;
      if (!cur.sessionTag && l.sessionTag) cur.sessionTag = String(l.sessionTag);
    }
  }
  const rawLimit = Number(opts.sessionLimit);
  const sessionLimit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : DEFAULT_SESSION_LIMIT;
  const sessions: LogSessionProgress[] = Array.from(groups.values())
    .sort((a, b) => b.ts - a.ts || b.week - a.week || b.day - a.day)
    .slice(0, sessionLimit)
    .map((g) => {
      const s = sessionSummary(plan, list, { week: g.week, day: g.day });
      const attempts = s.loggedSets - s.skippedSets;
      const madePct = attempts > 0 ? round1((s.madeSets / attempts) * 100) : null;
      return {
        week: g.week,
        day: g.day,
        date: g.date,
        sessionTag: g.sessionTag,
        plannedSets: s.plannedSets,
        loggedSets: s.loggedSets,
        madeSets: s.madeSets,
        missedSets: s.missedSets,
        skippedSets: s.skippedSets,
        madePct,
        completionPct: s.completionPct,
        volumeKg: s.volumeKg,
      };
    });

  // Недельная динамика: база — существующий buildWeekProgress (дедуп/фильтр planId там же),
  // сверху — лучший e1RM/вес по тем же уникальным сетам недели (та же формула estimateE1RM);
  // skipped-записи не попытка и в лучший e1RM/вес не входят.
  const weeks: LogWeekProgress[] = buildWeekProgress(plan, list).map((w) => {
    const weekNo = Number(w.week);
    let bestE1rm = 0;
    let bestWeight = 0;
    let doneTonnage = 0;
    for (const l of uniqByWeek.get(weekNo) ?? []) {
      if (isSkippedLog(l as { skipped?: unknown })) continue;
      // F-5: event-сеты — попытки (doneSets/madeSets из buildWeekProgress), но не e1RM/вес/тоннаж.
      if (isEventUnitLog(l)) continue;
      const weight = num(l.actualWeightKg);
      const reps = num(l.actualReps);
      const e1 = estimateE1RM(weight, reps);
      if (Number.isFinite(e1) && e1 > bestE1rm) bestE1rm = e1;
      if (weight > bestWeight) bestWeight = weight;
      const fw = finiteNum(l.actualWeightKg);
      const fr = finiteNum(l.actualReps);
      if (fw !== null && fr !== null) doneTonnage += fw * fr;
    }
    return {
      ...w,
      bestE1rmKg: round1(bestE1rm),
      bestWeightKg: round1(bestWeight),
      // F-5: тоннаж недели в этом отчёте — только силовые попытки/сеты (event исключены),
      // buildWeekProgress (plan-history) остаётся общим и не редактируется в волне 21b.
      tonnagePlannedKg: round1(planWeekStrengthTonnage.get(weekNo) ?? 0),
      tonnageDoneKg: round1(doneTonnage),
    };
  });

  const totals: LogProgressTotals = (() => {
    let plannedSets = 0;
    let doneSets = 0;
    let skippedSets = 0;
    let madeSets = 0;
    let tonnagePlannedKg = 0;
    let tonnageDoneKg = 0;
    for (const w of weeks) {
      plannedSets += w.plannedSets;
      doneSets += w.doneSets;
      skippedSets += w.skippedSets;
      madeSets += w.madeSets;
      tonnagePlannedKg += w.tonnagePlannedKg;
      tonnageDoneKg += w.tonnageDoneKg;
    }
    const attempts = doneSets - skippedSets;
    return {
      plannedSets,
      doneSets,
      skippedSets,
      madeSets,
      donePct: plannedSets > 0 ? Math.min(100, Math.round((doneSets / plannedSets) * 100)) : 0,
      madePct: attempts > 0 ? Math.min(100, Math.round((madeSets / attempts) * 100)) : 0,
      tonnagePlannedKg: round1(tonnagePlannedKg),
      tonnageDoneKg: round1(tonnageDoneKg),
    };
  })();

  const totalPrs = cycle.weeks.reduce((a, w) => a + (Number.isFinite(Number(w.prs)) ? Number(w.prs) : 0), 0);
  const prEvents = cyclePrEvents(plan, list);
  // F-5: ивенты в собственных единицах — отдельно от силового тоннажа/e1RM/весовых PR.
  const eventRecords = buildEventUnitRecords(plan, list).records;
  const eventPrEvents = buildEventUnitPrEvents(plan, list);
  const warnings = analytics.advisories.map((a) => a.text).filter(Boolean);
  const note = `${analytics.note} e1RM — оценка Эпли (ориентир, не результат); данные только на устройстве; не медицинская рекомендация. Ивенты (дистанция/время) не входят в силовой тоннаж/e1RM.`;

  return {
    planId: plan.id,
    hasLogs: analytics.totalSets > 0 || analytics.skippedSets > 0,
    analytics,
    cycle,
    lifts,
    bands: analytics.byBand,
    sessions,
    weeks,
    totals,
    totalPrs,
    prEvents,
    eventRecords,
    eventPrEvents,
    warnings,
    note,
  };
}

/** Текстовая версия отчёта (копирование/печать). null → честное пустое сообщение. */
export function formatLogProgressText(report: LogProgressReport | null | undefined): string {
  if (!report) return 'Журнал сессий пуст — данные появятся после отметки подходов в «Тренировке».';
  const a = report.analytics;
  const lines: string[] = [];
  lines.push(`Прогресс по журналу (план ${report.planId})`);
  if (!report.hasLogs) {
    lines.push('Журнал сессий пуст — данные появятся после отметки подходов в «Тренировке».');
    lines.push(report.note);
    return lines.join('\n');
  }
  lines.push(
    `Сетов: ${a.madeSets}/${a.totalSets} · make ${a.makePct != null ? `${a.makePct}%` : '—'}` +
      (a.skippedSets > 0 ? ` · пропущено ${a.skippedSets}` : ''),
  );
  lines.push(
    `План vs факт: сеты ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%)` +
      ` · тоннаж ${report.totals.tonnageDoneKg}/${report.totals.tonnagePlannedKg} кг` +
      ` · сделано ${report.totals.madeSets} (${report.totals.madePct}%)` +
      (report.totals.skippedSets > 0 ? ` · пропущено ${report.totals.skippedSets}` : ''),
  );
  lines.push(
    `Объём 7д: ${a.recent7dVolumeKg} кг · ранее: ${a.prev7dVolumeKg} кг` +
      (a.volumeDeltaPct != null ? ` · Δ ${a.volumeDeltaPct}%` : ' · нет данных за прошлые 7д'),
  );
  const bands = report.bands.filter((b) => b.attempts > 0);
  if (bands.length > 0) {
    lines.push(
      'Зоны: ' +
        bands
          .map((b) => `${b.band}: ${b.made}/${b.attempts}${b.makePct != null ? ` (${b.makePct}%)` : ''}`)
          .join(' · '),
    );
  }
  for (const l of report.lifts) {
    const planPart =
      l.plannedSets > 0 || l.plannedTonnageKg > 0
        ? `; план ${l.plannedSets} сетов · тоннаж ${l.plannedTonnageKg} кг · adherence ${l.adherencePct != null ? `${l.adherencePct}%` : '—'}`
        : '';
    lines.push(
      `- ${l.exerciseName}: ${l.made}/${l.attempts}${l.makePct != null ? ` (${l.makePct}%)` : ''}${
        l.skipped > 0 ? ` · пропущено ${l.skipped}` : ''
      }; лучший e1RM ${l.bestE1rmKg > 0 ? `${l.bestE1rmKg} кг (Эпли)` : '—'}; лучший вес ${l.bestWeightKg > 0 ? `${l.bestWeightKg} кг` : '—'}${planPart}`,
    );
    if (l.byWeek.length > 0) {
      lines.push(
        '  по неделям: ' +
          l.byWeek.map((w) => `нед ${w.week} — ${w.bestE1rmKg > 0 ? `${w.bestE1rmKg} кг` : '—'}`).join(' · '),
      );
    }
  }
  for (const w of report.weeks) {
    if (w.doneSets === 0) {
      lines.push(`- нед ${w.week}: 0/${w.plannedSets} сетов · нет записей в журнале`);
    } else {
      lines.push(
        `- нед ${w.week}: ${w.doneSets}/${w.plannedSets} сетов (${w.donePct}%)` +
          (w.skippedSets > 0 ? ` · пропущено ${w.skippedSets}` : '') +
          ` · тоннаж ${w.tonnageDoneKg}/${w.tonnagePlannedKg} кг · лучший e1RM ${w.bestE1rmKg > 0 ? `${w.bestE1rmKg} кг (Эпли)` : '—'}`,
      );
    }
  }
  lines.push(`PR по неделям (cycleReport): ${report.totalPrs}`);
  if (report.prEvents.length > 0) {
    lines.push('PR (e1RM выше лучшего в более ранних неделях):');
    for (const p of report.prEvents) {
      lines.push(
        `- нед ${p.week} · ${p.exerciseName}: e1RM ${p.e1rmKg} кг (было ${p.prevBestKg > 0 ? `${p.prevBestKg} кг` : '—'})`,
      );
    }
  }
  if (Array.isArray(report.eventRecords) && report.eventRecords.length > 0) {
    lines.push('Ивенты (дистанция/время; не входят в силовой тоннаж/e1RM):');
    for (const r of report.eventRecords) lines.push(`- ${formatEventUnitRecordText(r)}`);
  }
  if (Array.isArray(report.eventPrEvents) && report.eventPrEvents.length > 0) {
    lines.push('PR ивентов:');
    for (const p of report.eventPrEvents) lines.push(`★ ${formatEventUnitPrText(p)}`);
  }
  if (report.sessions.length > 0) {
    lines.push('Последние сессии:');
    for (const s of report.sessions) {
      lines.push(
        `- нед ${s.week} · день ${s.day}${s.date ? ` (${s.date})` : ''}: ${s.loggedSets}/${s.plannedSets} сетов` +
          ` (${s.completionPct}%), сделано ${s.madeSets}, тоннаж ${s.volumeKg} кг` +
          (s.skippedSets > 0 ? `, пропущено ${s.skippedSets}` : ''),
      );
    }
  }
  for (const w of report.warnings) lines.push(`⚠ ${w}`);
  lines.push(report.note);
  return lines.join('\n');
}
