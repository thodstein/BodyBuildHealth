/**
 * strength-sport-log-io.engine.ts — экспорт/импорт полной истории тренировок ТА/стронга (волна 20, F-4).
 *
 * Чистые детерминированные билдеры и парсеры без React/DOM, часов и случайности:
 *  - CSV всех записей журнала (разделитель `;`, строки `\n`, экранирование — escCsv из log-export:
 *    формулы = + - @ гасятся префиксом `'`, кавычки удваиваются, ячейки с [",\n;\r] оборачиваются).
 *    Колонки: SESSION_LOG_CSV_COLUMNS (id…note, ts + опциональные skipped/occurrence/actualDistanceM/
 *    actualTimeSec; пустые значения, если полей нет в записи). `made`/`skipped` печатаются как 1/0;
 *    sessionTag — русская подпись
 *    (sessionTagRu, неизвестный тег — как есть). Порядок строк детерминирован:
 *    date → week → day → exerciseId → setIndex → occurrence → ts → id → planId (сравнение строк по коду).
 *    Пустой журнал → '' (честно: пустышку не создаём).
 *  - JSON-бэкап: конверт { version: 1, kind: 'he_ss_session_log_backup', exportedCount, logs }
 *    (2-пробельный JSON, без часов/случайности; записи копируются как есть, включая опциональные
 *    skipped/occurrence/actualDistanceM/actualTimeSec; порядок записей сохраняется; пустой журнал → ''; свыше cap журнала
 *    экспортируются все переданные записи, exportedCount = их число).
 *  - Импорт: принимает конверт или простой массив записей. Валидация каждой записи:
 *    объект; week — целое 1…1000, day — целое 1…100, setIndex — целое 0…1000; targetWeightKg/
 *    actualWeightKg — конечные ≥ 0; targetReps/actualReps/missedReps — целые ≥ 0; planId —
 *    строка; exerciseId — непустая строка; date/sessionTag/exerciseName — строка (отсутствие → '');
 *    made — boolean, при отсутствии вычисляется как !(skipped === true) && actualReps >= targetReps
 *    (как в makeSetLog); skipped: true принудительно нормализует пропуск по политике
 *    makeSkippedSetLog (made=false, actualWeightKg/actualReps/missedReps=0, без rpe и
 *    actualDistanceM/actualTimeSec; цель/targetWeightKg/targetReps/note/week/day/exerciseId/setIndex/
 *    ts/occurrence/id сохраняются; предупреждение — только если что-то реально исправлено);
 *    ts — конечное число,
 *    при отсутствии 0 (неизвестный момент не считается свежим в окне 7д); rpe — опционально
 *    0 < rpe ≤ 10, иначе поле снимается с предупреждением; note — строка до 500 символов (длиннее —
 *    обрезается с предупреждением); id — строка, при отсутствии детерминированно собирается как в
 *    makeSetLog (planId|date|wN|dM|{exerciseId}[#occ]|sK); skipped (boolean) и occurrence
 *    (целое ≥ 0) сохраняются только валидного типа, иначе снимаются с предупреждением;
 *    actualDistanceM/actualTimeSec (F-5, единицы ивента) — конечные числа > 0, иначе поле снимается
 *    с предупреждением (0/отрицательные/строки не принимаются).
 *    Некорректная запись пропускается с русским предупреждением и номером.
 *    Невалидный JSON/структура/пустой список/нет ни одной корректной записи → ok:false, error.
 *  - Слияние с текущим журналом (политика слота как в раннере: planId|week|day|exerciseId|setIndex
 *    + occurrence по умолчанию 0): идентичная любой живой записи слота — skipped (остальные
 *    записи слота не трогаются); изменённая запись с тем же id заменяет только запись с этим id
 *    (updated, в конец), прочие живые записи слота сохраняются; одиночная живая запись слота
 *    из текущего журнала заменяется изменённой с другим id (обычный upsert); при нескольких
 *    живых записях слота или дублях внутри импорта запись с новым id добавляется (added) без
 *    удаления существующих — легаси-дубли слота не теряются, импорт в пустой журнал дублей
 *    сохраняет обе, повторный импорт бэкапа идемпотентен (added=0, updated=0, skipped=logs.length).
 *    Итог ограничен SESSION_LOG_CAP (5000): сохраняются последние 5000 с честным предупреждением.
 *  - Обёртки выдачи — через core/apk-share (saveCsvApk/saveTextFileApk); пустой журнал → false
 *    без вызова выдачи; ошибки/исключения → честный false.
 */

import {
  SESSION_LOG_CAP,
  loadSessionLog,
  saveSessionLog,
  type SSessionSetLog,
} from './strength-sport-session-runner.engine';
import { escCsv } from './strength-sport-log-export.engine';
import { sessionTagRu } from './strength-sport-labels';
import { saveCsvApk, saveTextFileApk } from '../../core/apk-share';

export const SESSION_LOG_BACKUP_KIND = 'he_ss_session_log_backup';
export const SESSION_LOG_BACKUP_VERSION = 1;
export const SESSION_LOG_HISTORY_CSV_FILENAME = 'strength_session_log_history.csv';
export const SESSION_LOG_BACKUP_JSON_FILENAME = 'strength_session_log_backup.json';
export const SESSION_LOG_NOTE_MAX = 500;

/** Разумные пределы целочисленных координат слота при импорте. */
const WEEK_MAX = 1000;
const DAY_MAX = 100;
const SET_INDEX_MAX = 1000;
const OCCURRENCE_MAX = 1000;
/** Максимум предупреждений в результате парсинга (дальше — одна сводная строка). */
const MAX_PARSE_WARNINGS = 50;

/**
 * Колонки CSV истории (порядок фиксирован; skipped/occurrence/actualDistanceM/actualTimeSec —
 * аддитивно, пусто если поля нет). F-5: единицы ивента дистанция (м) / время (с).
 */
export const SESSION_LOG_CSV_COLUMNS = [
  'id',
  'planId',
  'date',
  'week',
  'day',
  'sessionTag',
  'exerciseId',
  'exerciseName',
  'setIndex',
  'targetWeightKg',
  'targetReps',
  'actualWeightKg',
  'actualReps',
  'missedReps',
  'made',
  'rpe',
  'note',
  'ts',
  'skipped',
  'occurrence',
  'actualDistanceM',
  'actualTimeSec',
] as const;

type AnyLog = SSessionSetLog & {
  skipped?: boolean;
  occurrence?: number;
  actualDistanceM?: number;
  actualTimeSec?: number;
};

function isPlainLog(x: unknown): x is SSessionSetLog {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= min && v <= max;
}

function strField(v: unknown): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v);
}

function numField(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function occurrenceOf(e: SSessionSetLog): number {
  const raw = (e as AnyLog).occurrence;
  return isFiniteNum(raw) ? Math.trunc(raw) : 0;
}

function skippedOf(e: SSessionSetLog): boolean | undefined {
  const raw = (e as AnyLog).skipped;
  return typeof raw === 'boolean' ? raw : undefined;
}

function compareStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Числовая CSV-ячейка: только конечное число, иначе пусто (NaN/undefined не печатаем как 0). */
function numCell(v: unknown): string {
  return isFiniteNum(v) ? escCsv(String(v)) : '';
}

/** Текстовая CSV-ячейка: null/undefined → пусто; строка/число — через escCsv. */
function textCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? escCsv(String(v)) : '';
  if (typeof v === 'string') return escCsv(v);
  return escCsv(String(v));
}

function sortLogsForCsv(logs: SSessionSetLog[]): SSessionSetLog[] {
  return logs.slice().sort((a, b) => {
    const aa = a as AnyLog;
    const bb = b as AnyLog;
    return (
      compareStr(strField(aa.date), strField(bb.date)) ||
      numField(aa.week) - numField(bb.week) ||
      numField(aa.day) - numField(bb.day) ||
      compareStr(strField(aa.exerciseId), strField(bb.exerciseId)) ||
      numField(aa.setIndex) - numField(bb.setIndex) ||
      occurrenceOf(aa) - occurrenceOf(bb) ||
      numField(aa.ts) - numField(bb.ts) ||
      compareStr(strField(aa.id), strField(bb.id)) ||
      compareStr(strField(aa.planId), strField(bb.planId))
    );
  });
}

/**
 * CSV всей истории журнала (все планы/сессии). Пустой журнал/не массив → ''.
 * Вход не мутируется. Порядок строк: date, week, day, exerciseId, setIndex, occurrence, ts, id, planId.
 */
export function buildSessionLogCsv(logs: SSessionSetLog[]): string {
  const list = (Array.isArray(logs) ? logs : []).filter(isPlainLog);
  if (list.length === 0) return '';
  const lines: string[] = [SESSION_LOG_CSV_COLUMNS.map((c) => escCsv(c)).join(';')];
  for (const entry of sortLogsForCsv(list)) {
    const skipped = skippedOf(entry);
    const occurrenceRaw = (entry as AnyLog).occurrence;
    const row = [
      textCell(entry.id),
      textCell(entry.planId),
      textCell(entry.date),
      numCell(entry.week),
      numCell(entry.day),
      textCell(sessionTagRu(strField(entry.sessionTag))),
      textCell(entry.exerciseId),
      textCell(entry.exerciseName),
      numCell(entry.setIndex),
      numCell(entry.targetWeightKg),
      numCell(entry.targetReps),
      numCell(entry.actualWeightKg),
      numCell(entry.actualReps),
      numCell(entry.missedReps),
      entry.made === true ? '1' : '0',
      numCell(entry.rpe),
      textCell(entry.note),
      numCell(entry.ts),
      skipped === undefined ? '' : skipped ? '1' : '0',
      numCell(occurrenceRaw),
      numCell(entry.actualDistanceM),
      numCell(entry.actualTimeSec),
    ];
    lines.push(row.join(';'));
  }
  return lines.join('\n');
}

/**
 * JSON-бэкап журнала: { version: 1, kind, exportedCount, logs } (2 пробела, детерминированно).
 * Записи копируются как есть (включая опциональные поля); вход не мутируется.
 * Пустой журнал → ''. Свыше SESSION_LOG_CAP экспортируются все переданные записи.
 */
export function buildSessionLogBackupJson(logs: SSessionSetLog[]): string {
  const list = (Array.isArray(logs) ? logs : []).filter(isPlainLog).map((e) => ({ ...(e as AnyLog) }));
  if (list.length === 0) return '';
  return JSON.stringify(
    {
      version: SESSION_LOG_BACKUP_VERSION,
      kind: SESSION_LOG_BACKUP_KIND,
      exportedCount: list.length,
      logs: list,
    },
    null,
    2,
  );
}

export interface SessionLogImportParseResult {
  ok: boolean;
  logs?: SSessionSetLog[];
  /** Понятные русские предупреждения (номер записи + причина); невалидные записи пропущены. */
  warnings?: string[];
  /** Число записей, пропущенных при валидации (не объект/битые поля). */
  skipped?: number;
  error?: string;
}

function rawPreview(v: unknown): string {
  if (v === undefined) return 'undefined';
  if (typeof v === 'number') return String(v);
  try {
    const s = JSON.stringify(v);
    if (s !== undefined) return s.length > 40 ? `${s.slice(0, 40)}…` : s;
  } catch {
    /* ignore */
  }
  return String(v).slice(0, 40);
}

function generatedLogId(
  planId: string,
  date: string,
  week: number,
  day: number,
  exerciseId: string,
  occurrence: number | undefined,
  setIndex: number,
): string {
  // Тот же детерминированный id, что в makeSetLog (strength-sport-session-runner.engine.ts):
  // occurrence > 0 даёт сегмент `${exerciseId}#${occ}`, 0/undefined — без суффикса.
  const occ =
    typeof occurrence === 'number' && Number.isFinite(occurrence) && occurrence > 0 ? Math.trunc(occurrence) : 0;
  const exIdInId = occ > 0 ? `${exerciseId}#${occ}` : exerciseId;
  return [planId, date, `w${week}`, `d${day}`, exIdInId, `s${setIndex}`].join('|');
}

interface NormalizedLogEntry {
  log: SSessionSetLog | null;
  warnings: string[];
  error: string | null;
}

/** Валидация/нормализация одной записи журнала для импорта (без мутации входа). */
function normalizeImportedLog(raw: unknown, ordinal: number): NormalizedLogEntry {
  const warnings: string[] = [];
  const fail = (reason: string): NormalizedLogEntry => ({
    log: null,
    warnings,
    error: `запись ${ordinal}: ${reason} — пропущена`,
  });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('не объект');
  const e = raw as Record<string, unknown>;

  const weekRaw = e.week;
  if (!isIntInRange(weekRaw, 1, WEEK_MAX)) {
    return fail(`некорректная неделя ${rawPreview(weekRaw)} (ожидается целое 1…${WEEK_MAX})`);
  }
  const dayRaw = e.day;
  if (!isIntInRange(dayRaw, 1, DAY_MAX)) {
    return fail(`некорректный день ${rawPreview(dayRaw)} (ожидается целое 1…${DAY_MAX})`);
  }
  const setIndexRaw = e.setIndex;
  if (!isIntInRange(setIndexRaw, 0, SET_INDEX_MAX)) {
    return fail(`некорректный setIndex ${rawPreview(setIndexRaw)} (ожидается целое 0…${SET_INDEX_MAX})`);
  }
  const targetWeightRaw = e.targetWeightKg;
  if (!isFiniteNum(targetWeightRaw) || targetWeightRaw < 0) {
    return fail(`некорректный targetWeightKg ${rawPreview(targetWeightRaw)} (ожидается конечное число ≥ 0)`);
  }
  const targetRepsRaw = e.targetReps;
  if (!isIntInRange(targetRepsRaw, 0, Number.MAX_SAFE_INTEGER)) {
    return fail(`некорректный targetReps ${rawPreview(targetRepsRaw)} (ожидается целое число ≥ 0)`);
  }
  const actualWeightRaw = e.actualWeightKg;
  if (!isFiniteNum(actualWeightRaw) || actualWeightRaw < 0) {
    return fail(`некорректный actualWeightKg ${rawPreview(actualWeightRaw)} (ожидается конечное число ≥ 0)`);
  }
  const actualRepsRaw = e.actualReps;
  if (!isIntInRange(actualRepsRaw, 0, Number.MAX_SAFE_INTEGER)) {
    return fail(`некорректный actualReps ${rawPreview(actualRepsRaw)} (ожидается целое число ≥ 0)`);
  }
  const missedRepsRaw = e.missedReps;
  if (!isIntInRange(missedRepsRaw, 0, Number.MAX_SAFE_INTEGER)) {
    return fail(`некорректный missedReps ${rawPreview(missedRepsRaw)} (ожидается целое число ≥ 0)`);
  }
  const planIdRaw = e.planId;
  if (typeof planIdRaw !== 'string') {
    return fail(`некорректный planId ${rawPreview(planIdRaw)} (ожидается строка)`);
  }
  const exerciseIdRaw = e.exerciseId;
  if (typeof exerciseIdRaw !== 'string' || exerciseIdRaw.trim() === '') {
    return fail(`некорректный exerciseId ${rawPreview(exerciseIdRaw)} (ожидается непустая строка)`);
  }
  const dateRaw = e.date;
  if (dateRaw !== undefined && dateRaw !== null && typeof dateRaw !== 'string') {
    return fail(`некорректная date ${rawPreview(dateRaw)} (ожидается строка)`);
  }
  const sessionTagRaw = e.sessionTag;
  if (sessionTagRaw !== undefined && sessionTagRaw !== null && typeof sessionTagRaw !== 'string') {
    return fail(`некорректный sessionTag ${rawPreview(sessionTagRaw)} (ожидается строка)`);
  }
  const exerciseNameRaw = e.exerciseName;
  if (exerciseNameRaw !== undefined && exerciseNameRaw !== null && typeof exerciseNameRaw !== 'string') {
    return fail(`некорректный exerciseName ${rawPreview(exerciseNameRaw)} (ожидается строка)`);
  }
  const madeField = e.made;
  let madeRaw: boolean | undefined;
  if (typeof madeField === 'boolean') madeRaw = madeField;
  else if (madeField !== undefined && madeField !== null) {
    return fail(`некорректное made ${rawPreview(madeField)} (ожидается boolean)`);
  }
  const tsRaw = e.ts;
  if (tsRaw !== undefined && tsRaw !== null && !isFiniteNum(tsRaw)) {
    return fail(`некорректный ts ${rawPreview(tsRaw)} (ожидается конечное число)`);
  }
  const idField = e.id;
  let idRaw: string | undefined;
  if (idField === undefined || idField === null) idRaw = undefined;
  else if (typeof idField !== 'string') return fail(`некорректный id ${rawPreview(idField)} (ожидается строка)`);
  else if (idField.trim() === '') idRaw = undefined;
  else idRaw = idField;

  // Опциональные поля: валидное значение сохраняем, невалидное снимаем с предупреждением (запись не теряем).
  const prefix = `запись ${ordinal}: `;
  const skippedField = e.skipped;
  let skipped: boolean | undefined;
  if (skippedField !== undefined && skippedField !== null) {
    if (typeof skippedField === 'boolean') skipped = skippedField;
    else warnings.push(`${prefix}поле skipped ${rawPreview(skippedField)} снято (ожидается boolean)`);
  }
  const occurrenceField = e.occurrence;
  let occurrence: number | undefined;
  if (occurrenceField !== undefined && occurrenceField !== null) {
    if (isIntInRange(occurrenceField, 0, OCCURRENCE_MAX)) occurrence = occurrenceField;
    else {
      warnings.push(
        `${prefix}поле occurrence ${rawPreview(occurrenceField)} снято (ожидается целое 0…${OCCURRENCE_MAX})`,
      );
    }
  }
  const rpeField = e.rpe;
  let rpe: number | undefined;
  if (rpeField !== undefined && rpeField !== null) {
    if (isFiniteNum(rpeField) && rpeField > 0 && rpeField <= 10) rpe = rpeField;
    else warnings.push(`${prefix}некорректный rpe ${rawPreview(rpeField)} — поле снято (ожидается 0 < rpe ≤ 10)`);
  }
  // F-5: единицы ивента — только конечные числа > 0, иначе поле снимается с предупреждением.
  const actualDistanceField = e.actualDistanceM;
  let actualDistanceM: number | undefined;
  if (actualDistanceField !== undefined && actualDistanceField !== null) {
    if (isFiniteNum(actualDistanceField) && actualDistanceField > 0) actualDistanceM = actualDistanceField;
    else {
      warnings.push(
        `${prefix}поле actualDistanceM ${rawPreview(actualDistanceField)} снято (ожидается конечное число > 0)`,
      );
    }
  }
  const actualTimeField = e.actualTimeSec;
  let actualTimeSec: number | undefined;
  if (actualTimeField !== undefined && actualTimeField !== null) {
    if (isFiniteNum(actualTimeField) && actualTimeField > 0) actualTimeSec = actualTimeField;
    else {
      warnings.push(`${prefix}поле actualTimeSec ${rawPreview(actualTimeField)} снято (ожидается конечное число > 0)`);
    }
  }
  const noteField = e.note;
  let note: string | undefined;
  if (noteField !== undefined && noteField !== null) {
    if (typeof noteField !== 'string') {
      warnings.push(`${prefix}поле note ${rawPreview(noteField)} снято (ожидается строка)`);
    } else if (noteField !== '') {
      if (noteField.length > SESSION_LOG_NOTE_MAX) {
        note = noteField.slice(0, SESSION_LOG_NOTE_MAX);
        warnings.push(`${prefix}note обрезан до ${SESSION_LOG_NOTE_MAX} символов`);
      } else {
        note = noteField;
      }
    }
  }

  const week = weekRaw;
  const day = dayRaw;
  const setIndex = setIndexRaw;
  const targetReps = targetRepsRaw;
  const date = typeof dateRaw === 'string' ? dateRaw : '';
  const planId = planIdRaw;
  const exerciseId = exerciseIdRaw;
  const ts = isFiniteNum(tsRaw) ? tsRaw : 0;
  let made = madeRaw !== undefined ? madeRaw : !(skipped === true) && actualRepsRaw >= targetReps;
  let actualWeightKg = actualWeightRaw;
  let actualReps = actualRepsRaw;
  let missedReps = missedRepsRaw;
  // Политика makeSkippedSetLog: пропуск — без факта. Противоречивые поля нормализуем
  // (made=false, факт/повторы/недоработка=0, без rpe и event-метрик); цель/targetWeightKg/
  // targetReps/note/week/day/exerciseId/setIndex/ts/occurrence/id сохраняются. Предупреждение —
  // только если реально что-то исправлено (валидная нулевая skipped-запись не шумит).
  if (skipped === true) {
    const hasContradictoryFact =
      madeRaw === true ||
      actualWeightRaw !== 0 ||
      actualRepsRaw !== 0 ||
      missedRepsRaw !== 0 ||
      rpe !== undefined ||
      actualDistanceM !== undefined ||
      actualTimeSec !== undefined;
    made = false;
    if (hasContradictoryFact) {
      actualWeightKg = 0;
      actualReps = 0;
      missedReps = 0;
      rpe = undefined;
      actualDistanceM = undefined;
      actualTimeSec = undefined;
      warnings.push(`${prefix}skipped-запись нормализована (факт обнулён)`);
    }
  }
  const id = idRaw ?? generatedLogId(planId, date, week, day, exerciseId, occurrence, setIndex);

  const out: Record<string, unknown> = {
    id,
    planId,
    date,
    week,
    day,
    sessionTag: typeof sessionTagRaw === 'string' ? sessionTagRaw : '',
    exerciseId,
    exerciseName: typeof exerciseNameRaw === 'string' ? exerciseNameRaw : '',
    setIndex,
    targetWeightKg: targetWeightRaw,
    targetReps,
    actualWeightKg,
    actualReps,
    missedReps,
    made,
    ts,
  };
  if (rpe !== undefined) out.rpe = rpe;
  if (note !== undefined) out.note = note;
  if (skipped !== undefined) out.skipped = skipped;
  if (occurrence !== undefined) out.occurrence = occurrence;
  if (actualDistanceM !== undefined) out.actualDistanceM = actualDistanceM;
  if (actualTimeSec !== undefined) out.actualTimeSec = actualTimeSec;
  return { log: out as unknown as SSessionSetLog, warnings, error: null };
}

/**
 * Разбор JSON импорта журнала: конверт бэкапа { version, kind, logs } (version/kind проверяются,
 * если присутствуют) или простой массив записей. Невалидные записи пропускаются с warnings
 * и учитываются в skipped. Ошибки — русские, с причиной; пустой/невалидный JSON → ok:false.
 */
export function parseSessionLogImportJson(text: string): SessionLogImportParseResult {
  const raw = typeof text === 'string' ? text.replace(/^\uFEFF/, '').trim() : '';
  if (!raw) return { ok: false, error: 'JSON пуст: нет данных для импорта.', warnings: [], skipped: 0 };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      error: `Некорректный JSON: ${err instanceof Error ? err.message : String(err)}`,
      warnings: [],
      skipped: 0,
    };
  }
  let entries: unknown[];
  if (Array.isArray(data)) {
    entries = data;
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.kind !== undefined && obj.kind !== SESSION_LOG_BACKUP_KIND) {
      return {
        ok: false,
        error: `Файл не является бэкапом журнала BodyBuildHealth: ожидается kind «${SESSION_LOG_BACKUP_KIND}», получено «${String(obj.kind)}».`,
        warnings: [],
        skipped: 0,
      };
    }
    if (obj.version !== undefined && obj.version !== SESSION_LOG_BACKUP_VERSION) {
      return {
        ok: false,
        error: `Неподдерживаемая версия бэкапа журнала: ${String(obj.version)}. Поддерживается версия ${SESSION_LOG_BACKUP_VERSION}.`,
        warnings: [],
        skipped: 0,
      };
    }
    if (!Array.isArray(obj.logs)) {
      return {
        ok: false,
        error: 'Некорректный формат: ожидается массив записей журнала или объект-бэкап с полем logs.',
        warnings: [],
        skipped: 0,
      };
    }
    entries = obj.logs;
  } else {
    return {
      ok: false,
      error: 'Некорректный формат: ожидается массив записей журнала или объект-бэкап с полем logs.',
      warnings: [],
      skipped: 0,
    };
  }

  if (entries.length === 0) {
    return { ok: false, error: 'В файле нет записей журнала — импортировать нечего.', warnings: [], skipped: 0 };
  }

  const logs: SSessionSetLog[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  let suppressed = 0;
  const pushWarning = (w: string) => {
    if (warnings.length < MAX_PARSE_WARNINGS) warnings.push(w);
    else suppressed += 1;
  };
  for (let i = 0; i < entries.length; i++) {
    const res = normalizeImportedLog(entries[i], i + 1);
    if (res.error) {
      skipped += 1;
      pushWarning(res.error);
      continue;
    }
    for (const w of res.warnings) pushWarning(w);
    if (res.log) logs.push(res.log);
  }
  if (suppressed > 0) warnings.push(`…и ещё ${suppressed} предупреждений не показано`);
  if (logs.length === 0) {
    return {
      ok: false,
      error: 'В файле нет корректных записей журнала — импорт отменён.',
      warnings,
      skipped,
    };
  }
  return { ok: true, logs, warnings, skipped };
}

/** Ключ слота журнала (как в раннере/канонических логах + occurrence по умолчанию 0). */
function logSlotKey(log: SSessionSetLog): string | null {
  if (!isPlainLog(log)) return null;
  const exId = log.exerciseId != null ? String(log.exerciseId) : '';
  if (exId !== '') {
    const base = `k:${String(log.planId ?? '')}|${Number(log.week)}|${
      log.day != null ? Number(log.day) : ''
    }|${exId}|${log.setIndex != null ? Number(log.setIndex) : ''}`;
    return `${base}|o${occurrenceOf(log)}`;
  }
  if (typeof log.id === 'string' && log.id !== '') return `id:${log.id}`;
  return null;
}

const SAME_LOG_FIELDS = [
  'id',
  'planId',
  'date',
  'week',
  'day',
  'sessionTag',
  'exerciseId',
  'exerciseName',
  'setIndex',
  'targetWeightKg',
  'targetReps',
  'actualWeightKg',
  'actualReps',
  'missedReps',
  'made',
  'rpe',
  'note',
  'ts',
] as const;

function sameLogEntry(a: SSessionSetLog, b: SSessionSetLog): boolean {
  const aa = a as unknown as Record<string, unknown>;
  const bb = b as unknown as Record<string, unknown>;
  for (const k of SAME_LOG_FIELDS) {
    const av = aa[k] === null ? undefined : aa[k];
    const bv = bb[k] === null ? undefined : bb[k];
    if (av !== bv) return false;
  }
  // Опциональные поля сравниваем в нормализованном виде (отсутствие = false / 0).
  if ((skippedOf(a) ?? false) !== (skippedOf(b) ?? false)) return false;
  if (occurrenceOf(a) !== occurrenceOf(b)) return false;
  // F-5: единицы ивента — отсутствие/невалидное значение = undefined.
  const posOrUndef = (v: unknown): number | undefined => (isFiniteNum(v) && v > 0 ? v : undefined);
  if (posOrUndef((a as AnyLog).actualDistanceM) !== posOrUndef((b as AnyLog).actualDistanceM)) return false;
  if (posOrUndef((a as AnyLog).actualTimeSec) !== posOrUndef((b as AnyLog).actualTimeSec)) return false;
  return true;
}

export interface SessionLogMergeResult {
  logs: SSessionSetLog[];
  /** Новые слоты, добавленные в журнал. */
  added: number;
  /** Существующие слоты, заменённые изменённой записью. */
  updated: number;
  /** Идентичные существующей записи слота — без изменений (идемпотентность). */
  skipped: number;
  warnings: string[];
}

/**
 * Слияние импортируемых записей с текущим журналом (политика слота как в раннере):
 *  - идентичная любой живой записи слота (sameLogEntry) — skipped, остальные живые записи
 *    слота не трогаются (идемпотентность round-trip даже при легаси-дублях слота);
 *  - изменённая запись с тем же id, что у живой записи слота, заменяет только запись(и)
 *    с этим id (updated, встаёт в конец); прочие живые записи слота сохраняются;
 *  - если жива ровно одна запись слота из текущего журнала (и в этом импорте её идентичная
 *    версия ещё не встречалась), запись с другим id заменяет её (updated, прежний upsert);
 *  - иначе (несколько живых записей слота / дубли внутри импорта) запись с новым id
 *    добавляется (added) без удаления существующих: легаси-дубли не теряются, импорт
 *    в пустой журнал дублей сохраняет обе, повторный импорт бэкапа идемпотентен
 *    (added=0, updated=0, skipped=logs.length). Канонический выбор среди дублей слота —
 *    как и раньше за canonicalPlanLogs.
 * Итог ограничен SESSION_LOG_CAP: сохраняются последние SESSION_LOG_CAP записей с
 * предупреждением (счётчики учитывают только оставшиеся операции).
 * Входные массивы/записи не мутируются.
 */
export function mergeSessionLogImport(current: SSessionSetLog[], incoming: SSessionSetLog[]): SessionLogMergeResult {
  const base = (Array.isArray(current) ? current : []).filter(isPlainLog);
  const inc = (Array.isArray(incoming) ? incoming : []).filter(isPlainLog);
  interface Slot {
    entry: SSessionSetLog;
    alive: boolean;
    origin: 'base' | 'incoming';
    op?: 'added' | 'updated';
  }
  const slots: Slot[] = base.map((entry) => ({ entry, alive: true, origin: 'base' }));
  const byKey = new Map<string, number[]>();
  base.forEach((entry, i) => {
    const key = logSlotKey(entry);
    if (key === null) return;
    const arr = byKey.get(key);
    if (arr) arr.push(i);
    else byKey.set(key, [i]);
  });

  const warnings: string[] = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;
  // Слоты, для которых в этом импорте уже встретилась идентичная запись: следующие
  // несовпадающие записи того же слота не должны заменять подтверждённую базовую.
  const seenIdenticalSlots = new Set<string>();
  for (const entry of inc) {
    const key = logSlotKey(entry);
    if (key === null) {
      slots.push({ entry, alive: true, origin: 'incoming', op: 'added' });
      added += 1;
      continue;
    }
    const existingIdx = byKey.get(key) ?? [];
    const aliveExisting = existingIdx.filter((i) => slots[i] && slots[i].alive);
    // 1) Идентичная запись уже жива в слоте — skipped, остальные записи слота не трогаем.
    if (aliveExisting.some((i) => sameLogEntry(slots[i].entry, entry))) {
      skipped += 1;
      seenIdenticalSlots.add(key);
      continue;
    }
    // 2) Изменённая версия с тем же id — обновляем только её; легаси-дубли/другие id живы.
    const entryId = typeof entry.id === 'string' && entry.id !== '' ? entry.id : null;
    const sameIdIdx =
      entryId === null
        ? []
        : aliveExisting.filter((i) => typeof slots[i].entry.id === 'string' && slots[i].entry.id === entryId);
    if (sameIdIdx.length > 0) {
      for (const i of sameIdIdx) slots[i].alive = false;
      const idx = slots.length;
      slots.push({ entry, alive: true, origin: 'incoming', op: 'updated' });
      const remaining = aliveExisting.filter((i) => !sameIdIdx.includes(i));
      byKey.set(key, [...remaining, idx]);
      updated += 1;
      continue;
    }
    // 3) Одиночная живая запись слота из текущего журнала — обычный upsert заменой
    //    (как раньше). Если живых несколько или запись добавлена этим же импортом
    //    (дубли слота в бэккапе/пустом журнале) — добавляем, не удаляя существующие.
    const singleBaseAlive =
      aliveExisting.length === 1 && slots[aliveExisting[0]].origin === 'base' && !seenIdenticalSlots.has(key);
    if (singleBaseAlive) {
      const target = aliveExisting[0];
      slots[target].alive = false;
      const idx = slots.length;
      slots.push({ entry, alive: true, origin: 'incoming', op: 'updated' });
      byKey.set(key, [idx]);
      updated += 1;
      continue;
    }
    const idx = slots.length;
    slots.push({ entry, alive: true, origin: 'incoming', op: 'added' });
    byKey.set(key, [...aliveExisting, idx]);
    added += 1;
  }

  const live = slots.filter((s) => s.alive);
  if (live.length > SESSION_LOG_CAP) {
    const dropCount = live.length - SESSION_LOG_CAP;
    const dropped = live.slice(0, dropCount);
    for (const s of dropped) {
      if (s.origin !== 'incoming') continue;
      if (s.op === 'added') added = Math.max(0, added - 1);
      else if (s.op === 'updated') updated = Math.max(0, updated - 1);
    }
    const logs = live.slice(dropCount).map((s) => s.entry);
    warnings.push(
      `Журнал ограничен ${SESSION_LOG_CAP} записями: сохранены последние ${SESSION_LOG_CAP}, отброшено старых — ${dropCount}.`,
    );
    return { logs, added, updated, skipped, warnings };
  }
  return { logs: live.map((s) => s.entry), added, updated, skipped, warnings };
}

export interface SessionLogImportOptions {
  /** false — только разобрать/слить без записи в localStorage (по умолчанию true). */
  save?: boolean;
  /** Явный текущий журнал (тесты/родитель); по умолчанию loadSessionLog(). */
  current?: SSessionSetLog[];
}

export interface SessionLogImportResult {
  ok: boolean;
  logs?: SSessionSetLog[];
  added?: number;
  updated?: number;
  /** Идентичные существующие записи (не менялись). */
  skipped?: number;
  /** Невалидные записи, пропущенные парсером. */
  invalid?: number;
  warnings?: string[];
  error?: string;
  saved?: boolean;
}

/**
 * Импорт JSON журнала: разбор → слияние с текущим журналом → сохранение через saveSessionLog.
 * Возвращает итоговый журнал и счётчики для UI; при ошибке парсинга/сохранения — ok:false
 * с честной причиной (текущий журнал при этом не перезаписывается).
 */
export function importSessionLogJson(text: string, opts?: SessionLogImportOptions): SessionLogImportResult {
  const parsed = parseSessionLogImportJson(text);
  const baseWarnings = parsed.warnings ? [...parsed.warnings] : [];
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.error ?? 'Не удалось разобрать JSON журнала.',
      warnings: baseWarnings,
      invalid: parsed.skipped ?? 0,
      saved: false,
    };
  }
  const current = opts && opts.current !== undefined ? opts.current : loadSessionLog();
  const merge = mergeSessionLogImport(current, parsed.logs ?? []);
  const warnings = [...baseWarnings, ...merge.warnings];
  const shouldSave = opts?.save !== false;
  if (shouldSave) {
    const savedOk = saveSessionLog(merge.logs);
    if (!savedOk) {
      return {
        ok: false,
        error: 'Не удалось сохранить журнал на устройстве (хранилище недоступно).',
        warnings,
        logs: merge.logs,
        added: merge.added,
        updated: merge.updated,
        skipped: merge.skipped,
        invalid: parsed.skipped ?? 0,
        saved: false,
      };
    }
  }
  return {
    ok: true,
    logs: merge.logs,
    added: merge.added,
    updated: merge.updated,
    skipped: merge.skipped,
    invalid: parsed.skipped ?? 0,
    warnings,
    saved: shouldSave,
  };
}

/**
 * Сохранение CSV всей истории через core/apk-share (strength_session_log_history.csv).
 * Пустой журнал → false без вызова выдачи; сбой/исключение → честный false (не бросает).
 */
export async function exportSessionLogCsv(logs: SSessionSetLog[]): Promise<boolean> {
  try {
    const csv = buildSessionLogCsv(logs);
    if (!csv) return false;
    const out = await saveCsvApk(SESSION_LOG_HISTORY_CSV_FILENAME, csv);
    return out !== 'failed';
  } catch {
    return false;
  }
}

/**
 * Сохранение JSON-бэкапа журнала через core/apk-share (strength_session_log_backup.json,
 * mime application/json — без BOM). Пустой журнал → false без вызова выдачи; сбой/исключение → false.
 */
export async function exportSessionLogJson(logs: SSessionSetLog[]): Promise<boolean> {
  try {
    const json = buildSessionLogBackupJson(logs);
    if (!json) return false;
    const out = await saveTextFileApk(SESSION_LOG_BACKUP_JSON_FILENAME, json, 'application/json;charset=utf-8');
    return out !== 'failed';
  } catch {
    return false;
  }
}
