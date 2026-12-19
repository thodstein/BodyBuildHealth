/**
 * strength-sport-event-units.engine.ts — единицы стронг-ивентов (дистанция/время) для ТА/стронга (волна 21, F-5).
 *
 * Чистый детерминированный модуль (без React/DOM/часов/случайности); вход не мутируется.
 * Политика учёта event-сетов:
 *  - event-запись (event-unit set) — не-skipped запись журнала, у которой есть конечное
 *    actualDistanceM > 0 и/или actualTimeSec > 0 (isEventUnitLog). Такая запись остаётся
 *    полноценной попыткой слота (attempts/made/makePct/adherence/закрытие missing), но
 *    ИСКЛЮЧАЕТСЯ из силовых метрик: тоннаж/volume, e1RM, весовые/e1RM-PR (в session-runner
 *    и log-progress). Вес снаряда (actualWeightKg/targetWeightKg) у ивента остаётся
 *    нагрузкой и учитывается в весовых целях/рекордах этого движка, но не в тоннаже/e1RM.
 *  - сравнение чисел — точное (без округления): бакеты времени — одинаковые
 *    actualDistanceM (или «без дистанции») и actualWeightKg как есть.
 *  - тай-брейки детерминированы: при равных значениях — больший вес/дистанция, затем
 *    более ранняя запись (week ↑, day ↑, ts ↑, id по коду).
 *
 * Здесь же: записи/лучшие результаты (distanceBest/timeBest/weightBest), PR-события
 * (хронологически; первая запись — база, PR только при строгом улучшении — как cyclePrEvents),
 * цели в единицах ивента (localStorage he_ss_event_goals_v1: map `planId|exerciseId` → цель,
 * ≤ EVENT_GOALS_CAP, битые данные/квота не бросают) и их оценка по логам.
 *
 * Циклы импорта: этот файл НЕ импортирует strength-sport-session-runner.engine.ts в рантайме
 * (только `import type` SSessionSetLog), поэтому session-runner/log-progress могут безопасно
 * импортировать его вместе с canonicalPlanLogs/isSkippedLog из plan-history.
 */
import type { StrengthSportExercise, StrengthSportPlan, StrengthSportSet } from './strength-sport.types';
import type { SSessionSetLog } from './strength-sport-session-runner.engine';
import { canonicalPlanLogs, isSkippedLog } from './strength-sport-plan-history.engine';
import { getEventMeta, isCarry, isLoading } from './strength-sport-event-types';

export const EVENT_GOALS_KEY = 'he_ss_event_goals_v1';
export const EVENT_GOALS_CAP = 200;

/** Конечное число > 0 или null (null/undefined/строки/boolean/NaN/Infinity/≤0 → null). */
function positiveFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/** Конечное число ≥ 0 или null (строки/boolean/NaN/Infinity/отрицательные → null). */
function nonNegativeFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

/** Как nonNegativeFinite, но с приведением числа из legacy-строк (reps: '3' в плане). */
function looseNonNegativeFinite(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function safeInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function safeTs(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function compareStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** true — запись журнала является event-unit сетом (не skipped, actualDistanceM>0 или actualTimeSec>0). */
export function isEventUnitLog(log: Partial<SSessionSetLog> | null | undefined): boolean {
  if (!log || typeof log !== 'object' || Array.isArray(log)) return false;
  if (isSkippedLog(log as { skipped?: unknown })) return false;
  return positiveFinite(log.actualDistanceM) !== null || positiveFinite(log.actualTimeSec) !== null;
}

/** true — рабочий сет плана задаёт единицы ивента (конечные distanceM>0 или timeCapS>0). */
export function isEventWorkSet(ws: Partial<StrengthSportSet> | null | undefined): boolean {
  if (!ws || typeof ws !== 'object' || Array.isArray(ws)) return false;
  return positiveFinite(ws.distanceM) !== null || positiveFinite(ws.timeCapS) !== null;
}

/**
 * true — упражнение относится к event-упражнениям: приоритет — поля workSets (distanceM/timeCapS>0);
 * иначе EVENT_META (defaultDistanceM/defaultTimeCapS>0), carry/medley или loading-класс по id.
 */
export function isEventExercise(ex: Partial<StrengthSportExercise> | null | undefined): boolean {
  if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return false;
  const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
  if (workSets.some((ws) => isEventWorkSet(ws as Partial<StrengthSportSet>))) return true;
  const id = String(ex.id ?? '');
  if (!id) return false;
  const meta = getEventMeta(id);
  if (meta && (positiveFinite(meta.defaultDistanceM) !== null || positiveFinite(meta.defaultTimeCapS) !== null)) {
    return true;
  }
  return isCarry(id) || isLoading(id);
}

export interface EventSetMetrics {
  isEventSet: boolean;
  showDistanceInput: boolean;
  showTimeInput: boolean;
  plannedDistanceM?: number;
  plannedTimeCapS?: number;
}

/**
 * Плановые метрики ивента для сета раннера: приоритет — поля workSet (distanceM/timeCapS>0);
 * фолбэк — EVENT_META/carry/loading по exerciseId (дистанция для carry/медли/удержаний,
 * время для timed/medley/hold/loading). Если оба поля имеют смысл (например, перенос с
 * лимитом времени) — показываются оба инпута.
 */
export function eventSetMetricsFor(
  ws: Partial<StrengthSportSet> | null | undefined,
  exerciseId?: string,
): EventSetMetrics {
  const wsDist = ws && typeof ws === 'object' ? positiveFinite(ws.distanceM) : null;
  const wsTime = ws && typeof ws === 'object' ? positiveFinite(ws.timeCapS) : null;
  const id = String(exerciseId ?? '');
  const meta = id ? getEventMeta(id) : null;
  const metaDist = positiveFinite(meta?.defaultDistanceM);
  const metaTime = positiveFinite(meta?.defaultTimeCapS);
  const carry = id ? isCarry(id) : false;
  const loading = id ? isLoading(id) : false;
  const showDistanceInput = wsDist !== null || metaDist !== null || carry;
  const showTimeInput = wsTime !== null || metaTime !== null || loading;
  const out: EventSetMetrics = {
    isEventSet: showDistanceInput || showTimeInput,
    showDistanceInput,
    showTimeInput,
  };
  const plannedDistanceM = wsDist ?? (showDistanceInput ? (metaDist ?? undefined) : undefined);
  const plannedTimeCapS = wsTime ?? (showTimeInput ? (metaTime ?? undefined) : undefined);
  if (plannedDistanceM !== undefined) out.plannedDistanceM = plannedDistanceM;
  if (plannedTimeCapS !== undefined) out.plannedTimeCapS = plannedTimeCapS;
  return out;
}

/**
 * Плановый силовой тоннаж упражнения без event-сетов: workSets с distanceM/timeCapS>0
 * исключаются; legacy-фолбэк (нет workSets) — как plannedTonnageForExerciseSS, но event-
 * упражнения по id/мете дают 0 (дистанция/время не смешиваются с силовым тоннажем).
 */
export function plannedStrengthTonnageForExercise(ex: unknown): number {
  if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return 0;
  const e = ex as { workSets?: unknown; sets?: unknown; reps?: unknown; weight?: unknown; id?: unknown };
  if (Array.isArray(e.workSets)) {
    let tonnage = 0;
    for (const raw of e.workSets) {
      if (!raw || typeof raw !== 'object') continue;
      if (isEventWorkSet(raw as Partial<StrengthSportSet>)) continue;
      const s = raw as { weight?: unknown; reps?: unknown };
      const w = looseNonNegativeFinite(s.weight);
      const r = looseNonNegativeFinite(s.reps);
      if (w !== null && r !== null && w > 0 && r > 0) tonnage += w * r;
    }
    return tonnage;
  }
  if (isEventExercise(e as Partial<StrengthSportExercise>)) return 0;
  const setsRaw = looseNonNegativeFinite(e.sets);
  const sets = setsRaw !== null && Number.isInteger(setsRaw) ? setsRaw : 0;
  const reps = looseNonNegativeFinite(e.reps);
  const weight = looseNonNegativeFinite(e.weight);
  if (sets > 0 && reps !== null && reps > 0 && weight !== null && weight > 0) return sets * reps * weight;
  return 0;
}

export type EventUnitKind = 'distance' | 'time' | 'weight';
export type EventUnitLabel = 'м' | 'с' | 'кг';

/** Строка записи/лучшего результата ивента (для UI и текстовых отчётов). */
export interface EventUnitRecord {
  exerciseId: string;
  exerciseName: string;
  kind: EventUnitKind;
  value: number;
  unit: EventUnitLabel;
  /** Вес снаряда (кг), если задан/положителен. */
  weightKg?: number;
  /** Дистанция (м): для distance — сам результат, для time/weight — бакет/контекст. */
  distanceM?: number;
  /** Время (с) — контекст для weight-рекорда. */
  timeSec?: number;
  week: number;
  day: number;
  date: string;
  planId?: string;
}

export interface EventUnitExerciseBest {
  exerciseId: string;
  exerciseName: string;
  /** «Дальше всех»: максимальная actualDistanceM (тай-брейк: вес ↓, затем раньше). */
  distanceBest: EventUnitRecord | null;
  /** «Быстрее всех»: минимальная actualTimeSec по всем бакетам (тай-брейк: вес/дистанция ↓, затем раньше). */
  timeBest: EventUnitRecord | null;
  /** Лучшее время в каждом бакете (одинаковые дистанция + вес; без дистанции — отдельный бакет). */
  timeBestByBucket: EventUnitRecord[];
  /** «Тяжелее всех»: максимальный вес снаряда среди event-записей (weightKg > 0). */
  weightBest: EventUnitRecord | null;
}

export interface EventUnitRecords {
  /** По упражнениям (exerciseId → лучшие и бакеты). */
  byExercise: Record<string, EventUnitExerciseBest>;
  /** Плоские строки для UI: distanceBest → timeBest-бакеты → weightBest по каждому упражнению. */
  records: EventUnitRecord[];
  distanceBests: EventUnitRecord[];
  timeBests: EventUnitRecord[];
  weightBests: EventUnitRecord[];
}

interface EventLogCandidate {
  log: Partial<SSessionSetLog>;
  index: number;
  exerciseId: string;
  exerciseName: string;
  date: string;
  planId?: string;
  weekly: number;
  day: number;
  ts: number;
  id: string;
  distanceM: number | null;
  timeSec: number | null;
  weightKg: number;
}

function collectPlanExerciseNames(plan: StrengthSportPlan | null | undefined): Map<string, string> {
  const map = new Map<string, string>();
  const weeks = Array.isArray(plan?.weeksData) ? plan!.weeksData : [];
  for (const wk of weeks) {
    for (const sess of Array.isArray(wk?.sessions) ? wk.sessions : []) {
      for (const ex of Array.isArray(sess?.exercises) ? sess.exercises : []) {
        const id = String(ex?.id ?? '');
        const name = String(ex?.name ?? '').trim();
        if (id && name && !map.has(id)) map.set(id, name);
      }
    }
  }
  return map;
}

/** Канонические event-логи плана (canonicalPlanLogs + не skipped + isEventUnitLog). */
function collectEventLogCandidates(
  plan: StrengthSportPlan | null | undefined,
  logs: SSessionSetLog[],
): EventLogCandidate[] {
  const canonical = canonicalPlanLogs(plan, Array.isArray(logs) ? logs : []);
  const planNames = collectPlanExerciseNames(plan);
  const names = new Map<string, string>(planNames);
  // Позднее непустое exerciseName из логов перекрывает план (как в отчётах).
  for (const l of canonical) {
    if (!l || typeof l !== 'object') continue;
    if (!isEventUnitLog(l)) continue;
    const exId = String(l.exerciseId ?? '');
    const name = String(l.exerciseName ?? '').trim();
    if (exId && name) names.set(exId, name);
  }
  const out: EventLogCandidate[] = [];
  for (let i = 0; i < canonical.length; i++) {
    const l = canonical[i];
    if (!l || typeof l !== 'object' || Array.isArray(l)) continue;
    if (!isEventUnitLog(l)) continue;
    const exerciseId = String(l.exerciseId ?? '');
    if (!exerciseId) continue;
    const weight = looseNonNegativeFinite(l.actualWeightKg);
    const cand: EventLogCandidate = {
      log: l,
      index: i,
      exerciseId,
      exerciseName: names.get(exerciseId) || exerciseId,
      date: typeof l.date === 'string' ? l.date : '',
      weekly: safeInt(l.week),
      day: safeInt(l.day),
      ts: safeTs(l.ts),
      id: String(l.id ?? ''),
      distanceM: positiveFinite(l.actualDistanceM),
      timeSec: positiveFinite(l.actualTimeSec),
      weightKg: weight !== null ? weight : 0,
    };
    const planId = String(l.planId ?? '');
    if (planId) cand.planId = planId;
    out.push(cand);
  }
  return out;
}

/** Раньше ли запись a, чем b: week ↑, day ↑, ts ↑, id по коду. */
function isEarlierCandidate(a: EventLogCandidate, b: EventLogCandidate): boolean {
  if (a.weekly !== b.weekly) return a.weekly < b.weekly;
  if (a.day !== b.day) return a.day < b.day;
  if (a.ts !== b.ts) return a.ts < b.ts;
  const byId = compareStr(a.id, b.id);
  if (byId !== 0) return byId < 0;
  return a.index < b.index;
}

function makeDistanceRecord(c: EventLogCandidate): EventUnitRecord {
  const rec: EventUnitRecord = {
    exerciseId: c.exerciseId,
    exerciseName: c.exerciseName,
    kind: 'distance',
    value: c.distanceM as number,
    unit: 'м',
    distanceM: c.distanceM as number,
    week: c.weekly,
    day: c.day,
    date: c.date,
  };
  if (c.weightKg > 0) rec.weightKg = c.weightKg;
  if (c.planId) rec.planId = c.planId;
  return rec;
}

function makeTimeRecord(c: EventLogCandidate): EventUnitRecord {
  const rec: EventUnitRecord = {
    exerciseId: c.exerciseId,
    exerciseName: c.exerciseName,
    kind: 'time',
    value: c.timeSec as number,
    unit: 'с',
    week: c.weekly,
    day: c.day,
    date: c.date,
  };
  if (c.distanceM !== null) rec.distanceM = c.distanceM;
  if (c.weightKg > 0) rec.weightKg = c.weightKg;
  if (c.planId) rec.planId = c.planId;
  return rec;
}

function makeWeightRecord(c: EventLogCandidate): EventUnitRecord {
  const rec: EventUnitRecord = {
    exerciseId: c.exerciseId,
    exerciseName: c.exerciseName,
    kind: 'weight',
    value: c.weightKg,
    unit: 'кг',
    weightKg: c.weightKg,
    week: c.weekly,
    day: c.day,
    date: c.date,
  };
  if (c.distanceM !== null) rec.distanceM = c.distanceM;
  if (c.timeSec !== null) rec.timeSec = c.timeSec;
  if (c.planId) rec.planId = c.planId;
  return rec;
}

/**
 * Записи/лучшие результаты ивентов по каноническим логам плана.
 * Бакет времени: одинаковые actualDistanceM (undefined — «без дистанции») и actualWeightKg;
 * сравнение точное, без округления. skipped/чужие планы/не-event записи не участвуют.
 */
export function buildEventUnitRecords(
  plan: StrengthSportPlan | null | undefined,
  logs: SSessionSetLog[] | null | undefined,
): EventUnitRecords {
  const candidates = collectEventLogCandidates(plan, Array.isArray(logs) ? logs : []);
  const grouped = new Map<string, EventLogCandidate[]>();
  for (const c of candidates) {
    const arr = grouped.get(c.exerciseId);
    if (arr) arr.push(c);
    else grouped.set(c.exerciseId, [c]);
  }
  const byExercise: Record<string, EventUnitExerciseBest> = {};
  const records: EventUnitRecord[] = [];
  const distanceBests: EventUnitRecord[] = [];
  const timeBests: EventUnitRecord[] = [];
  const weightBests: EventUnitRecord[] = [];

  const exerciseIds = Array.from(grouped.keys()).sort((a, b) => compareStr(a, b));
  for (const exerciseId of exerciseIds) {
    const list = grouped.get(exerciseId)!;
    const exerciseName = list[0]?.exerciseName || exerciseId;
    let distBest: EventLogCandidate | null = null;
    let weightBest: EventLogCandidate | null = null;
    const buckets = new Map<string, { dist: number | null; weight: number; best: EventLogCandidate }>();

    for (const c of list) {
      if (c.distanceM !== null) {
        if (
          distBest === null ||
          c.distanceM > (distBest.distanceM as number) ||
          (c.distanceM === (distBest.distanceM as number) &&
            (c.weightKg > distBest.weightKg || (c.weightKg === distBest.weightKg && isEarlierCandidate(c, distBest))))
        ) {
          distBest = c;
        }
      }
      if (c.weightKg > 0) {
        if (
          weightBest === null ||
          c.weightKg > weightBest.weightKg ||
          (c.weightKg === weightBest.weightKg &&
            ((c.distanceM ?? -1) > (weightBest.distanceM ?? -1) ||
              ((c.distanceM ?? -1) === (weightBest.distanceM ?? -1) && isEarlierCandidate(c, weightBest))))
        ) {
          weightBest = c;
        }
      }
      if (c.timeSec !== null) {
        const bucketKey = `${c.distanceM === null ? '' : String(c.distanceM)}|${String(c.weightKg)}`;
        const cur = buckets.get(bucketKey);
        if (!cur) {
          buckets.set(bucketKey, { dist: c.distanceM, weight: c.weightKg, best: c });
        } else if (
          c.timeSec < (cur.best.timeSec as number) ||
          (c.timeSec === (cur.best.timeSec as number) && isEarlierCandidate(c, cur.best))
        ) {
          cur.best = c;
        }
      }
    }

    const bucketRecords = Array.from(buckets.values())
      .map((b) => b.best)
      .sort((a, b) => {
        const da = a.distanceM === null ? Number.POSITIVE_INFINITY : a.distanceM;
        const db = b.distanceM === null ? Number.POSITIVE_INFINITY : b.distanceM;
        if (da !== db) return da - db;
        if (a.weightKg !== b.weightKg) return b.weightKg - a.weightKg;
        return isEarlierCandidate(a, b) ? -1 : 1;
      })
      .map(makeTimeRecord);

    let overallTimeBest: EventLogCandidate | null = null;
    for (const b of buckets.values()) {
      const c = b.best;
      if (overallTimeBest === null) {
        overallTimeBest = c;
        continue;
      }
      const curTime = overallTimeBest.timeSec as number;
      const cTime = c.timeSec as number;
      if (
        cTime < curTime ||
        (cTime === curTime &&
          (c.weightKg > overallTimeBest.weightKg ||
            (c.weightKg === overallTimeBest.weightKg &&
              ((c.distanceM ?? -1) > (overallTimeBest.distanceM ?? -1) ||
                ((c.distanceM ?? -1) === (overallTimeBest.distanceM ?? -1) &&
                  isEarlierCandidate(c, overallTimeBest))))))
      ) {
        overallTimeBest = c;
      }
    }

    const distRec = distBest ? makeDistanceRecord(distBest) : null;
    const timeRec = overallTimeBest ? makeTimeRecord(overallTimeBest) : null;
    const weightRec = weightBest ? makeWeightRecord(weightBest) : null;
    const exRecords: EventUnitRecord[] = [];
    if (distRec) exRecords.push(distRec);
    for (const r of bucketRecords) exRecords.push(r);
    if (weightRec) exRecords.push(weightRec);

    byExercise[exerciseId] = {
      exerciseId,
      exerciseName,
      distanceBest: distRec,
      timeBest: timeRec,
      timeBestByBucket: bucketRecords,
      weightBest: weightRec,
    };
    for (const r of exRecords) records.push(r);
    if (distRec) distanceBests.push(distRec);
    if (timeRec) timeBests.push(timeRec);
    if (weightRec) weightBests.push(weightRec);
  }

  return { byExercise, records, distanceBests, timeBests, weightBests };
}

export interface EventUnitPrEvent {
  exerciseId: string;
  exerciseName: string;
  kind: EventUnitKind;
  value: number;
  /** Предыдущий лучший результат; null — базы не было (PR-события без базы не эмитятся, как cyclePrEvents). */
  previous: number | null;
  unit: EventUnitLabel;
  week: number;
  day: number;
  date: string;
  distanceM?: number;
  weightKg?: number;
  /** Готовая русская подпись события (для текста/копирования). */
  text?: string;
}

const EVENT_PR_VERB: Record<EventUnitKind, string> = {
  distance: 'дальше',
  time: 'быстрее',
  weight: 'тяжелее',
};

function eventPrText(kind: EventUnitKind, value: number, previous: number | null, unit: EventUnitLabel): string {
  return `${EVENT_PR_VERB[kind]}: ${value} ${unit} (было ${previous !== null ? `${previous} ${unit}` : '—'})`;
}

function compareEventLogsChrono(a: EventLogCandidate, b: EventLogCandidate): number {
  if (a.ts !== b.ts) return a.ts - b.ts;
  if (a.weekly !== b.weekly) return a.weekly - b.weekly;
  if (a.day !== b.day) return a.day - b.day;
  const sa = safeInt(a.log.setIndex);
  const sb = safeInt(b.log.setIndex);
  if (sa !== sb) return sa - sb;
  const ex = compareStr(a.exerciseId, b.exerciseId);
  if (ex !== 0) return ex;
  const byId = compareStr(a.id, b.id);
  if (byId !== 0) return byId;
  return a.index - b.index;
}

/**
 * PR-события ивентов (хронологически: ts ↑, week ↑, day ↑, setIndex ↑, exerciseId, id).
 * База — первая event-запись; событие эмитится только при строгом улучшении (как cyclePrEvents):
 *  - distance: actualDistanceM > прошлого максимума;
 *  - time: actualTimeSec < прошлого минимума в том же бакете (дистанция + вес; без дистанции —
 *    отдельный бакет);
 *  - weight: actualWeightKg > прошлого максимума (weightKg > 0).
 * Равные значения и ухудшения PR не создают; вход не мутируется.
 */
export function buildEventUnitPrEvents(
  plan: StrengthSportPlan | null | undefined,
  logs: SSessionSetLog[] | null | undefined,
): EventUnitPrEvent[] {
  const candidates = collectEventLogCandidates(plan, Array.isArray(logs) ? logs : []);
  const ordered = candidates.slice().sort(compareEventLogsChrono);
  const maxDistance = new Map<string, number>();
  const maxWeight = new Map<string, number>();
  const minTime = new Map<string, number>();
  const out: EventUnitPrEvent[] = [];

  for (const c of ordered) {
    const base = {
      exerciseId: c.exerciseId,
      exerciseName: c.exerciseName,
      week: c.weekly,
      day: c.day,
      date: c.date,
    };
    if (c.distanceM !== null) {
      const prev = maxDistance.get(c.exerciseId);
      if (prev === undefined) {
        maxDistance.set(c.exerciseId, c.distanceM);
      } else if (c.distanceM > prev) {
        maxDistance.set(c.exerciseId, c.distanceM);
        const ev: EventUnitPrEvent = {
          ...base,
          kind: 'distance',
          value: c.distanceM,
          previous: prev,
          unit: 'м',
          distanceM: c.distanceM,
          text: eventPrText('distance', c.distanceM, prev, 'м'),
        };
        if (c.weightKg > 0) ev.weightKg = c.weightKg;
        out.push(ev);
      }
    }
    if (c.timeSec !== null) {
      const bucketKey = `${c.exerciseId}|${c.distanceM === null ? '' : String(c.distanceM)}|${String(c.weightKg)}`;
      const prev = minTime.get(bucketKey);
      if (prev === undefined) {
        minTime.set(bucketKey, c.timeSec);
      } else if (c.timeSec < prev) {
        minTime.set(bucketKey, c.timeSec);
        const ev: EventUnitPrEvent = {
          ...base,
          kind: 'time',
          value: c.timeSec,
          previous: prev,
          unit: 'с',
          text: eventPrText('time', c.timeSec, prev, 'с'),
        };
        if (c.distanceM !== null) ev.distanceM = c.distanceM;
        if (c.weightKg > 0) ev.weightKg = c.weightKg;
        out.push(ev);
      }
    }
    if (c.weightKg > 0) {
      const prev = maxWeight.get(c.exerciseId);
      if (prev === undefined) {
        maxWeight.set(c.exerciseId, c.weightKg);
      } else if (c.weightKg > prev) {
        maxWeight.set(c.exerciseId, c.weightKg);
        const ev: EventUnitPrEvent = {
          ...base,
          kind: 'weight',
          value: c.weightKg,
          previous: prev,
          unit: 'кг',
          weightKg: c.weightKg,
          text: eventPrText('weight', c.weightKg, prev, 'кг'),
        };
        if (c.distanceM !== null) ev.distanceM = c.distanceM;
        out.push(ev);
      }
    }
  }
  return out;
}

/** Подпись строки записи ивента: «Йок: дальше: 40 м · вес 250 кг · нед 1 · дн 1». */
export function formatEventUnitRecordText(record: EventUnitRecord): string {
  const parts: string[] = [];
  if (record.kind === 'distance') {
    parts.push(`дальше: ${record.value} м`);
    if (record.weightKg != null && record.weightKg > 0) parts.push(`вес ${record.weightKg} кг`);
  } else if (record.kind === 'time') {
    parts.push(`быстрее: ${record.value} с`);
    if (record.distanceM != null) parts.push(`дистанция ${record.distanceM} м`);
    if (record.weightKg != null && record.weightKg > 0) parts.push(`вес ${record.weightKg} кг`);
  } else {
    parts.push(`тяжелее: ${record.value} кг`);
    if (record.distanceM != null) parts.push(`дистанция ${record.distanceM} м`);
    if (record.timeSec != null) parts.push(`${record.timeSec} с`);
  }
  return `${record.exerciseName}: ${parts.join(' · ')} · нед ${record.week} · дн ${record.day}`;
}

/** Подпись PR-события ивента: «Йок: дальше: 45 м (было 40 м) · нед 2 · дн 1». */
export function formatEventUnitPrText(event: EventUnitPrEvent): string {
  const body = event.text ?? eventPrText(event.kind, event.value, event.previous, event.unit);
  return `${event.exerciseName}: ${body} · нед ${event.week} · дн ${event.day}`;
}

// ───────────────────────────── Цели в единицах ивента ─────────────────────────────

export interface EventUnitGoal {
  exerciseId: string;
  distanceM?: number;
  timeSec?: number;
  weightKg?: number;
}

function goalKeyPart(v: unknown): string {
  return String(v ?? '')
    .replace(/\|/g, '/')
    .trim();
}

/** Ключ цели в map he_ss_event_goals_v1: `planId|exerciseId` (части без `|`). */
export function eventGoalStorageKey(planId: string, exerciseId: string): string {
  return `${goalKeyPart(planId)}|${goalKeyPart(exerciseId)}`;
}

function sanitizeGoal(raw: unknown, fallbackExerciseId = ''): EventUnitGoal | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const rawId = typeof o.exerciseId === 'string' ? o.exerciseId.trim() : '';
  const exerciseId = rawId || fallbackExerciseId.trim();
  if (!exerciseId) return null;
  const distanceM = positiveFinite(o.distanceM);
  const timeSec = positiveFinite(o.timeSec);
  const weightKg = positiveFinite(o.weightKg);
  if (distanceM === null && timeSec === null && weightKg === null) return null;
  const goal: EventUnitGoal = { exerciseId };
  if (distanceM !== null) goal.distanceM = distanceM;
  if (timeSec !== null) goal.timeSec = timeSec;
  if (weightKg !== null) goal.weightKg = weightKg;
  return goal;
}

/**
 * Все цели ивентов (map `planId|exerciseId` → EventUnitGoal, ≤ EVENT_GOALS_CAP).
 * Битые записи/JSON/отсутствие localStorage → {} (не бросает).
 */
export function loadEventGoals(): Record<string, EventUnitGoal> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(EVENT_GOALS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const entries: Array<[string, EventUnitGoal]> = [];
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k !== 'string' || k === '') continue;
      const sep = k.indexOf('|');
      const fallbackId = sep >= 0 ? k.slice(sep + 1) : '';
      const goal = sanitizeGoal(v, fallbackId);
      if (!goal) continue;
      entries.push([k, goal]);
    }
    const out: Record<string, EventUnitGoal> = {};
    for (const [k, v] of entries.slice(-EVENT_GOALS_CAP)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/**
 * Сохранить/обновить цель (upsert по `planId|exerciseId`): пустые/невалидные поля не хранятся;
 * без exerciseId или без хотя бы одного положительного значения → false. Карта ограничена
 * EVENT_GOALS_CAP (свежий ключ переносится в конец). Квота/приватный режим/нет localStorage → false.
 */
export function saveEventGoal(planId: string, goal: EventUnitGoal): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const clean = sanitizeGoal(goal);
    if (!clean) return false;
    const key = eventGoalStorageKey(planId, clean.exerciseId);
    const all = loadEventGoals();
    delete all[key];
    all[key] = clean;
    const capped = Object.entries(all).slice(-EVENT_GOALS_CAP);
    const out: Record<string, EventUnitGoal> = {};
    for (const [k, v] of capped) out[k] = v;
    localStorage.setItem(EVENT_GOALS_KEY, JSON.stringify(out));
    return true;
  } catch {
    return false;
  }
}

/** Удалить цель `planId|exerciseId`; true — запись в localStorage прошла (квота/нет storage → false). */
export function removeEventGoal(planId: string, exerciseId: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const key = eventGoalStorageKey(planId, exerciseId);
    const all = loadEventGoals();
    delete all[key];
    localStorage.setItem(EVENT_GOALS_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export interface EventUnitGoalMatch {
  week: number;
  day: number;
  date: string;
  actualDistanceM?: number;
  actualTimeSec?: number;
  actualWeightKg?: number;
}

export interface EventUnitGoalEvaluation {
  achieved: boolean;
  matched?: EventUnitGoalMatch;
}

/**
 * Оценка цели: достигнута, если есть не-skipped запись того же exerciseId (и planId, если
 * передан) одновременно удовлетворяющая ВСЕМ заданным условиям: actualDistanceM ≥ distanceM,
 * actualTimeSec ≤ timeSec, actualWeightKg ≥ weightKg. Записи без нужного факта условие не
 * выполняют. matched — самая ранняя по (week, day, ts, id) подходящая запись. Вход не мутируется.
 */
export function evaluateEventGoal(
  goal: EventUnitGoal | null | undefined,
  logs: SSessionSetLog[] | null | undefined,
  planId?: string,
): EventUnitGoalEvaluation {
  const clean = sanitizeGoal(goal);
  if (!clean) return { achieved: false };
  const list = Array.isArray(logs) ? logs : [];
  const hasPlanFilter = planId !== undefined && planId !== null;
  const planIdStr = hasPlanFilter ? String(planId) : '';
  type Cand = { log: Partial<SSessionSetLog>; week: number; day: number; ts: number; id: string };
  let best: Cand | null = null;
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    if (isSkippedLog(raw as { skipped?: unknown })) continue;
    if (String(raw.exerciseId ?? '') !== clean.exerciseId) continue;
    if (hasPlanFilter && String(raw.planId ?? '') !== planIdStr) continue;
    if (clean.distanceM !== undefined) {
      const d = positiveFinite(raw.actualDistanceM);
      if (d === null || d < clean.distanceM) continue;
    }
    if (clean.timeSec !== undefined) {
      const t = positiveFinite(raw.actualTimeSec);
      if (t === null || t > clean.timeSec) continue;
    }
    if (clean.weightKg !== undefined) {
      const w = looseNonNegativeFinite(raw.actualWeightKg);
      if (w === null || w < clean.weightKg) continue;
    }
    const cand: Cand = {
      log: raw,
      week: safeInt(raw.week),
      day: safeInt(raw.day),
      ts: safeTs(raw.ts),
      id: String(raw.id ?? ''),
    };
    if (!best) {
      best = cand;
      continue;
    }
    let earlier: boolean;
    if (cand.week !== best.week) earlier = cand.week < best.week;
    else if (cand.day !== best.day) earlier = cand.day < best.day;
    else if (cand.ts !== best.ts) earlier = cand.ts < best.ts;
    else earlier = compareStr(cand.id, best.id) < 0;
    if (earlier) best = cand;
  }
  if (!best) return { achieved: false };
  const matched: EventUnitGoalMatch = {
    week: best.week,
    day: best.day,
    date: typeof best.log.date === 'string' ? best.log.date : '',
  };
  const dist = positiveFinite(best.log.actualDistanceM);
  if (dist !== null) matched.actualDistanceM = dist;
  const time = positiveFinite(best.log.actualTimeSec);
  if (time !== null) matched.actualTimeSec = time;
  const weight = looseNonNegativeFinite(best.log.actualWeightKg);
  if (weight !== null) matched.actualWeightKg = weight;
  return { achieved: true, matched };
}

export interface EventUnitGoalResult {
  key: string;
  goal: EventUnitGoal;
  achieved: boolean;
  matched?: EventUnitGoalMatch;
}

/**
 * Оценка списка целей (map из loadEventGoals): с planId — только цели этого плана (ключ
 * `planId|…`) и фильтр логов по planId; без planId — planId берётся из ключа цели.
 * Битые/пустые цели пропускаются. Порядок — как в переданном map.
 */
export function evaluateEventGoals(
  goals: Record<string, EventUnitGoal> | null | undefined,
  logs: SSessionSetLog[] | null | undefined,
  planId?: string,
): EventUnitGoalResult[] {
  const out: EventUnitGoalResult[] = [];
  if (!goals || typeof goals !== 'object' || Array.isArray(goals)) return out;
  const hasPlanFilter = planId !== undefined && planId !== null;
  const planKeyPrefix = hasPlanFilter ? `${goalKeyPart(planId)}|` : null;
  for (const [key, raw] of Object.entries(goals)) {
    if (typeof key !== 'string' || key === '') continue;
    if (planKeyPrefix !== null && !key.startsWith(planKeyPrefix)) continue;
    const goal = sanitizeGoal(raw);
    if (!goal) continue;
    let targetPlanId: string | undefined;
    if (hasPlanFilter) {
      targetPlanId = String(planId);
    } else {
      const sep = key.indexOf('|');
      if (sep >= 0) targetPlanId = key.slice(0, sep);
    }
    const res = evaluateEventGoal(goal, logs, targetPlanId);
    const row: EventUnitGoalResult = { key, goal, achieved: res.achieved };
    if (res.matched) row.matched = res.matched;
    out.push(row);
  }
  return out;
}
