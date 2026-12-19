/**
 * strength-sport-runner-history.engine.ts — чистая история для тренажёра ТА/стронга (волна 18).
 *
 * Только данные локального журнала (SSessionSetLog / SESSION_LOG_KEY): никаких выдуманных
 * значений, Date.now/random, DOM/localStorage. Вход (plan/logs) не мутируется.
 *
 * Правила:
 * - история плана — канонические логи canonicalPlanLogs (фильтр planId + дедуп слота
 *   planId|week|day|exerciseId|setIndex + `#occ` при occurrence > 0): те же записи,
 *   что видят sessionSummary/cycleReport;
 * - «прошлое» для текущей сессии — только СТРОГО более ранние сессии
 *   (week < текущей или week === текущей && day < текущего дня): текущая и будущие не подставляются;
 * - для подстановки в черновики берётся только последняя УСПЕШНАЯ запись слота
 *   (made === true, конечные actualWeightKg >= 0 и actualReps > 0): промах (made:false)
 *   и пропуск (skipped:true) не подставляются как «прошлые значения». Нет успешных записей —
 *   null (без подстановки). Bodyweight (вес 0, повторы > 0) считается валидной нагрузкой;
 * - плановые слоты сессии — по единой политике plannedSetsForExerciseSS (workSets.length,
 *   иначе целое sets >= 0; workSets: [] → 0 сетов), warmupSets не входят;
 * - skipped-запись закрывает плановый слот (входит в logged, не в missing), но не является
 *   попыткой/прошлым значением; total === logged + missing.length сохраняется;
 * - дубли exerciseId в одной сессии различаются occurrence (0-based вхождение в порядке
 *   упражнений сессии): слоты каждого вхождения считаются отдельно, история/прошлые значения
 *   матчатся по occurrence (occurrence 0/undefined матчит только записи с occurrence 0/undefined —
 *   legacy-логи читаются как первое вхождение). Поле `ambiguous` оставлено для совместимости
 *   и всегда false, ambiguousSlots всегда пуст, исключение дублей снято.
 */
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSet,
  StrengthSportWeek,
} from './strength-sport.types';
import { plannedSetsForExerciseSS } from './strength-sport-aggregates';
import { canonicalPlanLogs, isSkippedLog, normalizeLogOccurrence } from './strength-sport-plan-history.engine';
import type { SSessionSetLog } from './strength-sport-session-runner.engine';

export interface SessionRef {
  week: number;
  day: number;
}

export interface SlotActualHistory {
  weightKg: number;
  reps: number;
  rpe: number | null;
  week: number;
  day: number;
  setIndex: number;
}

export interface ExercisePreviousValues {
  exerciseId: string;
  /** Для каждого setIndex 0..setCount-1: последняя успешная запись строго более ранней сессии или null. */
  slots: Array<SlotActualHistory | null>;
  /** Нед/день самой поздней использованной записи (по ts, затем порядку) для статуса; null — истории нет. */
  source: { week: number; day: number } | null;
}

export interface PlannedSessionSlot {
  exerciseId: string;
  exerciseName: string;
  exIdx: number;
  setIndex: number;
  /** 0-based вхождение exerciseId в сессии (порядок упражнений); 0 — первое/единственное. */
  occurrence: number;
  plannedWeightKg: number;
  plannedReps: number;
  /** Реальный workSet плана (если слот взят из workSets, а не из legacy-фолбэка sets/weight/reps). */
  targetWorkSet?: StrengthSportSet;
  /** @deprecated дубли различаются occurrence; поле оставлено для совместимости и всегда false. */
  ambiguous: boolean;
}

export interface MissingPlannedSlot {
  exerciseId: string;
  exerciseName: string;
  exIdx: number;
  setIndex: number;
  /** 0-based вхождение exerciseId в сессии (ключ слота журнала: exerciseId|setIndex|occurrence). */
  occurrence: number;
  plannedWeightKg: number;
  plannedReps: number;
  targetWorkSet?: StrengthSportSet;
  /** Последняя успешная запись этого слота (то же occurrence) в строго более ранних сессиях; null — нет. */
  previous: SlotActualHistory | null;
}

export interface MissingPlannedSlotsResult {
  /** Все плановые слоты сессии, включая дубли exerciseId по occurrence (total === logged + missing.length). */
  total: number;
  /** Из них отмечены в каноническом журнале (planId+week+day+exerciseId+setIndex+occurrence), включая skipped. */
  logged: number;
  /** Неотмеченные слоты (с прошлым успешным значением, если оно есть). */
  missing: MissingPlannedSlot[];
  /** @deprecated дубли обрабатываются по occurrence; всегда пуст (совместимость формы результата). */
  ambiguousSlots: PlannedSessionSlot[];
  /** Честные предупреждения (сейчас пуст: дубли больше не исключаются). */
  warnings: string[];
}

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeSessionRef(ref: { week?: unknown; day?: unknown } | null | undefined): SessionRef | null {
  const week = finiteNum(ref?.week);
  const day = finiteNum(ref?.day);
  if (week === null || day === null) return null;
  return { week, day };
}

function findPlanWeek(plan: StrengthSportPlan | null | undefined, weekNo: number): StrengthSportWeek | undefined {
  const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const found = weeks.find((w) => Number(w?.week) === weekNo);
  if (found) return found;
  const idx = Math.trunc(weekNo) - 1;
  return idx >= 0 && idx < weeks.length ? weeks[idx] : undefined;
}

function findPlanSession(
  plan: StrengthSportPlan | null | undefined,
  ref: SessionRef,
): StrengthSportPlan['weeksData'][number]['sessions'][number] | undefined {
  const week = findPlanWeek(plan, ref.week);
  const list = Array.isArray(week?.sessions) ? week!.sessions : [];
  const found = list.find((s) => Number(s?.day) === ref.day);
  if (found) return found;
  const idx = Math.trunc(ref.day) - 1;
  return idx >= 0 && idx < list.length ? list[idx] : undefined;
}

/**
 * Канонические логи плана (та же политика, что sessionSummary/cycleReport/buildWeekProgress):
 * фильтр по planId (строковый) + дедуп слота planId|week|day|exerciseId|setIndex (+ `#occ`
 * при occurrence > 0): не-skipped > skipped; валидная нагрузка > больший ts > более поздняя
 * позиция. Вход не мутируется.
 */
export function historyLogsForPlan<T extends Partial<SSessionSetLog>>(
  plan: StrengthSportPlan | null | undefined,
  logs: T[] | null | undefined,
): T[] {
  return canonicalPlanLogs(plan, Array.isArray(logs) ? logs : []);
}

/** Строго ли сессия a раньше сессии b: week < b.week || (week === b.week && day < b.day). */
export function isSessionBefore(a: SessionRef, b: SessionRef): boolean {
  const aw = finiteNum(a?.week);
  const ad = finiteNum(a?.day);
  const bw = finiteNum(b?.week);
  const bd = finiteNum(b?.day);
  if (aw === null || ad === null || bw === null || bd === null) return false;
  return aw < bw || (aw === bw && ad < bd);
}

/**
 * Валидная успешная нагрузка записи с конечными week/day/setIndex → фактическое значение слота.
 * Пропуск (skipped: true) и промах (made !== true) прошлым значением не являются → null.
 */
function slotActualFromLog(log: Partial<SSessionSetLog>): SlotActualHistory | null {
  if (!log || typeof log !== 'object' || Array.isArray(log)) return null;
  if (isSkippedLog(log as { skipped?: unknown })) return null;
  if (log.made !== true) return null;
  const weightKg = finiteNum(log.actualWeightKg);
  const reps = finiteNum(log.actualReps);
  if (weightKg === null || weightKg < 0) return null;
  if (reps === null || reps <= 0) return null;
  const week = finiteNum(log.week);
  const day = finiteNum(log.day);
  const setIndex = finiteNum(log.setIndex);
  if (week === null || day === null || setIndex === null) return null;
  const rpe = finiteNum(log.rpe);
  return { weightKg, reps, rpe: rpe !== null ? rpe : null, week, day, setIndex };
}

interface SlotCandidate {
  actual: SlotActualHistory;
  ts: number; // -Infinity, если ts отсутствует/невалиден
  index: number; // позиция в переданной истории — тай-брейк при равном ts
}

function findLastActualCandidate(
  history: Array<Partial<SSessionSetLog>> | null | undefined,
  slot: { exerciseId: string; setIndex: number; occurrence?: number },
): SlotCandidate | null {
  const list = Array.isArray(history) ? history : [];
  const exId = String(slot?.exerciseId ?? '');
  const targetSet = finiteNum(slot?.setIndex);
  const targetOccurrence = normalizeLogOccurrence(slot?.occurrence);
  if (!exId || targetSet === null) return null;
  let best: SlotCandidate | null = null;
  for (let i = 0; i < list.length; i++) {
    const log = list[i];
    if (!log || typeof log !== 'object' || Array.isArray(log)) continue;
    if (String(log.exerciseId ?? '') !== exId) continue;
    // Матч по occurrence: 0/undefined матчит только 0/undefined (legacy = первое вхождение),
    // occurrence > 0 — только записи того же вхождения (дубли упражнения не смешиваются).
    if (normalizeLogOccurrence((log as { occurrence?: unknown }).occurrence) !== targetOccurrence) continue;
    const logSet = finiteNum(log.setIndex);
    if (logSet === null || logSet !== targetSet) continue;
    const actual = slotActualFromLog(log);
    if (!actual) continue;
    const tsRaw = finiteNum(log.ts);
    const ts = tsRaw === null ? -Infinity : tsRaw;
    const cand: SlotCandidate = { actual, ts, index: i };
    if (!best) {
      best = cand;
      continue;
    }
    let better: boolean;
    if (cand.ts !== best.ts) better = cand.ts > best.ts;
    else better = cand.index > best.index;
    if (better) best = cand;
  }
  return best;
}

/**
 * Последняя (по конечному ts, затем по порядку в history) УСПЕШНАЯ запись слота
 * (made === true, actualWeightKg >= 0, actualReps > 0) из переданной истории.
 * history ожидается канонической (см. historyLogsForPlan/logs) — дедуп уже выполнен.
 * Промахи (made:false) и пропуски (skipped:true) не возвращаются: как «прошлые значения»
 * они не подставляются. occurrence (опционально, default 0) различает дубли exerciseId.
 */
export function lastActualForSlot(
  history: Array<Partial<SSessionSetLog>> | null | undefined,
  slot: { exerciseId: string; setIndex: number; occurrence?: number },
): SlotActualHistory | null {
  const best = findLastActualCandidate(history, slot);
  return best ? { ...best.actual } : null;
}

/**
 * Прошлые успешные значения упражнения для слотов 0..setCount-1 текущей сессии
 * из СТРОГО более ранних сессий (канонические логи плана, тот же planId).
 * `occurrence` (опционально, default 0) — вхождение exerciseId в текущей сессии:
 * история матчится только по записям того же вхождения (0/undefined — legacy/первое).
 * Пропуски (skipped) и промахи не подставляются. Нет истории — slots заполнены null, source null.
 */
export function previousValuesForExercise(
  plan: StrengthSportPlan | null | undefined,
  logs: Array<Partial<SSessionSetLog>> | null | undefined,
  params: { week: number; day: number; exerciseId: string; setCount: number; occurrence?: number },
): ExercisePreviousValues {
  const exId = String(params?.exerciseId ?? '');
  const countRaw = finiteNum(params?.setCount);
  const count = countRaw !== null && countRaw > 0 ? Math.trunc(countRaw) : 0;
  const current = normalizeSessionRef(params);
  const occurrence = normalizeLogOccurrence(params?.occurrence);
  const slots: Array<SlotActualHistory | null> = new Array(count).fill(null);
  if (!current || !exId || count === 0) {
    return { exerciseId: exId, slots, source: null };
  }
  const canonical = historyLogsForPlan(plan, Array.isArray(logs) ? logs : []);
  const earlier = canonical.filter((e) => {
    const w = finiteNum(e.week);
    const d = finiteNum(e.day);
    if (w === null || d === null) return false;
    return isSessionBefore({ week: w, day: d }, current);
  });
  let sourceBest: { week: number; day: number; ts: number; index: number } | null = null;
  for (let setIndex = 0; setIndex < count; setIndex++) {
    const cand = findLastActualCandidate(earlier, { exerciseId: exId, setIndex, occurrence });
    if (!cand) continue;
    slots[setIndex] = { ...cand.actual };
    if (!sourceBest) {
      sourceBest = { week: cand.actual.week, day: cand.actual.day, ts: cand.ts, index: cand.index };
      continue;
    }
    const later = cand.ts !== sourceBest.ts ? cand.ts > sourceBest.ts : cand.index > sourceBest.index;
    if (later) {
      sourceBest = { week: cand.actual.week, day: cand.actual.day, ts: cand.ts, index: cand.index };
    }
  }
  return {
    exerciseId: exId,
    slots,
    source: sourceBest ? { week: sourceBest.week, day: sourceBest.day } : null,
  };
}

/** Legacy-сет из полей упражнения (как setsForExercise в StrengthSessionRunner). */
function legacySetForExercise(ex: StrengthSportExercise): StrengthSportSet {
  const nums = String(ex?.reps ?? '').match(/\d+/g);
  const parsedReps = nums && nums.length ? Number(nums[nums.length - 1]) : 0;
  const targetReps = parsedReps > 0 ? parsedReps : 1;
  return {
    reps: targetReps,
    rir: Number(ex?.rir) || 0,
    weight: Number(ex?.weight) || 0,
  };
}

/**
 * Плановые рабочие слоты сессии (без warmupSets) в порядке упражнений и сетов.
 * Число сетов — единая политика plannedSetsForExerciseSS: workSets.length (даже [] → 0),
 * иначе целое sets >= 0. Для каждого слота вес/повторы — из workSets[i] (или legacy-полей
 * упражнения — как recordSet/рендерер раннера). Дубли exerciseId получают occurrence
 * (0-based номер вхождения в порядке упражнений сессии; счётчик растёт для каждого
 * упражнения с этим id, даже если у него 0 сетов — как в UI раннера); ambiguous всегда false.
 */
export function plannedSlotsForSession(
  plan: StrengthSportPlan | null | undefined,
  ref: SessionRef,
): PlannedSessionSlot[] {
  const current = normalizeSessionRef(ref);
  if (!current) return [];
  const session = findPlanSession(plan, current);
  if (!session) return [];
  const exercises = Array.isArray(session.exercises) ? session.exercises : [];
  const seenById = new Map<string, number>();
  const out: PlannedSessionSlot[] = [];
  exercises.forEach((ex, exIdx) => {
    if (!ex || typeof ex !== 'object') return;
    const exId = String(ex.id ?? '');
    const occurrence = seenById.get(exId) ?? 0;
    seenById.set(exId, occurrence + 1);
    const exName = String(ex.name ?? '') || exId;
    const count = plannedSetsForExerciseSS(ex);
    if (count <= 0) return;
    const workSets = Array.isArray(ex.workSets) ? ex.workSets : null;
    const legacy = legacySetForExercise(ex);
    for (let setIndex = 0; setIndex < count; setIndex++) {
      const rawWs = workSets ? workSets[setIndex] : undefined;
      const ws: StrengthSportSet = rawWs && typeof rawWs === 'object' ? rawWs : legacy;
      const plannedWeightKg = Math.max(0, Number(ws?.weight) || 0);
      const plannedReps = Math.max(0, Math.round(Number(ws?.reps) || 0));
      const slot: PlannedSessionSlot = {
        exerciseId: exId,
        exerciseName: exName,
        exIdx,
        setIndex,
        occurrence,
        plannedWeightKg,
        plannedReps,
        ambiguous: false,
      };
      if (rawWs && typeof rawWs === 'object') slot.targetWorkSet = rawWs;
      out.push(slot);
    }
  });
  return out;
}

/**
 * Неотмеченные плановые слоты текущей сессии по каноническим логам плана
 * (отметка = запись planId+week+day+exerciseId+setIndex+occurrence; skipped-запись тоже
 * закрывает слот). total/logged/missing считаются по всем слотам, включая дубли exerciseId
 * (различаются occurrence). Для каждого missing — последняя успешная запись того же
 * вхождения из строго более ранних сессий (previous; skipped/промах не подставляются) или null.
 * ambiguousSlots всегда пуст, warnings пуст (дубли больше не исключаются).
 */
export function missingPlannedSlots(
  plan: StrengthSportPlan | null | undefined,
  logs: Array<Partial<SSessionSetLog>> | null | undefined,
  ref: SessionRef,
): MissingPlannedSlotsResult {
  const current = normalizeSessionRef(ref);
  const planned = plannedSlotsForSession(plan, ref);
  if (!current) {
    return { total: 0, logged: 0, missing: [], ambiguousSlots: [], warnings: [] };
  }
  const canonical = historyLogsForPlan(plan, Array.isArray(logs) ? logs : []);
  const currentWeek = current.week;
  const currentDay = current.day;
  const loggedKeys = new Set<string>();
  for (const e of canonical) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) continue;
    const w = finiteNum(e.week);
    const d = finiteNum(e.day);
    if (w === null || d === null || w !== currentWeek || d !== currentDay) continue;
    const exId = String(e.exerciseId ?? '');
    const setIdx = finiteNum(e.setIndex);
    if (!exId || setIdx === null || !Number.isInteger(setIdx) || setIdx < 0) continue;
    const occ = normalizeLogOccurrence((e as { occurrence?: unknown }).occurrence);
    loggedKeys.add(`${exId}|${setIdx}|${occ}`);
  }
  const earlier = canonical.filter((e) => {
    const w = finiteNum(e.week);
    const d = finiteNum(e.day);
    if (w === null || d === null) return false;
    return isSessionBefore({ week: w, day: d }, current);
  });
  const missing: MissingPlannedSlot[] = [];
  let total = 0;
  let logged = 0;
  for (const slot of planned) {
    total += 1;
    if (loggedKeys.has(`${slot.exerciseId}|${slot.setIndex}|${slot.occurrence}`)) {
      logged += 1;
      continue;
    }
    const previous = lastActualForSlot(earlier, {
      exerciseId: slot.exerciseId,
      setIndex: slot.setIndex,
      occurrence: slot.occurrence,
    });
    const row: MissingPlannedSlot = {
      exerciseId: slot.exerciseId,
      exerciseName: slot.exerciseName,
      exIdx: slot.exIdx,
      setIndex: slot.setIndex,
      occurrence: slot.occurrence,
      plannedWeightKg: slot.plannedWeightKg,
      plannedReps: slot.plannedReps,
      previous,
    };
    if (slot.targetWorkSet) row.targetWorkSet = slot.targetWorkSet;
    missing.push(row);
  }
  return { total, logged, missing, ambiguousSlots: [], warnings: [] };
}
