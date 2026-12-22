/**
 * combat-replan.ts — C-P1-6: пересборка ОСТАТКА цикла единоборств.
 *
 * Зачем: план собирается на весь мезоцикл вперёд, а живёт в сессиях. Прожитые
 * недели (номер < fromWeek) уже не должны меняться, а остаток нужно пересобрать
 * движком с учётом новых вводов (травма/цель/даты/калибровка и т.п.), не
 * переписывая историю. Это планировочная операция движка, не медицинское
 * назначение: никаких новых нормативов здесь нет — остаток строят те же
 * `buildCombatPlan` + `finalizeCombatPlan`, что и обычный план.
 *
 * Контракт:
 *  - недели с номером < fromWeek остаются JSON-равны исходным (deep clone);
 *  - остаток строится на `plan.weeks - (fromWeek - 1)` недель; `startDate`
 *    сдвигается на `(fromWeek - 1) * 7` дней только если исходная дата —
 *    валидный ISO ГГГГ-ММ-ДД (иначе поле не выдумывается и опускается);
 *  - пересобранные недели перенумеровываются с `fromWeek` (week и sessions.week);
 *  - `plan.weeks` возвращается к исходной длине цикла; `id` — id пересобранного
 *    плана (детерминированный от входа остатка); `source` сохраняется исходный,
 *    если патч не задаёт `sourceTemplate` (тогда берётся источник пересборки);
 *  - `rationale` начинается с честной строки о сохранённом префиксе;
 *  - недельные входы (`autoDeloadWeek/Applied`, `travelWeeks`, `testWeekEvery`)
 *    маппятся из координат полного плана в координаты остатка; каденция тестовых
 *    недель сохраняется через `testWeekOffset = (fromWeek - 1) % testWeekEvery`;
 *  - `impactLoad` пересчитывается по факту слияния, `conditioning.sessions` и
 *    `impactLoad.perWeek` собираются на полную длину (префикс + остаток);
 *  - `inputSnapshot` — слияние исходного снимка и патча (длина цикла исходная,
 *    недельные поля — в координатах полного плана);
 *  - `validation` пересчитывается `validateCombatPlan` по факту плана.
 */
import { buildCombatPlan, validateCombatPlan } from './combat-builder.engine';
import { finalizeCombatPlan, recomputeImpactLoad } from './combat-finalize.engine';
import { isCombatPlanShape } from './combat-storage';
import { isIsoDate, shiftIsoDate } from '../../core/local-date';
import type { CombatInput, CombatPlan, CombatPlanSource, CombatWeek } from './combat.types';

export interface CombatReplanOptions {
  /** Первая пересобираемая неделя (1-based). По умолчанию 2 — неделя 1 прожита. */
  fromWeek?: number;
  /** Патч входа, применяемый к остатку и к снимку (не мутирует исходный план). */
  patch?: Partial<CombatInput>;
  /** Явный якорь старта плана (ISO ГГГГ-ММ-ДД); иначе из снимка/патча. */
  startDate?: string;
}

export type CombatReplanResult = { ok: true; plan: CombatPlan } | { ok: false; error: string };

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Полные координаты → координаты остатка: неделя < fromWeek отбрасывается. */
function mapWeekToRemainder(value: unknown, fromWeek: number): number | undefined {
  const w = Number(value);
  if (!Number.isInteger(w) || w < fromWeek) return undefined;
  return w - fromWeek + 1;
}

function mapTravelWeeksToRemainder(raw: unknown, fromWeek: number): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const set = new Set<number>();
  for (const v of raw) {
    const w = Number(v);
    if (Number.isInteger(w) && w >= fromWeek) set.add(w - fromWeek + 1);
  }
  if (!set.size) return undefined;
  return [...set].sort((a, b) => a - b);
}

/** Недельные входы полного плана → координаты остатка (для buildCombatPlan). */
function mapInputWeeksToRemainder(src: CombatInput, fromWeek: number): CombatInput {
  const out: any = { ...src };
  const auto = mapWeekToRemainder(out.autoDeloadWeek, fromWeek);
  if (auto === undefined) delete out.autoDeloadWeek;
  else out.autoDeloadWeek = auto;
  const applied = mapWeekToRemainder(out.autoDeloadAppliedWeek, fromWeek);
  if (applied === undefined) delete out.autoDeloadAppliedWeek;
  else out.autoDeloadAppliedWeek = applied;
  if (out.autoDeloadWeek === undefined) delete out.autoDeloadReasons;
  const travel = mapTravelWeeksToRemainder(out.travelWeeks, fromWeek);
  if (travel === undefined) delete out.travelWeeks;
  else out.travelWeeks = travel;
  const everyRaw = Number(out.testWeekEvery);
  if (Number.isFinite(everyRaw) && everyRaw > 0) {
    out.testWeekOffset = (fromWeek - 1) % Math.round(everyRaw);
  } else {
    delete out.testWeekOffset;
  }
  return out as CombatInput;
}

/** Координаты остатка → полные координаты (для mergedSnapshot). */
function mapWeekBackToFull(value: unknown, fromWeek: number): number | undefined {
  const w = Number(value);
  if (!Number.isInteger(w) || w < 1) return undefined;
  return w + fromWeek - 1;
}

export function replanCombatRemainder(plan: CombatPlan, opts: CombatReplanOptions = {}): CombatReplanResult {
  if (!plan || typeof plan !== 'object' || !isCombatPlanShape(plan)) {
    return { ok: false, error: 'Некорректная структура плана' };
  }
  const snapshot = plan.inputSnapshot;
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) || Object.keys(snapshot).length === 0) {
    return { ok: false, error: 'Нет снимка параметров плана — пересборка остатка невозможна' };
  }
  if (!snapshot.discipline || !snapshot.goal || !snapshot.level || !Number.isFinite(Number(snapshot.daysPerWeek))) {
    return { ok: false, error: 'Снимок параметров плана неполный (discipline/goal/level/daysPerWeek)' };
  }
  const originalWeeks = Number(plan.weeks);
  if (!Number.isInteger(originalWeeks) || originalWeeks < 1 || originalWeeks > 52) {
    return { ok: false, error: `Некорректная длина плана (weeks): ${String(plan.weeks)}` };
  }
  if (!Array.isArray(plan.weeksData) || plan.weeksData.length !== originalWeeks) {
    return {
      ok: false,
      error: `Число недель в weeksData (${plan.weeksData?.length ?? 0}) ≠ plan.weeks (${originalWeeks})`,
    };
  }
  const rawFrom = opts?.fromWeek === undefined ? 2 : Number(opts.fromWeek);
  if (!Number.isInteger(rawFrom) || rawFrom < 1) {
    return { ok: false, error: `Некорректная неделя старта пересборки: ${String(opts?.fromWeek)}` };
  }
  if (rawFrom > originalWeeks) {
    return { ok: false, error: `Неделя ${rawFrom} больше длины плана ${originalWeeks}` };
  }
  const fromWeek = rawFrom;
  const remainderWeeks = originalWeeks - (fromWeek - 1);
  if (remainderWeeks > 12) {
    return {
      ok: false,
      error: `Остаток ${remainderWeeks} нед > 12 — пересборка мезоцикла не поддерживается`,
    };
  }

  const patch: Partial<CombatInput> =
    opts?.patch && typeof opts.patch === 'object' && !Array.isArray(opts.patch) ? opts.patch : {};
  const rawStart =
    opts?.startDate !== undefined
      ? opts.startDate
      : patch.startDate !== undefined
        ? patch.startDate
        : snapshot.startDate;
  const shiftedStart =
    typeof rawStart === 'string' && isIsoDate(rawStart) ? shiftIsoDate(rawStart, (fromWeek - 1) * 7) : null;

  const mergedInputRaw = {
    ...(snapshot as CombatInput),
    ...(patch as Partial<CombatInput>),
  } as CombatInput;
  const input = mapInputWeeksToRemainder(mergedInputRaw, fromWeek);
  input.weeks = remainderWeeks;
  if (shiftedStart) input.startDate = shiftedStart;
  else delete (input as any).startDate;

  let rebuilt: CombatPlan;
  try {
    rebuilt = finalizeCombatPlan(buildCombatPlan(input));
  } catch (e: any) {
    return { ok: false, error: `Ошибка пересборки остатка: ${String(e?.message || e)}` };
  }
  if (!Array.isArray(rebuilt.weeksData) || rebuilt.weeksData.length < remainderWeeks) {
    return {
      ok: false,
      error: `Движок собрал ${rebuilt.weeksData?.length ?? 0} нед вместо ${remainderWeeks}`,
    };
  }

  const rebuiltWeeks: CombatWeek[] = rebuilt.weeksData.slice(0, remainderWeeks).map((w, i) => {
    const weekNo = fromWeek + i;
    const copy = deepClone(w);
    copy.week = weekNo;
    for (const sess of copy.sessions || []) {
      if (sess && typeof sess === 'object' && 'week' in sess) sess.week = weekNo;
    }
    return copy;
  });

  const frozenWeeks = deepClone(plan.weeksData.filter((w) => Number(w?.week) < fromWeek));
  const result: CombatPlan = deepClone(rebuilt);
  result.weeksData = [...frozenWeeks, ...rebuiltWeeks];
  if (result.weeksData.length !== originalWeeks) {
    return {
      ok: false,
      error: `После слияния недель ${result.weeksData.length} ≠ длине плана ${originalWeeks}`,
    };
  }
  result.weeks = originalWeeks;

  // PRO-6: сводка ударной нагрузки — по ФАКТУ полного плана (префикс + остаток),
  // иначе perWeek остаётся в координатах остатка.
  recomputeImpactLoad(result);

  // Кондиция — понедельный массив: замороженный префикс исходного плана +
  // пересобранный остаток; длина обязана совпадать с длиной цикла.
  const origCond = plan.conditioning;
  const rebuiltCond = rebuilt.conditioning;
  if (origCond || rebuiltCond) {
    const origSessions = Array.isArray(origCond?.sessions) ? origCond!.sessions : [];
    const rebuiltSessions = Array.isArray(rebuiltCond?.sessions) ? rebuiltCond!.sessions : [];
    const prefix = deepClone(origSessions.slice(0, fromWeek - 1));
    while (prefix.length < fromWeek - 1) prefix.push([]);
    const remainderSessions = deepClone(rebuiltSessions.slice(0, remainderWeeks));
    while (remainderSessions.length < remainderWeeks) remainderSessions.push([]);
    const sessions = [...prefix, ...remainderSessions].slice(0, originalWeeks);
    while (sessions.length < originalWeeks) sessions.push([]);
    result.conditioning = {
      ...(deepClone(rebuiltCond || origCond || {}) as any),
      weeks: originalWeeks,
      sessions,
    };
  } else {
    result.conditioning = null;
  }

  const originalSource = plan.source ? deepClone(plan.source) : undefined;
  const patchSourceTemplate = (patch as Partial<CombatInput>).sourceTemplate;
  let rebuiltSource: CombatPlanSource | undefined = rebuilt.source ? deepClone(rebuilt.source) : undefined;
  if (!rebuiltSource && patchSourceTemplate) {
    rebuiltSource = {
      kind: 'ready_template',
      templateId: patchSourceTemplate.id,
      mode: patchSourceTemplate.mode,
      ...(Array.isArray(patchSourceTemplate.notes) ? { notes: [...patchSourceTemplate.notes] } : {}),
    };
  }
  const nextSource = patchSourceTemplate ? (rebuiltSource ?? originalSource) : (originalSource ?? rebuiltSource);
  if (nextSource) result.source = nextSource;
  else delete result.source;

  const prefixLine =
    fromWeek > 1
      ? `Остаток пересобран с недели ${fromWeek} (недели 1..${fromWeek - 1} сохранены)`
      : 'План пересобран с недели 1 (сохранённых недель нет)';
  result.rationale = [prefixLine, ...(rebuilt.rationale || [])];

  const mergedSnapshot: CombatInput = {
    ...(deepClone(snapshot) as CombatInput),
    ...(deepClone(patch) as Partial<CombatInput>),
    weeks: originalWeeks,
  } as CombatInput;
  // Служебный сдвиг каденции остатка не живёт в снимке полного плана.
  delete (mergedSnapshot as any).testWeekOffset;
  const rebuiltSnap: any =
    rebuilt.inputSnapshot && typeof rebuilt.inputSnapshot === 'object' ? rebuilt.inputSnapshot : {};
  const autoBack = mapWeekBackToFull(rebuiltSnap.autoDeloadWeek, fromWeek);
  if (autoBack !== undefined) mergedSnapshot.autoDeloadWeek = autoBack;
  const appliedBack = mapWeekBackToFull(rebuiltSnap.autoDeloadAppliedWeek, fromWeek);
  if (appliedBack !== undefined) mergedSnapshot.autoDeloadAppliedWeek = appliedBack;
  if (Array.isArray(rebuiltSnap.travelWeeks)) {
    const back = new Set<number>();
    for (const v of rebuiltSnap.travelWeeks) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1) back.add(n + fromWeek - 1);
    }
    if (back.size) mergedSnapshot.travelWeeks = [...back].sort((a, b) => a - b);
  }
  if (opts?.startDate !== undefined) {
    if (typeof opts.startDate === 'string' && isIsoDate(opts.startDate)) mergedSnapshot.startDate = opts.startDate;
    else delete (mergedSnapshot as any).startDate;
  }
  result.inputSnapshot = mergedSnapshot;

  result.validation = validateCombatPlan(result);
  return { ok: true, plan: result };
}
