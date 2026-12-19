/**
 * strength-sport-log-remap.engine.ts — волна 21 (B-5): сдвиг записей журнала
 * после изменения нумерации недель плана (например, duplicateWeekInPlan сдвигает
 * недели > N на +1, а UI предлагает перенести логи этих недель тем же сдвигом).
 *
 * Контракт:
 * - чистая детерминированная функция: вход не мутируется, без Date/random;
 * - для записей своего плана (`String(log.planId) === String(opts.planId)`) с
 *   конечной целой неделей `week > sourceWeek` номер недели становится `week + delta`
 *   (delta по умолчанию +1) и `id` пересобирается по актуальной схеме makeSetLog
 *   (`planId|date|w{week}|d{day}|{exerciseId}[#occ]|s{setIndex}`); все прочие поля
 *   (`ts`, `skipped`, `rpe`, `note`, `made`, `missedReps`, `occurrence` и любые
 *   будущие поля записи) сохраняются как есть;
 * - записи чужих планов и `week <= sourceWeek` не меняются; порядок записей
 *   сохраняется; массив результата всегда новый (не мутируем вход);
 * - коллизии слотов не разрешаются молча: если слот сдвинутой записи совпадает
 *   со слотом другой записи результата (`planId|week|day|exerciseId|setIndex[#occ]`,
 *   политика canonicalPlanLogs), обе записи остаются в `logs`, а в `warnings`
 *   добавляется предупреждение — финальный выбор делает canonicalPlanLogs
 *   (валидная/более новая запись). `moved` — число реально сдвинутых записей;
 * - `warnings` — только при конфликтах/аномалиях (невалидная неделя/дата/аргументы).
 */
import { makeSetLog, type SSessionSetLog } from './strength-sport-session-runner.engine';

export interface RemapLogsAfterWeekShiftOpts {
  /** id плана, чьи записи переносятся (сравнение строковое, как в canonicalPlanLogs). */
  planId: string;
  /** Граница: сдвигаются только записи с week > sourceWeek. */
  sourceWeek: number;
  /** Сдвиг номера недели (целое; по умолчанию +1). */
  delta?: number;
}

export interface RemapLogsAfterWeekShiftResult {
  /** Новый массив записей (порядок сохранён); вход не мутирован. */
  logs: SSessionSetLog[];
  /** Сколько записей переехало на новую неделю. */
  moved: number;
  /** Предупреждения о конфликтах слотов и аномалиях (пусто в штатном сценарии). */
  warnings: string[];
}

function finiteNumOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Слот-ключ по политике canonicalPlanLogs (`plan-history.engine.ts`):
 * `k:planId|week|day|exerciseId|setIndex` + `#occ` при occurrence > 0, иначе `id:…`.
 */
function remapSlotKey(log: unknown): string | null {
  if (!log || typeof log !== 'object') return null;
  const anyLog = log as any;
  const exId = anyLog.exerciseId != null ? String(anyLog.exerciseId) : '';
  if (exId !== '') {
    const week = Number(anyLog.week);
    if (!Number.isFinite(week)) return null;
    const occRaw = Number(anyLog.occurrence);
    const occ = Number.isFinite(occRaw) && occRaw > 0 ? Math.trunc(occRaw) : 0;
    const occSuffix = occ > 0 ? `#${occ}` : '';
    return `k:${String(anyLog.planId ?? '')}|${week}|${anyLog.day != null ? Number(anyLog.day) : ''}|${exId}|${
      anyLog.setIndex != null ? Number(anyLog.setIndex) : ''
    }${occSuffix}`;
  }
  if (typeof anyLog.id === 'string' && anyLog.id !== '') return `id:${anyLog.id}`;
  return null;
}

/**
 * Пересобрать id записи для новой недели по схеме makeSetLog (единственный
 * источник формата id; runner не импортирует этот модуль — цикла нет).
 * Все прочие поля записи сохраняются вызывающей стороной через spread.
 */
function buildRemappedLogId(log: SSessionSetLog, nextWeek: number): string {
  const raw: any = log;
  const ts = finiteNumOrNull(raw.ts);
  const dateStr = typeof raw.date === 'string' ? raw.date : '';
  // makeSetLog нужен только для id (week/date/day/exerciseId/occurrence/setIndex);
  // now фиксируем из ts (или 0) — никакого Date.now() в детерминированном движке.
  const built = makeSetLog({
    planId: raw.planId,
    week: nextWeek,
    day: raw.day,
    sessionTag: raw.sessionTag,
    exerciseId: raw.exerciseId,
    exerciseName: raw.exerciseName,
    setIndex: raw.setIndex,
    targetWeightKg: raw.targetWeightKg,
    targetReps: raw.targetReps,
    actualWeightKg: raw.actualWeightKg,
    actualReps: raw.actualReps,
    rpe: raw.rpe,
    note: raw.note,
    date: dateStr,
    now: ts ?? 0,
    markedMiss: raw.made === false && Number(raw.actualReps) >= Number(raw.targetReps),
    occurrence: raw.occurrence,
    skipped: raw.skipped,
  });
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return built.id;
  // Невалидная/отсутствующая дата: makeSetLog подставил бы локальную дату из ts,
  // а запись сохраняет исходное поле date — id собираем по той же схеме от него.
  const occRaw = Number(raw.occurrence);
  const occ = Number.isFinite(occRaw) && occRaw > 0 ? Math.trunc(occRaw) : 0;
  const exId = String(raw.exerciseId ?? '');
  const exIdInId = occ > 0 ? `${exId}#${occ}` : exId;
  return [
    String(raw.planId ?? ''),
    dateStr,
    `w${Math.max(0, Math.trunc(Number(nextWeek) || 0))}`,
    `d${Math.max(0, Math.trunc(Number(raw.day) || 0))}`,
    exIdInId,
    `s${Math.max(0, Math.trunc(Number(raw.setIndex) || 0))}`,
  ].join('|');
}

/**
 * Сдвинуть записи журнала плана на delta недель для всех week > sourceWeek.
 * См. контракт в шапке файла. Вход не мутируется; порядок записей сохраняется.
 */
export function remapLogsAfterWeekShift(
  logs: SSessionSetLog[],
  opts: RemapLogsAfterWeekShiftOpts,
): RemapLogsAfterWeekShiftResult {
  const source = Array.isArray(logs) ? logs : [];
  const planId = opts && opts.planId != null ? String(opts.planId) : '';
  const sourceWeek = finiteNumOrNull(opts?.sourceWeek);
  const delta = opts?.delta === undefined ? 1 : finiteNumOrNull(opts?.delta);

  if (
    !opts ||
    typeof opts !== 'object' ||
    planId === '' ||
    sourceWeek === null ||
    !Number.isInteger(sourceWeek) ||
    delta === null ||
    !Number.isInteger(delta)
  ) {
    return {
      logs: source.slice(),
      moved: 0,
      warnings: ['Некорректные параметры сдвига журнала (planId/sourceWeek/delta) — записи не изменены'],
    };
  }
  if (delta === 0) return { logs: source.slice(), moved: 0, warnings: [] };

  const result: SSessionSetLog[] = [];
  const movedFlags: boolean[] = new Array(source.length).fill(false);
  let moved = 0;
  let invalidWeekCount = 0;

  for (let i = 0; i < source.length; i++) {
    const item: any = source[i];
    if (!item || typeof item !== 'object') {
      result.push(item);
      continue;
    }
    if (String(item.planId ?? '') !== planId) {
      result.push(item);
      continue;
    }
    const weekVal = finiteNumOrNull(item.week);
    if (weekVal === null || !Number.isInteger(weekVal)) {
      // Невалидная неделя у записи своего плана: не трогаем и честно предупреждаем.
      if (item.week !== undefined && item.week !== null && item.week !== '') invalidWeekCount += 1;
      result.push(item);
      continue;
    }
    if (!(weekVal > sourceWeek)) {
      result.push(item);
      continue;
    }
    const nextWeek = weekVal + delta;
    if (!Number.isFinite(nextWeek) || nextWeek < 0) {
      invalidWeekCount += 1;
      result.push(item);
      continue;
    }
    const remapped = {
      ...(item as SSessionSetLog),
      week: nextWeek,
      id: buildRemappedLogId(item as SSessionSetLog, nextWeek),
    } as SSessionSetLog;
    result.push(remapped);
    movedFlags[i] = true;
    moved += 1;
  }

  const warnings: string[] = [];
  if (invalidWeekCount > 0) {
    warnings.push(`Записей журнала с некорректной неделей: ${invalidWeekCount} — они не перенесены, проверьте журнал`);
  }

  // Конфликт слота: две записи результата делят один слот (canonicalPlanLogs
  // потом выберет валидную/более новую) — данные не теряем, но предупреждаем.
  let hasSlotCollision = false;
  const seenSlots = new Map<string, { moved: boolean }>();
  for (let i = 0; i < result.length; i++) {
    const key = remapSlotKey(result[i]);
    if (!key) continue;
    const prev = seenSlots.get(key);
    if (prev) {
      if (prev.moved || movedFlags[i]) hasSlotCollision = true;
    } else {
      seenSlots.set(key, { moved: movedFlags[i] === true });
    }
  }
  if (hasSlotCollision) {
    warnings.push('После сдвига есть записи с совпавшим слотом — проверьте журнал');
  }

  return { logs: result, moved, warnings };
}
