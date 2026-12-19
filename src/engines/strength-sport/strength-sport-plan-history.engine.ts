/**
 * strength-sport-plan-history.engine.ts — чистые расчёты верхнего уровня плана ТА/стронга:
 * история правок (undo/redo), сдвиг дат цикла, прогресс недель по журналу сессий
 * и сравнение недель по workSets.
 *
 * Без DOM/localStorage/Date.now: снимки плана глубоко клонируются, вход не мутируется.
 * Даты — только локальный ISO-канон (core/local-date), без new Date('YYYY-MM-DD').
 *
 * Политика F-5 (event-сеты, см. strength-sport-event-units.engine.ts): силовой тоннаж
 * (tonnagePlannedKg/tonnageDoneKg buildWeekProgress, tonnageKg comparePlanWeeks) считается
 * только по обычным workSets/логам; event-сеты плана (конечные distanceM/timeCapS>0) и
 * event-записи журнала (конечные actualDistanceM/actualTimeSec>0) дают сеты/попытки/made/
 * adherence (закрывают слоты), но 0 тоннажа. Проверки локальные: импорт event-units создал бы
 * цикл plan-history → event-units → plan-history.
 */
import { isIsoDate, shiftIsoDate } from '../../core/local-date';
import { plannedSetsForExerciseSS, plannedTonnageForExerciseSS } from './strength-sport-aggregates';
import type { StrengthSportPlan, StrengthSportWeek } from './strength-sport.types';
import type { SSessionSetLog } from './strength-sport-session-runner.engine';

export { plannedSetsForExerciseSS, plannedTonnageForExerciseSS } from './strength-sport-aggregates';

export interface SSPlanHistory {
  past: StrengthSportPlan[];
  future: StrengthSportPlan[];
}

/** Глубокий клон снимка плана (безопасно хранить в истории и возвращать наружу). */
export function clonePlanSnapshot(plan: StrengthSportPlan): StrengthSportPlan {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(plan);
    } catch {
      // План — сериализуемые данные; ниже JSON-фолбэк.
    }
  }
  return JSON.parse(JSON.stringify(plan)) as StrengthSportPlan;
}

function historyLimit(limit: number): number {
  const n = Math.trunc(Number(limit));
  return Number.isFinite(n) && n >= 1 ? n : 20;
}

function normalizeHistory(h: Partial<SSPlanHistory> | null | undefined): SSPlanHistory {
  return {
    past: Array.isArray(h?.past) ? (h!.past as StrengthSportPlan[]) : [],
    future: Array.isArray(h?.future) ? (h!.future as StrengthSportPlan[]) : [],
  };
}

export function createPlanHistory(): SSPlanHistory {
  return { past: [], future: [] };
}

export function canUndoPlanHistory(h: SSPlanHistory | null | undefined): boolean {
  return !!(h && Array.isArray(h.past) && h.past.length > 0);
}

export function canRedoPlanHistory(h: SSPlanHistory | null | undefined): boolean {
  return !!(h && Array.isArray(h.future) && h.future.length > 0);
}

/**
 * Зафиксировать снимок «до правки» в past и очистить future (новая ветка).
 * Входное состояние и снимок не мутируются.
 */
export function recordPlanHistory(h: SSPlanHistory, snapshotBefore: StrengthSportPlan, limit = 20): SSPlanHistory {
  const base = normalizeHistory(h);
  if (!snapshotBefore || typeof snapshotBefore !== 'object') {
    return { past: [...base.past], future: [] };
  }
  const cap = historyLimit(limit);
  const past = [...base.past, clonePlanSnapshot(snapshotBefore)].slice(-cap);
  return { past, future: [] };
}

/**
 * Шаг назад: последний снимок из past становится планом, текущий план — в future.
 * Пустая история или невалидный текущий план → plan: null, состояние не тронуто.
 */
export function undoPlanHistory(
  h: SSPlanHistory,
  currentPlan: StrengthSportPlan,
  limit = 20,
): { state: SSPlanHistory; plan: StrengthSportPlan | null } {
  const base = normalizeHistory(h);
  if (!base.past.length || !currentPlan || typeof currentPlan !== 'object') {
    return { state: { past: [...base.past], future: [...base.future] }, plan: null };
  }
  const cap = historyLimit(limit);
  const target = base.past[base.past.length - 1];
  const past = base.past.slice(0, -1);
  const future = [...base.future, clonePlanSnapshot(currentPlan)].slice(-cap);
  return {
    state: { past: [...past], future },
    plan: clonePlanSnapshot(target),
  };
}

/** Шаг вперёд: последний снимок из future становится планом, текущий план — в past. */
export function redoPlanHistory(
  h: SSPlanHistory,
  currentPlan: StrengthSportPlan,
  limit = 20,
): { state: SSPlanHistory; plan: StrengthSportPlan | null } {
  const base = normalizeHistory(h);
  if (!base.future.length || !currentPlan || typeof currentPlan !== 'object') {
    return { state: { past: [...base.past], future: [...base.future] }, plan: null };
  }
  const cap = historyLimit(limit);
  const target = base.future[base.future.length - 1];
  const future = base.future.slice(0, -1);
  const past = [...base.past, clonePlanSnapshot(currentPlan)].slice(-cap);
  return {
    state: { past, future: [...future] },
    plan: clonePlanSnapshot(target),
  };
}

/** Валидная ISO-дата старта плана или null. */
export function planStartDateIso(plan: StrengthSportPlan | null | undefined): string | null {
  const start = plan?.inputSnapshot?.startDate;
  return typeof start === 'string' && isIsoDate(start) ? start : null;
}

/**
 * Сдвинуть весь цикл на `days` дней: startDate, competitionDate (если валидный ISO)
 * и даты сессий (только уже заданные валидные ISO — отсутствующие не выдумываем).
 * Возвращает новый план; исходный не мутируется. Невалидный вход → null.
 */
export function shiftPlanDates(plan: StrengthSportPlan, days: number): StrengthSportPlan | null {
  if (!plan || typeof plan !== 'object') return null;
  if (typeof days !== 'number' || !Number.isInteger(days) || days === 0 || Math.abs(days) > 366) return null;
  const start = planStartDateIso(plan);
  if (!start) return null;
  const nextStart = shiftIsoDate(start, days);
  if (!isIsoDate(nextStart)) return null;

  const copy = clonePlanSnapshot(plan);
  if (!copy.inputSnapshot) return null;
  copy.inputSnapshot.startDate = nextStart;

  const comp = copy.inputSnapshot.competitionDate;
  if (typeof comp === 'string' && isIsoDate(comp)) {
    const nextComp = shiftIsoDate(comp, days);
    if (!isIsoDate(nextComp)) return null;
    copy.inputSnapshot.competitionDate = nextComp;
  }

  for (const wk of Array.isArray(copy.weeksData) ? copy.weeksData : []) {
    for (const sess of Array.isArray(wk.sessions) ? wk.sessions : []) {
      if (typeof sess.date === 'string' && isIsoDate(sess.date)) {
        const nextDate = shiftIsoDate(sess.date, days);
        if (!isIsoDate(nextDate)) return null;
        sess.date = nextDate;
      }
    }
  }

  return isIsoDate(copy.inputSnapshot.startDate) ? copy : null;
}

export interface SSWeekProgress {
  week: number;
  phase: string;
  deload: boolean;
  taper: boolean;
  plannedSets: number;
  /** Закрытые слоты: уникальные канонические записи недели, включая skipped (слот отмечен). */
  doneSets: number;
  /** Пропущенные слоты (skipped: true): закрывают слот, но не являются попыткой. */
  skippedSets: number;
  /** Сделанные попытки (made === true, без skipped). */
  madeSets: number;
  /** doneSets/plannedSets, %: закрытые слоты (включая skipped) / план. */
  donePct: number;
  /** madeSets / попытки (doneSets − skippedSets), %: skipped не разбавляет make. */
  madePct: number;
  tonnagePlannedKg: number;
  tonnageDoneKg: number;
}

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/**
 * Нормализованное вхождение упражнения с одним exerciseId в сессии (0-based):
 * целое >= 0; 0/undefined/NaN/отрицательное → 0 (первое/единственное вхождение).
 */
export function normalizeLogOccurrence(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

/** true — запись слота помечена как пропуск (skipped: true): закрывает слот, но не является попыткой. */
export function isSkippedLog(log: { skipped?: unknown } | null | undefined): boolean {
  return !!log && typeof log === 'object' && (log as { skipped?: unknown }).skipped === true;
}

/**
 * Уникальный ключ сета в журнале: композит (неделя/день/упражнение/сет) или l.id.
 * Дубли exerciseId различаются суффиксом `#occ` только при occurrence > 0:
 * старые записи без occurrence и первые вхождения дают прежний ключ без суффикса.
 */
function sessionLogUniqueKey(log: Partial<SSessionSetLog>): string | null {
  const exId = log.exerciseId != null ? String(log.exerciseId) : '';
  if (exId !== '') {
    const week = Number(log.week);
    // Невалидная неделя (undefined/NaN) не должна давать общий ключ `...|NaN|...`
    // разным записям: такие битые записи не дедуплицируем (ключ null → как запись без ключа).
    if (!Number.isFinite(week)) return null;
    const occ = normalizeLogOccurrence((log as { occurrence?: unknown }).occurrence);
    const occSuffix = occ > 0 ? `#${occ}` : '';
    return `k:${String(log.planId ?? '')}|${week}|${log.day != null ? Number(log.day) : ''}|${exId}|${log.setIndex != null ? Number(log.setIndex) : ''}${occSuffix}`;
  }
  if (typeof log.id === 'string' && log.id !== '') return `id:${log.id}`;
  return null;
}

/** Валидная нагрузка записи журнала: конечные actualWeightKg И actualReps. */
function hasFiniteLogLoad(log: Partial<SSessionSetLog>): boolean {
  return finiteNum(log.actualWeightKg) !== null && finiteNum(log.actualReps) !== null;
}

/** Конечный ts записи или null (отсутствие/NaN/Infinity не считаются валидным временем). */
function finiteLogTs(log: Partial<SSessionSetLog>): number | null {
  return finiteNum(log.ts);
}

/**
 * F-5: event-unit запись журнала (конечные actualDistanceM>0 или actualTimeSec>0) — попытка/слот,
 * но не силовой тоннаж. Локальная копия политики isEventUnitLog из strength-sport-event-units.engine.ts:
 * импорт оттуда создал бы цикл plan-history → event-units → plan-history.
 */
function isEventUnitLogLocal(log: Partial<SSessionSetLog>): boolean {
  const d = finiteNum(log.actualDistanceM);
  const t = finiteNum(log.actualTimeSec);
  return (d !== null && d > 0) || (t !== null && t > 0);
}

/** F-5: event-unit workSet плана (конечные distanceM>0 или timeCapS>0) — не силовой тоннаж. */
function isEventWorkSetLocal(ws: unknown): boolean {
  if (!ws || typeof ws !== 'object') return false;
  const s = ws as { distanceM?: unknown; timeCapS?: unknown };
  const d = finiteNum(s.distanceM);
  const t = finiteNum(s.timeCapS);
  return (d !== null && d > 0) || (t !== null && t > 0);
}

/**
 * Канонический список записей журнала сессий — единая политика для всех аналитик/отчётов ТА/стронга.
 *
 * - Вход не мутируется; не-объекты (null/undefined/примитивы/массивы) отбрасываются.
 *   Если plan == null/undefined — фильтр по плану не применяется (все записи, как
 *   sessionLogAnalytics(null, logs) и волна 14).
 *   Если у плана есть непустой id — остаются записи с этим planId по строковому
 *   сравнению (`String(item.planId ?? '') === String(plan.id)` — числовой/строковый id матчатся).
 *   Если у плана object с пустым/отсутствующим id — сохраняется старая строгая семантика
 *   `item.planId === plan?.id`: логи разных планов не смешиваются.
 * - Дедуп по sessionLogUniqueKey: композит planId|week|day|exerciseId|setIndex (+ `#occ` при
 *   occurrence > 0; occurrence — 0-based вхождение exerciseId в сессии, 0/undefined = первое),
 *   иначе id. Старые записи без occurrence дают прежний ключ без суффикса.
 *   Записи без ключа (в т.ч. с невалидной week) сохраняются как есть (не дедуплицируются).
 * - При дубле приоритет (детерминированно): не-skipped запись всегда побеждает skipped
 *   (skipped — закрытый пропуск, он не перебивает реальную запись того же слота даже с бо́льшим ts);
 *   среди не-skipped: запись с валидной нагрузкой (конечные actualWeightKg И actualReps)
 *   побеждает невалидную; среди равных по валидности побеждает запись с бо́льшим конечным ts;
 *   если ts нет/равны/невалидны — более поздняя по позиции в исходном массиве; при полном
 *   равенстве — прежняя. Среди skipped — так же по ts/позиции.
 * - Порядок результата стабилен — по позиции победившей записи в исходном массиве.
 */
export function canonicalPlanLogs<T extends Partial<SSessionSetLog>>(
  plan: StrengthSportPlan | null | undefined,
  logs: T[],
): T[] {
  const list = Array.isArray(logs) ? logs : [];
  const planObj = plan && typeof plan === 'object' ? plan : null;
  const rawPlanId = planObj ? (planObj as StrengthSportPlan).id : undefined;
  const hasPlanId = planObj !== null && rawPlanId !== undefined && rawPlanId !== null && String(rawPlanId) !== '';
  const planIdStr = hasPlanId ? String(rawPlanId) : '';
  const legacyPlanId = planObj ? (planObj as { id?: unknown }).id : undefined;
  // rank: 2 — не-skipped с валидной нагрузкой, 1 — не-skipped без валидной нагрузки, 0 — skipped.
  const winners = new Map<string, { item: T; index: number; rank: number; ts: number | null }>();
  const keys: Array<string | null> = new Array(list.length).fill(null);
  // 0 — отброшена (не-объект/чужой planId), 1 — без ключа (оставить как есть), 2 — с ключом (дедуп).
  const mode = new Uint8Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (planObj === null) {
      // plan == null/undefined — как sessionLogAnalytics(null, logs): все записи (без фильтра плана).
    } else if (hasPlanId) {
      if (String((item as { planId?: unknown }).planId ?? '') !== planIdStr) continue;
    } else if ((item as { planId?: unknown }).planId !== legacyPlanId) {
      // План object без id: старая строгая семантика — не смешиваем логи разных планов.
      continue;
    }
    const key = sessionLogUniqueKey(item);
    if (key === null) {
      mode[i] = 1;
      continue;
    }
    mode[i] = 2;
    keys[i] = key;
    const skipped = isSkippedLog(item as { skipped?: unknown });
    const rank = skipped ? 0 : hasFiniteLogLoad(item) ? 2 : 1;
    const cand = { item, index: i, rank, ts: finiteLogTs(item) };
    const prev = winners.get(key);
    if (!prev) {
      winners.set(key, cand);
      continue;
    }
    let better: boolean;
    if (cand.rank !== prev.rank) {
      better = cand.rank > prev.rank;
    } else if (cand.ts !== null && prev.ts !== null && cand.ts !== prev.ts) {
      better = cand.ts > prev.ts;
    } else if (cand.index !== prev.index) {
      better = cand.index > prev.index;
    } else {
      better = false; // полное равенство — прежняя
    }
    if (better) winners.set(key, cand);
  }
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    if (mode[i] === 1) {
      out.push(list[i]);
    } else if (mode[i] === 2) {
      const winner = winners.get(keys[i] as string);
      if (winner && winner.index === i) out.push(list[i]);
    }
  }
  return out;
}

function weekPlannedStats(wk: StrengthSportWeek): { plannedSets: number; tonnageKg: number } {
  let plannedSets = 0;
  let tonnage = 0;
  for (const sess of Array.isArray(wk.sessions) ? wk.sessions : []) {
    for (const ex of Array.isArray(sess.exercises) ? sess.exercises : []) {
      plannedSets += plannedSetsForExerciseSS(ex);
      tonnage += plannedTonnageForExerciseSS(ex);
    }
  }
  return { plannedSets, tonnageKg: round1(tonnage) };
}

/**
 * Уникальные (дедуп по ключу сета/id) логи плана, сгруппированные по номеру недели.
 * Дедуп/фильтр planId — через canonicalPlanLogs (валидная нагрузка важнее, среди равных
 * валидных побеждает больший конечный ts, затем более поздняя позиция в массиве).
 * Записи без ключа в недельные карты не попадают (как и раньше). Вход не мутируется.
 */
export function uniquePlanLogsByWeek(
  plan: StrengthSportPlan,
  logs: Array<Partial<SSessionSetLog>>,
): Map<number, Array<Partial<SSessionSetLog>>> {
  const canonical = canonicalPlanLogs(plan, logs);
  const byWeek = new Map<number, Array<Partial<SSessionSetLog>>>();
  for (const l of canonical) {
    const weekNo = Number(l.week);
    if (!Number.isFinite(weekNo)) continue;
    if (!sessionLogUniqueKey(l)) continue;
    const arr = byWeek.get(weekNo);
    if (arr) arr.push(l);
    else byWeek.set(weekNo, [l]);
  }
  return byWeek;
}

/**
 * Прогресс по неделям плана: план сетов (workSets), фактические сеты/make и тоннаж
 * из журнала сессий (фильтр по planId + week, дедуп по сету/id через uniquePlanLogsByWeek
 * и общую каноническую политику canonicalPlanLogs). Вход не мутируется.
 *
 * Политика skipped: skipped-запись закрывает плановый слот (входит в doneSets/donePct)
 * и учитывается в skippedSets, но НЕ является попыткой: не входит в madeSets, madePct
 * (знаменатель — попытки = doneSets − skippedSets) и тоннаж. Дубли exerciseId различаются
 * occurrence-ключом и считаются отдельными слотами (plannedSets — сумма по карточкам).
 *
 * Политика F-5 (event-сеты): event-запись журнала (конечные actualDistanceM>0 / actualTimeSec>0)
 * остаётся попыткой/закрытым слотом (doneSets/madeSets/skippedSets), но не входит в tonnageDoneKg;
 * плановый тоннаж event-сетов (distanceM/timeCapS>0) исключён в plannedTonnageForExerciseSS.
 */
export function buildWeekProgress(plan: StrengthSportPlan, logs: Array<Partial<SSessionSetLog>>): SSWeekProgress[] {
  const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const uniqByWeek = uniquePlanLogsByWeek(plan, logs);
  const out: SSWeekProgress[] = [];
  for (const wk of weeks) {
    const weekNo = Number(wk.week);
    const stats = weekPlannedStats(wk);
    const uniq = uniqByWeek.get(weekNo) ?? [];
    // doneSets — закрытые слоты (включая skipped: слот обработан).
    const doneSets = uniq.length;
    let madeSets = 0;
    let skippedSets = 0;
    let tonnageDone = 0;
    // Тоннаж считаем по тем же уникальным сетам, что и doneSets/madeSets:
    // дубли одной записи (тот же сет, разные id/дата) не должны удваивать тоннаж;
    // skipped — не попытка и в тоннаж не входит.
    for (const l of uniq) {
      if (isSkippedLog(l as { skipped?: unknown })) {
        skippedSets += 1;
        continue;
      }
      if (l.made === true) madeSets += 1;
      // F-5: event-запись (дистанция/время) — попытка/made, но не силовой тоннаж.
      if (isEventUnitLogLocal(l)) continue;
      const w = finiteNum(l.actualWeightKg);
      const r = finiteNum(l.actualReps);
      if (w !== null && r !== null) tonnageDone += w * r;
    }
    const attempts = doneSets - skippedSets;
    const donePct = stats.plannedSets > 0 ? clampPct((doneSets / stats.plannedSets) * 100) : 0;
    const madePct = attempts > 0 ? clampPct((madeSets / attempts) * 100) : 0;
    out.push({
      week: weekNo,
      phase: String(wk.phase ?? ''),
      deload: !!wk.deload,
      taper: !!(wk as any).taper,
      plannedSets: stats.plannedSets,
      doneSets,
      skippedSets,
      madeSets,
      donePct,
      madePct,
      tonnagePlannedKg: stats.tonnageKg,
      tonnageDoneKg: round1(tonnageDone),
    });
  }
  return out;
}

export interface SSWeekCompareRow {
  week: number;
  phase: string;
  deload: boolean;
  taper: boolean;
  days: number;
  exercises: number;
  sets: number;
  reps: number;
  tonnageKg: number;
  topWeightKg: number;
}

export interface SSWeekCompareDeltas {
  sets: number;
  tonnageKg: number;
  topWeightKg: number;
}

export interface SSWeekCompareResult {
  a: SSWeekCompareRow | null;
  b: SSWeekCompareRow | null;
  deltas: SSWeekCompareDeltas | null;
}

function buildWeekCompareRow(wk: StrengthSportWeek): SSWeekCompareRow {
  const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
  let exercises = 0;
  let sets = 0;
  let reps = 0;
  let tonnage = 0;
  let topWeight = 0;
  for (const sess of sessions) {
    const exs = Array.isArray(sess.exercises) ? sess.exercises : [];
    exercises += exs.length;
    for (const ex of exs) {
      const wsList = Array.isArray(ex.workSets) ? ex.workSets : [];
      sets += wsList.length;
      for (const ws of wsList) {
        const r = finiteNum(ws?.reps);
        if (r !== null) reps += r;
        const w = finiteNum(ws?.weight);
        if (w !== null) {
          if (w > topWeight) topWeight = w;
          // F-5: event-unit сет (дистанция/время) не входит в силовой тоннаж.
          if (r !== null && !isEventWorkSetLocal(ws)) tonnage += w * r;
        }
      }
    }
  }
  return {
    week: Number(wk.week),
    phase: String(wk.phase ?? ''),
    deload: !!wk.deload,
    taper: !!(wk as any).taper,
    days: sessions.length,
    exercises,
    sets,
    reps,
    tonnageKg: round1(tonnage),
    topWeightKg: round1(topWeight),
  };
}

/**
 * Сравнение двух недель плана по workSets: строки A/B и дельты B−A.
 * Тоннаж (tonnageKg/deltas.tonnageKg) — только по обычным workSets: event-сеты (distanceM/timeCapS>0)
 * исключены (F-5); sets/reps/topWeightKg считаются как раньше.
 * Несуществующая/невалидная неделя → соответствующая строка null, дельты null.
 */
export function comparePlanWeeks(plan: StrengthSportPlan, weekA: number, weekB: number): SSWeekCompareResult {
  const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const find = (n: number): StrengthSportWeek | null => {
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    const wk = weeks.find((w) => Number(w?.week) === n);
    return wk || null;
  };
  const wkA = find(weekA);
  const wkB = find(weekB);
  const a = wkA ? buildWeekCompareRow(wkA) : null;
  const b = wkB ? buildWeekCompareRow(wkB) : null;
  const deltas =
    a && b
      ? {
          sets: b.sets - a.sets,
          tonnageKg: round1(b.tonnageKg - a.tonnageKg),
          topWeightKg: round1(b.topWeightKg - a.topWeightKg),
        }
      : null;
  return { a, b, deltas };
}

export interface SSWeekCompareActualDeltas {
  doneSets: number;
  madeSets: number;
  donePct: number;
  madePct: number;
  tonnageDoneKg: number;
}

export interface SSWeekCompareActualResult {
  a: SSWeekProgress | null;
  b: SSWeekProgress | null;
  deltas: SSWeekCompareActualDeltas | null;
}

/**
 * Сравнение двух недель по ФАКТУ журнала сессий (та же логика, что buildWeekProgress:
 * фильтр planId + week, дедуп сетов, made, тоннаж). Новых порогов/формул нет.
 * Несуществующая/невалидная неделя → соответствующая строка null, дельты null.
 * Неделя есть в плане, но записей в журнале нет → строка с нулями (честный факт «0»).
 */
export function comparePlanWeeksActual(
  plan: StrengthSportPlan,
  weekA: number,
  weekB: number,
  logs: Array<Partial<SSessionSetLog>>,
): SSWeekCompareActualResult {
  const progress = buildWeekProgress(plan, logs);
  const find = (n: number): SSWeekProgress | null => {
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    return progress.find((p) => p.week === n) ?? null;
  };
  const a = find(weekA);
  const b = find(weekB);
  const deltas =
    a && b
      ? {
          doneSets: b.doneSets - a.doneSets,
          madeSets: b.madeSets - a.madeSets,
          donePct: b.donePct - a.donePct,
          madePct: b.madePct - a.madePct,
          tonnageDoneKg: round1(b.tonnageDoneKg - a.tonnageDoneKg),
        }
      : null;
  return { a, b, deltas };
}
