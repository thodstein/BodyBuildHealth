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
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import type { CombatInput, CombatPlan, CombatPlanSource, CombatWeek } from './combat.types';

export interface CombatReplanOptions {
  /** Первая пересобираемая неделя (1-based). По умолчанию — следующая за текущей по startDate. */
  fromWeek?: number;
  /** Патч входа, применяемый к остатку и к снимку (не мутирует исходный план). */
  patch?: Partial<CombatInput>;
  /** Явный якорь старта плана (ISO ГГГГ-ММ-ДД); иначе из снимка/патча. */
  startDate?: string;
  /** Сегодняшняя дата ISO ГГГГ-ММ-ДД для расчёта текущей недели (по умолчанию localIsoDate()). */
  today?: string;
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
  // Чек-ин готовности — «сегодняшний» и уже применён к прожитому префиксу;
  // на пересобранном остатке его нельзя применять второй раз.
  delete out.readiness;
  delete out.readinessApplied;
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

/** UTC-полночь ISO-даты ГГГГ-ММ-ДД (без DST/локального сдвига). */
function isoUtcMs(value: unknown): number | null {
  if (typeof value !== 'string' || !isIsoDate(value)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(t) ? t : null;
}

/** Координаты остатка → полные координаты (для mergedSnapshot). */
function mapWeekBackToFull(value: unknown, fromWeek: number): number | undefined {
  const w = Number(value);
  if (!Number.isInteger(w) || w < 1) return undefined;
  return w + fromWeek - 1;
}

/**
 * Строки движка (rationale/warnings/errors) строятся в координатах остатка
 * (1..remainderWeeks). Для плана полной длины переводим номера недель и
 * длину плана обратно в исходные координаты, не трогая сеты/проценты/множители.
 */
function remapRemainderText(text: string, fromWeek: number, originalWeeks: number, remainderWeeks: number): string {
  if (fromWeek === 1 || !text) return text;
  let out = text;
  // Список недель отеля: «Отель-недели: 2, 5».
  out = out.replace(/(Отель-недели:\s*)(\d+(?:\s*,\s*\d+)*)/g, (m, prefix: string, list: string) => {
    const nums = list
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1);
    if (!nums.length) return m;
    const mapped = nums.map((n) => (n <= remainderWeeks ? n + fromWeek - 1 : n));
    return prefix + mapped.join(', ');
  });
  // «Нед 1 ...» (warnings/errors finalize/builder/limits). \b не дружит с кириллицей.
  out = out.replace(/(Нед\s+)(\d+)(?!\d)/g, (m, prefix: string, digits: string) => {
    const n = Number(digits);
    return n >= 1 && n <= remainderWeeks ? `${prefix}${n + fromWeek - 1}` : m;
  });
  // «Авто-делод нед 1», «После боя (нед 1)», «Fight week (нед 1)», «(нед 1)».
  out = out.replace(/(нед\s+)(\d+)(?!\d)/g, (m, prefix: string, digits: string) => {
    const n = Number(digits);
    return n >= 1 && n <= remainderWeeks ? `${prefix}${n + fromWeek - 1}` : m;
  });
  // Тестовая неделя: «Н2» / «(Н2)» в заметках combat-test-week.
  out = out.replace(/(^|[\s(])Н(\d+)(?!\d)/g, (m, prefix: string, digits: string) => {
    const n = Number(digits);
    return n >= 1 && n <= remainderWeeks ? `${prefix}Н${n + fromWeek - 1}` : m;
  });
  // «Тапер-факт: fight-неделя 1 ...» (combat-trim).
  out = out.replace(/(fight-неделя\s+)(\d+)(?!\d)/g, (m, prefix: string, digits: string) => {
    const n = Number(digits);
    return n >= 1 && n <= remainderWeeks ? `${prefix}${n + fromWeek - 1}` : m;
  });
  // Длина плана в строке «Дисциплина: ... · N нед · ...» и «в плане Nнед».
  out = out.replace(new RegExp(`(^|[^\\d])${remainderWeeks}(\\s+нед)(?![А-Яа-яЁё])`, 'g'), `$1${originalWeeks}$2`);
  out = out.replace(new RegExp(`(в плане\\s+)${remainderWeeks}(нед)(?![А-Яа-яЁё])`, 'g'), `$1${originalWeeks}$2`);
  return out;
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
  const patch: Partial<CombatInput> =
    opts?.patch && typeof opts.patch === 'object' && !Array.isArray(opts.patch) ? opts.patch : {};
  const rawStart =
    opts?.startDate !== undefined
      ? opts.startDate
      : patch.startDate !== undefined
        ? patch.startDate
        : snapshot.startDate;
  let rawFrom: number;
  if (opts?.fromWeek !== undefined) {
    // Явный fromWeek (в т.ч. тесты/вызов из UI) — старт/завершение не блокируют.
    rawFrom = Number(opts.fromWeek);
  } else {
    const startMs = isoUtcMs(rawStart);
    const todayIso = typeof opts?.today === 'string' && isIsoDate(opts.today) ? opts.today : localIsoDate();
    const todayMs = isoUtcMs(todayIso);
    if (startMs != null && todayMs != null) {
      const days = Math.floor((todayMs - startMs) / 86400000);
      if (days < 0) {
        // План ещё не начался — пересобираем целиком, замороженного префикса нет.
        rawFrom = 1;
      } else if (days >= originalWeeks * 7) {
        return { ok: false, error: 'План уже завершён — пересобирать остаток нечего' };
      } else {
        const currentWeek = Math.floor(days / 7) + 1;
        rawFrom = currentWeek + 1;
        if (rawFrom > originalWeeks) {
          return { ok: false, error: 'План уже на последней неделе — пересобирать остаток нечего' };
        }
      }
    } else {
      // Нет валидной даты старта — прежний контракт: неделя 1 прожита.
      rawFrom = 2;
    }
  }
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
  const patchHasSourceKey = Object.prototype.hasOwnProperty.call(patch, 'sourceTemplate');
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
  // Явный sourceTemplate в патче побеждает; явный falsy (ручная правка сняла
  // провенанс) очищает источник; отсутствие ключа — прежний контракт: сохраняем.
  const nextSource = patchSourceTemplate
    ? (rebuiltSource ?? originalSource)
    : patchHasSourceKey
      ? undefined
      : (originalSource ?? rebuiltSource);
  if (nextSource) result.source = nextSource;
  else delete result.source;

  const prefixLine =
    fromWeek > 1
      ? `Остаток пересобран с недели ${fromWeek} (недели 1..${fromWeek - 1} сохранены)`
      : 'План пересобран с недели 1 (сохранённых недель нет)';
  const remap = (line: string) => remapRemainderText(line, fromWeek, originalWeeks, remainderWeeks);
  result.rationale = [prefixLine, ...(rebuilt.rationale || []).map(remap)];
  if (result.validation) {
    result.validation = {
      ...result.validation,
      warnings: (result.validation.warnings || []).map(remap),
      errors: (result.validation.errors || []).map(remap),
    };
  }

  const mergedSnapshot: CombatInput = {
    ...(deepClone(snapshot) as CombatInput),
    ...(deepClone(patch) as Partial<CombatInput>),
    weeks: originalWeeks,
  } as CombatInput;
  // Служебный сдвиг каденции остатка не живёт в снимке полного плана.
  delete (mergedSnapshot as any).testWeekOffset;
  // Сегодняшний чек-ин не переносится в снимок и не применяется к остатку.
  delete (mergedSnapshot as any).readiness;
  delete (mergedSnapshot as any).readinessApplied;
  const rebuiltSnap: any =
    rebuilt.inputSnapshot && typeof rebuilt.inputSnapshot === 'object' ? rebuilt.inputSnapshot : {};

  // Недельные входы: замороженный префикс берём из исходного снимка, остаток —
  // из пересобранного снимка (обратный маппинг). Патч прошлых недель (< fromWeek)
  // не меняет замороженный префикс и не попадает в снимок.
  const travelFull = new Set<number>();
  if (Array.isArray(snapshot.travelWeeks)) {
    for (const v of snapshot.travelWeeks) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n < fromWeek) travelFull.add(n);
    }
  }
  if (Array.isArray(rebuiltSnap.travelWeeks)) {
    for (const v of rebuiltSnap.travelWeeks) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n <= remainderWeeks) travelFull.add(n + fromWeek - 1);
    }
  }
  if (travelFull.size) mergedSnapshot.travelWeeks = [...travelFull].sort((a, b) => a - b);
  else delete (mergedSnapshot as any).travelWeeks;

  const autoBack = mapWeekBackToFull(rebuiltSnap.autoDeloadWeek, fromWeek);
  if (autoBack !== undefined) mergedSnapshot.autoDeloadWeek = autoBack;
  else delete (mergedSnapshot as any).autoDeloadWeek;
  const appliedBack = mapWeekBackToFull(rebuiltSnap.autoDeloadAppliedWeek, fromWeek);
  if (appliedBack !== undefined) mergedSnapshot.autoDeloadAppliedWeek = appliedBack;
  else delete (mergedSnapshot as any).autoDeloadAppliedWeek;
  if (autoBack !== undefined && Array.isArray(rebuiltSnap.autoDeloadReasons)) {
    mergedSnapshot.autoDeloadReasons = [...rebuiltSnap.autoDeloadReasons];
  } else {
    delete (mergedSnapshot as any).autoDeloadReasons;
  }
  if (opts?.startDate !== undefined) {
    if (typeof opts.startDate === 'string' && isIsoDate(opts.startDate)) mergedSnapshot.startDate = opts.startDate;
    else delete (mergedSnapshot as any).startDate;
  }
  result.inputSnapshot = mergedSnapshot;

  result.validation = validateCombatPlan(result);
  return { ok: true, plan: result };
}
