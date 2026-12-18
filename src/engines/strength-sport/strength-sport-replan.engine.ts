/**
 * strength-sport-replan.engine.ts — «пересборка остатка плана по факту журнала» (волна 14, P1-3).
 *
 * Паритет с BB replanBBMesoFromFact (src/engines/bb/bb-replan.engine.ts): прожитые недели
 * не переписываются, остаток пересобирается от фактического пика. Для ТА/стронга структура
 * плана не пересобирается: остаток (недели > completedThroughWeek) масштабируется по факту
 * e1RM прожитых недель — только веса/pct уже существующих упражнений и сетов.
 *
 * Контракт:
 * - входы plan/logs не мутируются (глубокий клон через structuredClone с JSON-фолбэком);
 * - недели с номером <= completedThroughWeek заморожены и не меняются вообще;
 * - коэффициент = лучший факт e1RM (made === true, вес/повторы > 0) / плановый лучший e1RM
 *   прожитых недель того же упражнения (workSets плана с weight > 0 и reps > 0);
 * - эвристика приложения (не медицинская норма): кламп коэффициента ×0.85..×1.15,
 *   ±0.005 от 1 — не меняем; веса округляются до 2.5 кг (как builder/замена), 0 остаётся 0;
 * - pct пересчитывается пропорционально Math.round(oldPct * factor) только если oldPct > 0;
 * - sets/reps/rir/tempo/restSeconds/distanceM/timeCapS/фазы/deload/taper не меняются,
 *   новых упражнений/сетов нет; недельные totalSets/totalTonnage пересчитываются
 *   через recomputeWeekTotals только у изменённых будущих недель;
 * - completedThroughWeek: целое > 0 (кламп сверху к plan.weeks) либо, если не задано,
 *   максимальная неделя плана с валидными записями planId === plan.id;
 * - журнал до определения прожитых недель и расчёта факта приводится к каноническому
 *   виду canonicalPlanLogs (planId + дедуп слота: валидная нагрузка > больший ts > позиция):
 *   дубли повторно/исправленного сета не завышают фактический e1RM; для факта невалидная
 *   нагрузка (NaN/0) не перебивает валидную положительную запись того же слота;
 * - повторный вызов на уже пересобранный план с той же completedThroughWeek — no-op:
 *   маркер в rationale (одна строка-итог) не даёт масштабировать остаток дважды.
 *   Пересборка после ДРУГОЙ completedThroughWeek считается от текущих весов прожитых
 *   недель (отдельного baseline-снимка в типах плана нет — не плодим поля).
 */
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSet,
  StrengthSportWeek,
} from './strength-sport.types';
import type { SSessionSetLog } from './strength-sport-session-runner.engine';
import { estimateE1RM } from './strength-sport-session-runner.engine';
import { canonicalPlanLogs } from './strength-sport-plan-history.engine';
import { recomputeWeekTotals } from './strength-sport-aggregates';

export interface ReplanOpts {
  /**
   * Последняя прожитая неделя плана (1-based, целое > 0).
   * Если не задана — определяется по журналу: максимальная неделя плана с валидными записями.
   * Значение > plan.weeks клампится к plan.weeks; 0/отрицательное/нецелое/NaN → ok:false.
   */
  completedThroughWeek?: number;
}

export interface ReplanResult {
  ok: boolean;
  /** Глубокая копия плана: прожитые недели не изменены, остаток пересобран (вход не мутируется). */
  plan?: StrengthSportPlan;
  changedWeeks: number[];
  changedExercises: string[];
  warnings: string[];
  note?: string;
  error?: string;
}

/** Эвристика приложения (не медицинская норма): предел масштабирования весов остатка по факту. */
const FACTOR_MIN = 0.85;
const FACTOR_MAX = 1.15;
/** В пределах ±0.5% факт считается совпавшим с планом — веса не трогаем. */
const FACTOR_EPS = 0.005;
const PLATE_STEP_KG = 2.5;
/** Маркер-префикс строки rationale: по нему повторный вызов с той же completedThroughWeek — no-op. */
const REPLAN_MARKER_PREFIX = 'Остаток пересобран по факту журнала после нед ';
const REPLAN_NOTE =
  'Эвристика приложения (не медицинская норма): коэффициент = лучший факт e1RM / плановый e1RM прожитых недель, кламп ×0.85..×1.15, округление до 2.5 кг; прожитые недели не изменены.';

type ReplanDecision =
  | {
      status: 'applied';
      factor: number;
      rawFactor: number;
      clamped: boolean;
      actualBest: number;
      plannedBest: number;
    }
  | { status: 'near'; rawFactor: number; actualBest: number; plannedBest: number }
  | { status: 'no_planned'; actualBest: number };

interface FutureWeekRef {
  week: number;
  weekObj: StrengthSportWeek;
}

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function fmtNumber(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clonePlan(plan: StrengthSportPlan): StrengthSportPlan {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(plan);
    } catch {
      // План — сериализуемые данные; ниже JSON-фолбэк.
    }
  }
  return JSON.parse(JSON.stringify(plan)) as StrengthSportPlan;
}

function fail(error: string): ReplanResult {
  return { ok: false, changedWeeks: [], changedExercises: [], warnings: [], error };
}

/** Валидные записи журнала этого плана: planId === plan.id, целая неделя >= 1, конечные нагрузка/повторы. */
function filterPlanLogs(
  plan: StrengthSportPlan,
  logs: Array<Partial<SSessionSetLog>> | null | undefined,
): Array<Partial<SSessionSetLog>> {
  const planId = plan.id === undefined || plan.id === null ? '' : String(plan.id);
  const list = Array.isArray(logs) ? logs : [];
  const out: Array<Partial<SSessionSetLog>> = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = raw as Partial<SSessionSetLog>;
    if (String(entry.planId ?? '') !== planId) continue;
    const week = finiteNum(entry.week);
    if (week === null || !Number.isInteger(week) || week < 1) continue;
    const loadWeight = finiteNum(entry.actualWeightKg);
    const loadReps = finiteNum(entry.actualReps);
    if (loadWeight === null || loadReps === null) continue;
    out.push(entry);
  }
  return out;
}

/** Положительная нагрузка для факта e1RM: конечные вес > 0 и повторы > 0. */
function hasPositiveReplanLoad(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const entry = raw as Partial<SSessionSetLog>;
  const loadWeight = finiteNum(entry.actualWeightKg);
  const loadReps = finiteNum(entry.actualReps);
  return loadWeight !== null && loadReps !== null && loadWeight > 0 && loadReps > 0;
}

function planWeekNumbers(plan: StrengthSportPlan): number[] {
  const out: number[] = [];
  for (const wk of Array.isArray(plan.weeksData) ? plan.weeksData : []) {
    if (!wk || typeof wk !== 'object') continue;
    const wn = finiteNum((wk as StrengthSportWeek).week);
    if (wn !== null && Number.isInteger(wn) && wn >= 1) out.push(wn);
  }
  return out;
}

function hasReplanMarker(rationale: unknown, completedThroughWeek: number): boolean {
  if (!Array.isArray(rationale)) return false;
  const prefix = `${REPLAN_MARKER_PREFIX}${completedThroughWeek}:`;
  return rationale.some((line) => typeof line === 'string' && line.startsWith(prefix));
}

function exerciseHasPositiveWeight(ex: StrengthSportExercise): boolean {
  const own = finiteNum(ex.weight);
  if (own !== null && own > 0) return true;
  for (const ws of Array.isArray(ex.workSets) ? ex.workSets : []) {
    const w = ws && typeof ws === 'object' ? finiteNum(ws.weight) : null;
    if (w !== null && w > 0) return true;
  }
  for (const ws of Array.isArray(ex.warmupSets) ? ex.warmupSets : []) {
    const w = ws && typeof ws === 'object' ? finiteNum(ws.weight) : null;
    if (w !== null && w > 0) return true;
  }
  return false;
}

/** Новый вес, округлённый до 2.5 кг, или null если менять нечего (0/нечисло/округление не изменило). */
function scaleWeightIfChanged(oldRaw: unknown, factor: number): number | null {
  const old = finiteNum(oldRaw);
  if (old === null || !(old > 0)) return null;
  const next = Math.max(0, Math.round((old * factor) / PLATE_STEP_KG) * PLATE_STEP_KG);
  return next !== old ? next : null;
}

/**
 * Применить factor к весам упражнения в будущей неделе (workSets/exercise.weight/warmupSets)
 * и пропорционально пересчитать существующий pct > 0. Если ни один вес реально не изменился —
 * упражнение не трогаем (в т.ч. pct), возвращаем false.
 */
function applyFactorToExercise(ex: StrengthSportExercise, factor: number): boolean {
  const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
  const warmupSets = Array.isArray(ex.warmupSets) ? ex.warmupSets : [];
  const workNext = workSets.map((ws) =>
    ws && typeof ws === 'object' ? scaleWeightIfChanged(ws.weight, factor) : null,
  );
  const warmupNext = warmupSets.map((ws) =>
    ws && typeof ws === 'object' ? scaleWeightIfChanged(ws.weight, factor) : null,
  );
  const exWeightNext = scaleWeightIfChanged(ex.weight, factor);
  const anyWeightChanged =
    exWeightNext !== null || workNext.some((v) => v !== null) || warmupNext.some((v) => v !== null);
  if (!anyWeightChanged) return false;

  const scalePct = (set: StrengthSportSet): void => {
    if (!set || typeof set !== 'object') return;
    const pct = finiteNum(set.pct);
    if (pct === null || !(pct > 0)) return;
    const nextPct = Math.round(pct * factor);
    if (nextPct !== set.pct) set.pct = nextPct;
  };

  workSets.forEach((ws, i) => {
    if (!ws || typeof ws !== 'object') return;
    const nw = workNext[i];
    if (nw !== null) ws.weight = nw;
    scalePct(ws);
  });
  warmupSets.forEach((ws, i) => {
    if (!ws || typeof ws !== 'object') return;
    const nw = warmupNext[i];
    if (nw !== null) ws.weight = nw;
    scalePct(ws);
  });
  if (exWeightNext !== null) ex.weight = exWeightNext;
  return true;
}

function exerciseLabel(id: string, name: string | undefined, factNameById: Map<string, string>): string {
  const label = (name && name.trim()) || factNameById.get(id) || '';
  if (!label || label === id) return `упражнение ${id}`;
  return `упражнение ${label} (${id})`;
}

/**
 * Пересобрать ТОЛЬКО остаток плана ТА/стронга (недели > completedThroughWeek) по факту
 * журнала прожитых недель. Чистая функция: plan/logs не мутируются, без Date/random.
 */
export function replanRemainder(
  plan: StrengthSportPlan | null | undefined,
  logs: Array<Partial<SSessionSetLog>> | null | undefined,
  opts?: ReplanOpts,
): ReplanResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData) || plan.weeksData.length === 0) {
    return fail('Нет плана для пересборки: plan пуст или без weeksData');
  }

  const planWeeks = planWeekNumbers(plan);
  const planWeekSet = new Set(planWeeks);
  const rawLogs: Array<Partial<SSessionSetLog>> = Array.isArray(logs) ? logs : [];
  // Канонические записи (canonicalPlanLogs): фильтр planId + дедуп слота/id до определения
  // прожитых недель и расчёта факта. Дубли одного сета с разными id/ts не завышают e1RM.
  const planLogs = filterPlanLogs(plan, canonicalPlanLogs(plan, rawLogs));
  // Для факта e1RM «валидная нагрузка» — положительные вес/повторы: canonicalPlanLogs
  // считает конечный 0 валидной нагрузкой (loadValid), поэтому дубль с нулевой/NaN
  // нагрузкой не должен перебивать валидную запись того же слота.
  const positivePlanLogs = filterPlanLogs(plan, canonicalPlanLogs(plan, rawLogs.filter(hasPositiveReplanLoad)));

  let completedThroughWeek: number;
  const rawOpt = opts?.completedThroughWeek;
  if (rawOpt !== undefined) {
    const n = finiteNum(rawOpt);
    if (n === null || !Number.isInteger(n) || n <= 0) {
      return fail(`Некорректная completedThroughWeek: ${String(rawOpt)} (нужно целое > 0)`);
    }
    const declared = finiteNum(plan.weeks);
    const maxPlanWeek = planWeeks.length ? Math.max(...planWeeks) : 0;
    const totalWeeks = declared !== null && declared > 0 ? Math.trunc(declared) : maxPlanWeek;
    completedThroughWeek = totalWeeks > 0 ? Math.min(n, totalWeeks) : n;
  } else {
    let maxWeek = 0;
    for (const entry of planLogs) {
      const w = finiteNum(entry.week);
      if (w === null || !Number.isInteger(w) || !planWeekSet.has(w)) continue;
      if (w > maxWeek) maxWeek = w;
    }
    if (maxWeek <= 0) {
      return fail('Нет валидных записей журнала по плану — не удалось определить прожитые недели');
    }
    completedThroughWeek = maxWeek;
  }

  const inLivedWeek = (entry: Partial<SSessionSetLog>): boolean => {
    const w = finiteNum(entry.week);
    return w !== null && Number.isInteger(w) && w >= 1 && w <= completedThroughWeek && planWeekSet.has(w);
  };
  const livedLogs = planLogs.filter(inLivedWeek);
  if (livedLogs.length === 0) {
    return fail(`Нет валидных записей журнала по плану в прожитых неделях (1–${completedThroughWeek})`);
  }
  const livedPositiveLogs = positivePlanLogs.filter(inLivedWeek);

  const copy = clonePlan(plan);

  if (hasReplanMarker(copy.rationale, completedThroughWeek)) {
    return {
      ok: true,
      plan: copy,
      changedWeeks: [],
      changedExercises: [],
      warnings: [],
      note: `Эвристика приложения: план уже пересобран по факту журнала после нед ${completedThroughWeek} — повторное масштабирование не применено.`,
    };
  }

  const futureWeeksRef: FutureWeekRef[] = [];
  for (let i = 0; i < copy.weeksData.length; i++) {
    const wk = copy.weeksData[i] as StrengthSportWeek | null | undefined;
    if (!wk || typeof wk !== 'object') continue;
    const wn = finiteNum(wk.week);
    if (wn === null || !Number.isInteger(wn)) continue;
    if (wn > completedThroughWeek) futureWeeksRef.push({ week: wn, weekObj: wk });
  }
  if (futureWeeksRef.length === 0) {
    return {
      ok: true,
      plan: copy,
      changedWeeks: [],
      changedExercises: [],
      warnings: [],
      note: `Эвристика приложения: будущих недель после нед ${completedThroughWeek} нет — пересобирать нечего.`,
    };
  }

  // Карта будущих упражнений (для фильтра «встречается и в логах, и в будущих неделях» и предупреждений).
  const futureExerciseIds = new Set<string>();
  const futureWeightedIds = new Set<string>();
  const futureWeeksById = new Map<string, Set<number>>();
  const displayNameById = new Map<string, string>();
  for (const { week: wkNo, weekObj } of futureWeeksRef) {
    for (const sess of Array.isArray(weekObj.sessions) ? weekObj.sessions : []) {
      if (!sess || typeof sess !== 'object') continue;
      for (const ex of Array.isArray(sess.exercises) ? sess.exercises : []) {
        if (!ex || typeof ex !== 'object') continue;
        const id = String(ex.id ?? '');
        if (!id) continue;
        futureExerciseIds.add(id);
        const nm = typeof ex.name === 'string' ? ex.name.trim() : '';
        if (nm && !displayNameById.has(id)) displayNameById.set(id, nm);
        if (exerciseHasPositiveWeight(ex)) futureWeightedIds.add(id);
        let weeks = futureWeeksById.get(id);
        if (!weeks) {
          weeks = new Set<number>();
          futureWeeksById.set(id, weeks);
        }
        weeks.add(wkNo);
      }
    }
  }

  // Факт прожитых недель: made === true, конечные actualWeightKg > 0 и actualReps > 0.
  const actualBestById = new Map<string, number>();
  const factNameById = new Map<string, string>();
  for (const entry of livedPositiveLogs) {
    if (entry.made !== true) continue;
    const id = String(entry.exerciseId ?? '');
    if (!id) continue;
    const w = finiteNum(entry.actualWeightKg);
    const r = finiteNum(entry.actualReps);
    if (w === null || r === null || !(w > 0) || !(r > 0)) continue;
    const e1 = estimateE1RM(w, r);
    if (!(e1 > 0)) continue;
    if (e1 > (actualBestById.get(id) ?? 0)) actualBestById.set(id, e1);
    const nm = typeof entry.exerciseName === 'string' ? entry.exerciseName.trim() : '';
    if (nm && !factNameById.has(id)) factNameById.set(id, nm);
  }

  // Плановый лучший e1RM прожитых недель по workSets: только weight > 0 и reps > 0.
  const plannedBestById = new Map<string, number>();
  for (const wk of copy.weeksData) {
    if (!wk || typeof wk !== 'object') continue;
    const wn = finiteNum(wk.week);
    if (wn === null || !Number.isInteger(wn) || wn < 1 || wn > completedThroughWeek) continue;
    for (const sess of Array.isArray(wk.sessions) ? wk.sessions : []) {
      if (!sess || typeof sess !== 'object') continue;
      for (const ex of Array.isArray(sess.exercises) ? sess.exercises : []) {
        if (!ex || typeof ex !== 'object') continue;
        const id = String(ex.id ?? '');
        if (!id || !actualBestById.has(id)) continue;
        let best = plannedBestById.get(id) ?? 0;
        for (const ws of Array.isArray(ex.workSets) ? ex.workSets : []) {
          if (!ws || typeof ws !== 'object') continue;
          const w = finiteNum(ws.weight);
          const r = finiteNum(ws.reps);
          if (w === null || r === null || !(w > 0) || !(r > 0)) continue;
          const e1 = estimateE1RM(w, r);
          if (e1 > best) best = e1;
        }
        if (best > 0) plannedBestById.set(id, best);
      }
    }
  }

  const decisionsById = new Map<string, ReplanDecision>();
  const factorById = new Map<string, number>();
  for (const id of Array.from(actualBestById.keys()).sort(compareIds)) {
    if (!futureExerciseIds.has(id)) continue;
    const actualBest = actualBestById.get(id) ?? 0;
    const plannedBest = plannedBestById.get(id) ?? 0;
    if (!(plannedBest > 0)) {
      decisionsById.set(id, { status: 'no_planned', actualBest });
      continue;
    }
    // Нормализуем шум плавающей точки (1.1000000000000003 → 1.1) до клампа/порогов/округлений.
    const rawFactor = Math.round((actualBest / plannedBest) * 1e6) / 1e6;
    const clamped = rawFactor < FACTOR_MIN || rawFactor > FACTOR_MAX;
    const factor = clamped ? Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, rawFactor)) : rawFactor;
    if (Math.abs(factor - 1) <= FACTOR_EPS) {
      decisionsById.set(id, { status: 'near', rawFactor, actualBest, plannedBest });
      continue;
    }
    factorById.set(id, factor);
    decisionsById.set(id, { status: 'applied', factor, rawFactor, clamped, actualBest, plannedBest });
  }

  const appliedWeeksById = new Map<string, Set<number>>();
  const changedWeeksSet = new Set<number>();
  const changedExercisesSet = new Set<string>();
  for (const ref of futureWeeksRef) {
    let weekChanged = false;
    for (const sess of Array.isArray(ref.weekObj.sessions) ? ref.weekObj.sessions : []) {
      if (!sess || typeof sess !== 'object') continue;
      for (const ex of Array.isArray(sess.exercises) ? sess.exercises : []) {
        if (!ex || typeof ex !== 'object') continue;
        const id = String(ex.id ?? '');
        const factor = factorById.get(id);
        if (factor === undefined) continue;
        if (!applyFactorToExercise(ex, factor)) continue;
        weekChanged = true;
        changedExercisesSet.add(id);
        let set = appliedWeeksById.get(id);
        if (!set) {
          set = new Set<number>();
          appliedWeeksById.set(id, set);
        }
        set.add(ref.week);
      }
    }
    if (weekChanged) {
      recomputeWeekTotals(ref.weekObj);
      changedWeeksSet.add(ref.week);
    }
  }

  const changedWeeks = Array.from(changedWeeksSet).sort((a, b) => a - b);
  const changedExercises = Array.from(changedExercisesSet).sort(compareIds);

  const warnings: string[] = [];
  const sortedWeeksOf = (id: string): number[] => {
    const set = futureWeeksById.get(id);
    return set ? Array.from(set).sort((a, b) => a - b) : [];
  };
  for (const id of Array.from(decisionsById.keys()).sort(compareIds)) {
    const decision = decisionsById.get(id) as ReplanDecision;
    const label = exerciseLabel(id, displayNameById.get(id), factNameById);
    if (decision.status === 'applied') {
      const weeksSet = appliedWeeksById.get(id);
      const weeks = weeksSet ? Array.from(weeksSet).sort((a, b) => a - b) : [];
      const clampSuffix = decision.clamped
        ? ` (сырой ×${fmtNumber(decision.rawFactor)}, кламп эвристики ${FACTOR_MIN}..${FACTOR_MAX})`
        : '';
      if (weeks.length > 0) {
        warnings.push(
          `нед ${weeks.join(', ')}: ${label} — факт e1RM ${round1(decision.actualBest)} кг vs план ${round1(decision.plannedBest)} кг → ×${fmtNumber(decision.factor)}${clampSuffix}`,
        );
      } else {
        warnings.push(
          `${label}: факт e1RM ${round1(decision.actualBest)} кг vs план ${round1(decision.plannedBest)} кг → ×${fmtNumber(decision.factor)}${clampSuffix} — в будущих неделях нет ненулевых весов, вес не изменён`,
        );
      }
    } else if (decision.status === 'near') {
      const weeks = sortedWeeksOf(id);
      const weekPrefix = weeks.length > 0 ? `нед ${weeks.join(', ')}: ` : '';
      warnings.push(
        `${weekPrefix}${label} — факт e1RM ${round1(decision.actualBest)} кг ≈ план ${round1(decision.plannedBest)} кг (×${fmtNumber(decision.rawFactor)}) — вес оставлен без изменений`,
      );
    } else {
      warnings.push(
        `${label}: плановый e1RM прожитых недель = 0 (нет внешней нагрузки) — пропущено, факт e1RM ${round1(decision.actualBest)} кг`,
      );
    }
  }
  const noFactIds = Array.from(futureWeightedIds)
    .filter((id) => !actualBestById.has(id))
    .sort(compareIds);
  if (noFactIds.length > 0) {
    warnings.push(`нет факта по упражнениям: ${noFactIds.join(', ')} — оставлены плановые веса`);
  }

  if (changedWeeks.length > 0) {
    const line = `${REPLAN_MARKER_PREFIX}${completedThroughWeek}: изменено упражнений ${changedExercises.length}, недель ${changedWeeks.join(', ')} (эвристика приложения; прожитые недели не тронуты)`;
    if (Array.isArray(copy.rationale)) copy.rationale.push(line);
    else copy.rationale = [line];
    return { ok: true, plan: copy, changedWeeks, changedExercises, warnings, note: REPLAN_NOTE };
  }

  return {
    ok: true,
    plan: copy,
    changedWeeks,
    changedExercises,
    warnings,
    note: `Эвристика приложения: изменений в остатке после нед ${completedThroughWeek} нет — веса и rationale не тронуты.`,
  };
}
