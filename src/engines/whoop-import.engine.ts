/**
 * whoop-import.engine.ts — импорт CSV-экспорта Whoop (сон и восстановление), D-14 / pulse.
 *
 * Whoop отдаёт таблицы с разными названиями колонок и единицами (чч:мм:сс, «7.5 h»,
 * «450 min», «45 ms», «58 bpm», «72%»), поэтому разбор идёт по нормализованным именам
 * колонок и явным подсказкам единиц в заголовке. Разбор локальный, без сети.
 *
 * Хранилище: чистый merge в формат `WearableTelemetryPayload` (`he_wearable_daily` /
 * `he_wearable_history_v1`); схема бриджа не меняется — Whoop-поля кладутся в
 * необязательное вложенное `whoop`, а стандартные `morningHRV` / `restingHR` /
 * `sleepHours` заполняются ТОЛЬКО если их ещё нет (существующие данные не перезаписываются).
 */
import {
  WEARABLE_HISTORY_MAX_DAYS,
  type WearableSource,
  type WearableTelemetryPayload,
} from '../core/health-telemetry-bridge';
import { isIsoDate, localIsoDate, shiftIsoDate } from '../core/local-date';

export interface WhoopDayDetail {
  /** Нормализованное начало сна: `YYYY-MM-DDTHH:MM(:SS)` или `HH:MM`, если даты нет. */
  sleepOnset?: string;
  /** Нормализованное пробуждение: `YYYY-MM-DDTHH:MM(:SS)` или `HH:MM`, если даты нет. */
  wakeOnset?: string;
  asleepMin?: number;
  remMin?: number;
  deepMin?: number;
  lightMin?: number;
  awakeMin?: number;
  /** Recovery, % (0..100). */
  recoveryPct?: number;
  /** HRV, мс. */
  hrvMs?: number;
  /** Пульс покоя, уд/мин. */
  rhrBpm?: number;
}

export interface WhoopDayRecord extends WhoopDayDetail {
  date: string;
}

/** Дневной payload носимого с необязательным Whoop-блоком (схема бриджа не меняется). */
export interface WhoopWearableDaily extends WearableTelemetryPayload {
  whoop?: WhoopDayDetail;
}

export type WhoopParseKind = 'sleep' | 'recovery';
export type WhoopImportErrorCode = 'empty' | 'not-whoop-csv';

/** Честная ошибка структуры файла (невалидные строки не бросают — они идут в `skipped`). */
export class WhoopImportError extends Error {
  readonly code: WhoopImportErrorCode;

  constructor(message: string, code: WhoopImportErrorCode) {
    super(message);
    this.name = 'WhoopImportError';
    this.code = code;
  }
}

export interface WhoopParseResult {
  kind: WhoopParseKind;
  records: WhoopDayRecord[];
  totalRows: number;
  skipped: number;
  warnings: string[];
  dateFrom: string | null;
  dateTo: string | null;
}

/* ── CSV-разбор ─────────────────────────────────────────────────────────── */

interface ColumnInfo {
  index: number;
  tokens: string[];
  norm: string;
}

interface HeaderCandidate {
  lineIndex: number;
  delim: string;
  columns: ColumnInfo[];
}

interface SleepColumns {
  date: number;
  sleepOnset: number;
  wakeOnset: number;
  asleep: number;
  rem: number;
  deep: number;
  light: number;
  awake: number;
}

interface RecoveryColumns {
  date: number;
  recovery: number;
  hrv: number;
  rhr: number;
}

interface SleepHeader extends HeaderCandidate {
  cols: SleepColumns;
}

interface RecoveryHeader extends HeaderCandidate {
  cols: RecoveryColumns;
}

const stripBom = (text: string): string => String(text ?? '').replace(/^\uFEFF/, '');

function detectDelimiter(sample: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQ = false;
  for (const ch of sample) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && counts[ch] !== undefined) counts[ch] += 1;
  }
  let best = ',';
  let max = -1;
  for (const d of [',', ';', '\t']) {
    if (counts[d] > max) {
      max = counts[d];
      best = d;
    }
  }
  return best;
}

function parseCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQ = !inQ;
      }
    } else if (ch === delim && !inQ) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function normalizeHeader(raw: string): { tokens: string[]; norm: string } {
  const lower = raw
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .trim();
  const tokens = lower.split(/[^a-z0-9а-яё]+/i).filter(Boolean);
  return { tokens, norm: tokens.join(' ') };
}

function candidateHeaders(lines: string[]): HeaderCandidate[] {
  const nonEmpty: { line: string; index: number }[] = [];
  for (let i = 0; i < lines.length && nonEmpty.length < 10; i += 1) {
    if (lines[i].trim() !== '') nonEmpty.push({ line: lines[i], index: i });
  }
  if (nonEmpty.length === 0) return [];
  const delim = detectDelimiter(
    nonEmpty
      .slice(0, 6)
      .map((x) => x.line)
      .join('\n'),
  );
  const out: HeaderCandidate[] = [];
  for (const { line, index } of nonEmpty.slice(0, 8)) {
    const cells = parseCsvLine(line, delim);
    if (cells.length < 2) continue;
    out.push({
      lineIndex: index,
      delim,
      columns: cells.map((raw, colIndex) => ({ index: colIndex, ...normalizeHeader(raw) })),
    });
  }
  return out;
}

function pickColumn(columns: ColumnInfo[], used: Set<number>, test: (col: ColumnInfo) => boolean): number {
  for (const col of columns) {
    if (!used.has(col.index) && test(col)) {
      used.add(col.index);
      return col.index;
    }
  }
  return -1;
}

function matchSleepColumns(columns: ColumnInfo[]): SleepColumns | null {
  const used = new Set<number>();
  const date = pickColumn(columns, used, (c) =>
    c.tokens.some((t) => t === 'date' || t === 'day' || t === 'дата' || t === 'день'),
  );
  const wakeOnset = pickColumn(columns, used, (c) => {
    const t = c.tokens;
    const hasWake =
      t.includes('wake') || t.includes('wakeup') || t.includes('woke') || t.includes('подъем') || t.includes('подъём');
    if (t.includes('пробуждение')) return true;
    return hasWake && (t.includes('onset') || t.includes('start') || t.includes('time') || t.includes('up'));
  });
  const sleepOnset = pickColumn(columns, used, (c) => {
    const t = c.tokens;
    if (t.includes('bedtime') || (t.includes('bed') && t.includes('time'))) return true;
    if (t.includes('sleep') && (t.includes('onset') || t.includes('start'))) return true;
    if (t.includes('fall') && t.includes('asleep')) return true;
    return t.includes('засыпание') || (t.includes('начало') && t.includes('сна'));
  });
  const asleep = pickColumn(columns, used, (c) => {
    const t = c.tokens;
    if (t.includes('count') || t.includes('number') || t.includes('events') || t.includes('onset')) return false;
    if (t.includes('asleep')) return true;
    if (t.includes('total') && t.includes('sleep')) return true;
    if (t.includes('sleep') && (t.includes('duration') || t.includes('time'))) {
      return (
        !t.includes('rem') &&
        !t.includes('deep') &&
        !t.includes('light') &&
        !t.includes('awake') &&
        !t.includes('core') &&
        !t.includes('sws')
      );
    }
    return false;
  });
  const rem = pickColumn(
    columns,
    used,
    (c) =>
      c.tokens.includes('rem') ||
      (c.tokens.includes('rapid') && c.tokens.includes('eye')) ||
      c.tokens.some((t) => t.startsWith('быстр')),
  );
  const deep = pickColumn(columns, used, (c) => {
    const t = c.tokens;
    return (
      t.includes('deep') ||
      t.includes('sws') ||
      (t.includes('slow') && t.includes('wave')) ||
      t.includes('n3') ||
      t.some((x) => x.startsWith('глубок'))
    );
  });
  const light = pickColumn(columns, used, (c) => {
    const t = c.tokens;
    return (
      t.includes('light') ||
      t.includes('core') ||
      t.includes('n1') ||
      t.includes('n2') ||
      t.some((x) => x.startsWith('лёгк') || x.startsWith('легк'))
    );
  });
  const awake = pickColumn(columns, used, (c) => {
    const t = c.tokens;
    if (t.includes('onset') || t.includes('count') || t.includes('number') || t.includes('events')) return false;
    return t.includes('awake') || t.some((x) => x.startsWith('бодрств'));
  });
  const hasData = wakeOnset >= 0 || sleepOnset >= 0 || asleep >= 0 || rem >= 0 || deep >= 0 || light >= 0 || awake >= 0;
  if (!hasData) return null;
  return { date, sleepOnset, wakeOnset, asleep, rem, deep, light, awake };
}

function matchRecoveryColumns(columns: ColumnInfo[]): RecoveryColumns | null {
  const used = new Set<number>();
  const date = pickColumn(columns, used, (c) =>
    c.tokens.some((t) => t === 'date' || t === 'day' || t === 'дата' || t === 'день'),
  );
  const recovery = pickColumn(
    columns,
    used,
    (c) => c.tokens.includes('recovery') || c.tokens.includes('восстановление'),
  );
  const hrv = pickColumn(
    columns,
    used,
    (c) =>
      c.tokens.includes('hrv') ||
      c.tokens.includes('rmssd') ||
      (c.tokens.includes('heart') && c.tokens.includes('rate') && c.tokens.includes('variability')),
  );
  const rhr = pickColumn(
    columns,
    used,
    (c) =>
      c.tokens.includes('rhr') ||
      (c.tokens.includes('resting') &&
        (c.tokens.includes('heart') || c.tokens.includes('hr') || c.tokens.includes('rate'))) ||
      (c.tokens.includes('пульс') && c.tokens.includes('покоя')),
  );
  if (recovery < 0 && hrv < 0 && rhr < 0) return null;
  return { date, recovery, hrv, rhr };
}

function findSleepHeader(lines: string[]): SleepHeader | null {
  for (const cand of candidateHeaders(lines)) {
    const cols = matchSleepColumns(cand.columns);
    if (cols) return { ...cand, cols };
  }
  return null;
}

function findRecoveryHeader(lines: string[]): RecoveryHeader | null {
  for (const cand of candidateHeaders(lines)) {
    const cols = matchRecoveryColumns(cand.columns);
    if (cols) return { ...cand, cols };
  }
  return null;
}

/* ── Единицы и даты ─────────────────────────────────────────────────────── */

type DurationUnitHint = 'min' | 'hour' | 'sec' | null;

function unitHintOf(column: ColumnInfo | undefined): DurationUnitHint {
  if (!column) return null;
  const t = column.tokens;
  if (t.includes('ms')) return null;
  if (t.includes('h') || t.includes('hr') || t.includes('hrs') || t.includes('hour') || t.includes('hours')) {
    return 'hour';
  }
  if (t.includes('час') || t.includes('часа') || t.includes('часов')) return 'hour';
  if (t.includes('min') || t.includes('mins') || t.includes('minute') || t.includes('minutes')) return 'min';
  if (t.includes('мин') || t.includes('минуты') || t.includes('минут')) return 'min';
  if (t.includes('sec') || t.includes('secs') || t.includes('second') || t.includes('seconds')) return 'sec';
  if (t.includes('сек') || t.includes('секунды') || t.includes('секунд')) return 'sec';
  return null;
}

/**
 * Длительность → минуты. Поддерживает `H:MM:SS`, `MM:SS` (при hint=sec),
 * `7h 30m`, `7.5 h`, `450 min`, `27000 s`, `450` (минуты; дробное ≤ 24 без
 * единицы в заголовке трактуется как часы: `7.5` → 450 мин).
 */
function parseDurationValue(raw: string, hint: DurationUnitHint): { minutes: number } | 'invalid' | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  const normalized = s.replace(/,/g, '.');
  const colon = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d(?:\.\d+)?))?$/.exec(normalized);
  if (colon) {
    const first = Number(colon[1]);
    const second = Number(colon[2]);
    if (colon[3] !== undefined) return { minutes: first * 60 + second + Number(colon[3]) / 60 };
    if (hint === 'sec') return { minutes: first + second / 60 };
    return { minutes: first * 60 + second };
  }
  const unitRe =
    /(\d+(?:\.\d+)?)\s*(milliseconds?|minutes?|mins?|seconds?|secs?|hours?|hrs?|час(?:а|ов)?|мин(?:ут[аы]?)?|сек(?:унд[аы]?)?|ms|m|s|h|ч|м|с)(?![a-zа-яё])/g;
  let rest = normalized;
  let total = 0;
  let found = false;
  let match: RegExpExecArray | null;
  while ((match = unitRe.exec(normalized)) !== null) {
    found = true;
    const v = Number(match[1]);
    if (!Number.isFinite(v)) return 'invalid';
    const u = match[2];
    if (u === 'ms' || u.startsWith('millisecond')) total += v / 60000;
    else if (u === 's' || u === 'с' || u.startsWith('sec') || u.startsWith('сек')) total += v / 60;
    else if (u === 'm' || u === 'м' || u.startsWith('min') || u.startsWith('мин')) total += v;
    else total += v * 60;
    rest = rest.replace(match[0], ' ');
  }
  if (found) {
    if (rest.replace(/[\s,;+]/g, '') !== '') return 'invalid';
    return { minutes: total };
  }
  if (/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) {
    const v = Number(normalized);
    if (!Number.isFinite(v) || v < 0) return 'invalid';
    if (hint === 'hour') return { minutes: v * 60 };
    if (hint === 'sec') return { minutes: v / 60 };
    if (hint === 'min') return { minutes: v };
    if (normalized.includes('.') && v <= 24) return { minutes: v * 60 };
    return { minutes: v };
  }
  return 'invalid';
}

type NumericUnitParse = { value: number; unit: string } | 'invalid' | null;

function parseValueWithUnit(raw: string): NumericUnitParse {
  const s = raw.trim().toLowerCase().replace(/,/g, '.');
  if (!s) return null;
  const m = /^([+-]?\d+(?:\.\d+)?)\s*([a-zа-яё%/]+)?$/.exec(s);
  if (!m) return 'invalid';
  const value = Number(m[1]);
  if (!Number.isFinite(value)) return 'invalid';
  return { value, unit: m[2] || '' };
}

function parsePercentValue(raw: string): number | 'invalid' | null {
  const p = parseValueWithUnit(raw);
  if (p === null || p === 'invalid') return p;
  if (!['', '%', 'pct', 'percent', 'проц'].includes(p.unit)) return 'invalid';
  if (!(p.value >= 0 && p.value <= 100)) return 'invalid';
  return Math.round(p.value * 10) / 10;
}

function parseHrvMs(raw: string): number | 'invalid' | null {
  const p = parseValueWithUnit(raw);
  if (p === null || p === 'invalid') return p;
  let v = p.value;
  if (p.unit === 's' || p.unit === 'sec' || p.unit === 'с') v *= 1000;
  else if (!['', 'ms', 'мс', 'msec'].includes(p.unit)) return 'invalid';
  // Sanity-диапазон сырых данных, не медицинская норма.
  if (!(v > 0 && v <= 500)) return 'invalid';
  return Math.round(v * 10) / 10;
}

function parseRhrBpm(raw: string): number | 'invalid' | null {
  const p = parseValueWithUnit(raw);
  if (p === null || p === 'invalid') return p;
  if (!['', 'bpm'].includes(p.unit)) return 'invalid';
  // Sanity-диапазон сырых данных, не медицинская норма.
  if (!(p.value >= 20 && p.value <= 250)) return 'invalid';
  return Math.round(p.value);
}

interface ParsedDateTime {
  dateIso?: string;
  hhmm?: string;
  hhmmss?: string;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function parseWhoopTimestamp(raw: string): ParsedDateTime | null {
  const s = raw.trim();
  if (!s) return null;
  const mkDate = (y: number, mo: number, d: number): string | null => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
    const iso = `${y}-${pad2(mo)}-${pad2(d)}`;
    return isIsoDate(iso) ? iso : null;
  };
  const mkTime = (
    hRaw: number,
    mRaw: number,
    sRaw?: number,
    ampm?: string,
  ): { hhmm: string; hhmmss: string } | null => {
    let h = hRaw;
    const m = mRaw;
    const sec = sRaw ?? 0;
    if (ampm) {
      if (h < 1 || h > 12) return null;
      if (ampm === 'pm' && h !== 12) h += 12;
      if (ampm === 'am' && h === 12) h = 0;
    }
    if (h < 0 || h > 23 || m < 0 || m > 59 || sec < 0 || sec > 59) return null;
    const hhmm = `${pad2(h)}:${pad2(m)}`;
    return { hhmm, hhmmss: `${hhmm}:${pad2(sec)}` };
  };

  // ISO с явной зоной (Z / ±HH:MM) — это момент времени, переводим в локальное.
  if (/\d{4}-\d{2}-\d{2}T/.test(s) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const t = Date.parse(s);
    if (Number.isFinite(t)) {
      const d = new Date(t);
      const hhmm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      return { dateIso: localIsoDate(d), hhmm, hhmmss: `${hhmm}:${pad2(d.getSeconds())}` };
    }
    return null;
  }

  // Только время.
  let m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) {
    const t = mkTime(Number(m[1]), Number(m[2]), m[3] !== undefined ? Number(m[3]) : undefined);
    return t ? { hhmm: t.hhmm, hhmmss: t.hhmmss } : null;
  }

  // YYYY-MM-DD[ T]HH:MM[:SS[.mmm]][ AM|PM]
  m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:\s*(am|pm))?)?$/i.exec(
    s,
  );
  if (m) {
    const dateIso = mkDate(Number(m[1]), Number(m[2]), Number(m[3]));
    if (!dateIso) return null;
    if (m[4] !== undefined) {
      const t = mkTime(Number(m[4]), Number(m[5]), m[6] !== undefined ? Number(m[6]) : undefined, m[7]?.toLowerCase());
      if (!t) return null;
      return { dateIso, hhmm: t.hhmm, hhmmss: t.hhmmss };
    }
    return { dateIso };
  }

  // US: M/D/YYYY[ HH:MM[:SS] [AM|PM]]
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(am|pm))?)?$/i.exec(s);
  if (m) {
    const dateIso = mkDate(Number(m[3]), Number(m[1]), Number(m[2]));
    if (!dateIso) return null;
    if (m[4] !== undefined) {
      const t = mkTime(Number(m[4]), Number(m[5]), m[6] !== undefined ? Number(m[6]) : undefined, m[7]?.toLowerCase());
      if (!t) return null;
      return { dateIso, hhmm: t.hhmm, hhmmss: t.hhmmss };
    }
    return { dateIso };
  }

  // EU: DD.MM.YYYY[ HH:MM[:SS]]
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    const dateIso = mkDate(Number(m[3]), Number(m[2]), Number(m[1]));
    if (!dateIso) return null;
    if (m[4] !== undefined) {
      const t = mkTime(Number(m[4]), Number(m[5]), m[6] !== undefined ? Number(m[6]) : undefined);
      if (!t) return null;
      return { dateIso, hhmm: t.hhmm, hhmmss: t.hhmmss };
    }
    return { dateIso };
  }

  const fallback = Date.parse(s);
  if (Number.isFinite(fallback)) {
    const d = new Date(fallback);
    const hhmm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    return { dateIso: localIsoDate(d), hhmm, hhmmss: `${hhmm}:${pad2(d.getSeconds())}` };
  }
  return null;
}

function formatParsedDateTime(parsed: ParsedDateTime | null): string | undefined {
  if (!parsed) return undefined;
  const time = parsed.hhmmss ?? (parsed.hhmm ? `${parsed.hhmm}:00` : undefined);
  if (parsed.dateIso && time) return `${parsed.dateIso}T${time}`;
  if (parsed.dateIso) return parsed.dateIso;
  return parsed.hhmm ?? parsed.hhmmss;
}

function parseWhoopDateOnly(raw: string): string | null {
  const parsed = parseWhoopTimestamp(raw);
  return parsed?.dateIso ?? null;
}

/* ── Парсеры сон / восстановление ───────────────────────────────────────── */

function finalizeResult(
  kind: WhoopParseKind,
  recordsByDate: Map<string, WhoopDayRecord>,
  totalRows: number,
  skipped: number,
  warnings: string[],
): WhoopParseResult {
  const records = [...recordsByDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    kind,
    records,
    totalRows,
    skipped,
    warnings,
    dateFrom: records.length > 0 ? records[0].date : null,
    dateTo: records.length > 0 ? records[records.length - 1].date : null,
  };
}

function addWarning(warnings: string[], text: string): void {
  if (warnings.length < 40) warnings.push(text);
  else if (warnings.length === 40) warnings.push('…часть предупреждений скрыта');
}

function fillMissingDetail(target: WhoopDayDetail, source: WhoopDayDetail): void {
  if (target.sleepOnset === undefined && source.sleepOnset !== undefined) target.sleepOnset = source.sleepOnset;
  if (target.wakeOnset === undefined && source.wakeOnset !== undefined) target.wakeOnset = source.wakeOnset;
  if (target.asleepMin === undefined && source.asleepMin !== undefined) target.asleepMin = source.asleepMin;
  if (target.remMin === undefined && source.remMin !== undefined) target.remMin = source.remMin;
  if (target.deepMin === undefined && source.deepMin !== undefined) target.deepMin = source.deepMin;
  if (target.lightMin === undefined && source.lightMin !== undefined) target.lightMin = source.lightMin;
  if (target.awakeMin === undefined && source.awakeMin !== undefined) target.awakeMin = source.awakeMin;
  if (target.recoveryPct === undefined && source.recoveryPct !== undefined) target.recoveryPct = source.recoveryPct;
  if (target.hrvMs === undefined && source.hrvMs !== undefined) target.hrvMs = source.hrvMs;
  if (target.rhrBpm === undefined && source.rhrBpm !== undefined) target.rhrBpm = source.rhrBpm;
}

/**
 * Разобрать CSV сна Whoop. Валидные строки сохраняются; невалидные пропускаются
 * со счётчиком `skipped` и предупреждением. Пустой файл / не тот CSV → `WhoopImportError`.
 */
export function parseWhoopSleepCsv(text: string): WhoopParseResult {
  const raw = stripBom(text);
  if (!raw.trim()) throw new WhoopImportError('Файл Whoop пуст — CSV не содержит данных.', 'empty');
  const lines = raw.split(/\r?\n/);
  const header = findSleepHeader(lines);
  if (!header) {
    if (findRecoveryHeader(lines)) {
      throw new WhoopImportError(
        'Это CSV восстановления Whoop, а не сна: используйте parseWhoopRecoveryCsv или авто-разбор parseWhoopCsv.',
        'not-whoop-csv',
      );
    }
    throw new WhoopImportError(
      'Не удалось распознать CSV сна Whoop: нужны колонки Sleep Onset / Wake Onset / Asleep Duration / REM / Deep / Light / Awake.',
      'not-whoop-csv',
    );
  }

  const cols = header.cols;
  const warnings: string[] = [];
  const recordsByDate = new Map<string, WhoopDayRecord>();
  let totalRows = 0;
  let skipped = 0;
  const cellAt = (cells: string[], idx: number): string => (idx >= 0 && idx < cells.length ? cells[idx] : '');

  for (let i = header.lineIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    totalRows += 1;
    const cells = parseCsvLine(line, header.delim);
    const fieldErrors: string[] = [];

    const readDuration = (idx: number, label: string): number | undefined => {
      if (idx < 0) return undefined;
      const rawVal = cellAt(cells, idx);
      if (!rawVal.trim()) return undefined;
      const parsed = parseDurationValue(rawVal, unitHintOf(header.columns[idx]));
      if (parsed === 'invalid' || parsed === null) {
        fieldErrors.push(`${label}: «${rawVal}» не распознано`);
        return undefined;
      }
      if (!(parsed.minutes >= 0) || parsed.minutes > 1440) {
        fieldErrors.push(`${label}: «${rawVal}» вне 0–1440 мин`);
        return undefined;
      }
      return Math.round(parsed.minutes * 10) / 10;
    };

    const onsetRaw = cellAt(cells, cols.sleepOnset);
    const wakeRaw = cellAt(cells, cols.wakeOnset);
    const onset = onsetRaw.trim() ? parseWhoopTimestamp(onsetRaw) : null;
    const wake = wakeRaw.trim() ? parseWhoopTimestamp(wakeRaw) : null;
    if (onsetRaw.trim() && !onset) fieldErrors.push(`Sleep Onset: «${onsetRaw}» не распознано`);
    if (wakeRaw.trim() && !wake) fieldErrors.push(`Wake Onset: «${wakeRaw}» не распознано`);

    const explicitDate = cols.date >= 0 ? parseWhoopDateOnly(cellAt(cells, cols.date)) : null;
    if (cols.date >= 0 && cellAt(cells, cols.date).trim() && !explicitDate) {
      fieldErrors.push(`Date: «${cellAt(cells, cols.date)}» не распознана`);
    }

    let dateIso: string | null = explicitDate;
    if (!dateIso && wake?.dateIso) dateIso = wake.dateIso;
    if (!dateIso && onset?.dateIso) {
      // Старт вечером (≥ 12:00) без даты пробуждения относится к следующему утру.
      dateIso = onset.hhmm && onset.hhmm >= '12:00' ? shiftIsoDate(onset.dateIso, 1) : onset.dateIso;
    }

    const record: WhoopDayRecord | null = dateIso ? { date: dateIso } : null;
    const onsetText = formatParsedDateTime(onset);
    const wakeText = formatParsedDateTime(wake);
    if (record) {
      if (onsetText) record.sleepOnset = onsetText;
      if (wakeText) record.wakeOnset = wakeText;
      const asleepMin = readDuration(cols.asleep, 'Asleep Duration');
      if (asleepMin !== undefined) record.asleepMin = asleepMin;
      const remMin = readDuration(cols.rem, 'REM Duration');
      if (remMin !== undefined) record.remMin = remMin;
      const deepMin = readDuration(cols.deep, 'Deep Duration');
      if (deepMin !== undefined) record.deepMin = deepMin;
      const lightMin = readDuration(cols.light, 'Light Duration');
      if (lightMin !== undefined) record.lightMin = lightMin;
      const awakeMin = readDuration(cols.awake, 'Awake Duration');
      if (awakeMin !== undefined) record.awakeMin = awakeMin;
    }

    const hasData =
      !!record &&
      (record.sleepOnset !== undefined ||
        record.wakeOnset !== undefined ||
        record.asleepMin !== undefined ||
        record.remMin !== undefined ||
        record.deepMin !== undefined ||
        record.lightMin !== undefined ||
        record.awakeMin !== undefined);
    if (!record || !hasData) {
      skipped += 1;
      const reason = fieldErrors.length > 0 ? fieldErrors.join('; ') : 'нет даты или метрик сна';
      addWarning(warnings, `Строка ${i + 1}: пропущена (${reason}).`);
      continue;
    }
    if (fieldErrors.length > 0) addWarning(warnings, `Строка ${i + 1}: ${fieldErrors.join('; ')} — поле пропущено.`);
    const existing = recordsByDate.get(record.date);
    if (existing) {
      fillMissingDetail(existing, record);
      addWarning(warnings, `Строка ${i + 1}: дата ${record.date} уже встречалась — поля дополнены.`);
    } else {
      recordsByDate.set(record.date, record);
    }
  }

  return finalizeResult('sleep', recordsByDate, totalRows, skipped, warnings);
}

/**
 * Разобрать CSV восстановления Whoop (`Date`, `Recovery`, `HRV`, `RHR`).
 * Валидные строки сохраняются; невалидные пропускаются со счётчиком `skipped`.
 */
export function parseWhoopRecoveryCsv(text: string): WhoopParseResult {
  const raw = stripBom(text);
  if (!raw.trim()) throw new WhoopImportError('Файл Whoop пуст — CSV не содержит данных.', 'empty');
  const lines = raw.split(/\r?\n/);
  const header = findRecoveryHeader(lines);
  if (!header) {
    if (findSleepHeader(lines)) {
      throw new WhoopImportError(
        'Это CSV сна Whoop, а не восстановления: используйте parseWhoopSleepCsv или авто-разбор parseWhoopCsv.',
        'not-whoop-csv',
      );
    }
    throw new WhoopImportError(
      'Не удалось распознать CSV восстановления Whoop: нужны колонки Recovery / HRV / RHR.',
      'not-whoop-csv',
    );
  }

  const cols = header.cols;
  const dateCol = cols.date >= 0 ? cols.date : 0;
  const warnings: string[] = [];
  const recordsByDate = new Map<string, WhoopDayRecord>();
  let totalRows = 0;
  let skipped = 0;
  const cellAt = (cells: string[], idx: number): string => (idx >= 0 && idx < cells.length ? cells[idx] : '');

  for (let i = header.lineIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') continue;
    totalRows += 1;
    const cells = parseCsvLine(line, header.delim);
    const fieldErrors: string[] = [];
    const dateRaw = cellAt(cells, dateCol);
    const dateIso = dateRaw.trim() ? parseWhoopDateOnly(dateRaw) : null;
    if (dateRaw.trim() && !dateIso) fieldErrors.push(`Date: «${dateRaw}» не распознана`);

    const record: WhoopDayRecord | null = dateIso ? { date: dateIso } : null;
    if (record) {
      const readMetric = (
        idx: number,
        label: string,
        parse: (s: string) => number | 'invalid' | null,
      ): number | undefined => {
        if (idx < 0) return undefined;
        const rawVal = cellAt(cells, idx);
        if (!rawVal.trim()) return undefined;
        const parsed = parse(rawVal);
        if (parsed === 'invalid' || parsed === null) {
          fieldErrors.push(`${label}: «${rawVal}» не распознано`);
          return undefined;
        }
        return parsed;
      };
      const recoveryPct = readMetric(cols.recovery, 'Recovery', parsePercentValue);
      if (recoveryPct !== undefined) record.recoveryPct = recoveryPct;
      const hrvMs = readMetric(cols.hrv, 'HRV', parseHrvMs);
      if (hrvMs !== undefined) record.hrvMs = hrvMs;
      const rhrBpm = readMetric(cols.rhr, 'RHR', parseRhrBpm);
      if (rhrBpm !== undefined) record.rhrBpm = rhrBpm;
    }

    const hasData =
      !!record && (record.recoveryPct !== undefined || record.hrvMs !== undefined || record.rhrBpm !== undefined);
    if (!record || !hasData) {
      skipped += 1;
      const reason = fieldErrors.length > 0 ? fieldErrors.join('; ') : 'нет даты или метрик восстановления';
      addWarning(warnings, `Строка ${i + 1}: пропущена (${reason}).`);
      continue;
    }
    if (fieldErrors.length > 0) addWarning(warnings, `Строка ${i + 1}: ${fieldErrors.join('; ')} — поле пропущено.`);
    const existing = recordsByDate.get(record.date);
    if (existing) {
      fillMissingDetail(existing, record);
      addWarning(warnings, `Строка ${i + 1}: дата ${record.date} уже встречалась — поля дополнены.`);
    } else {
      recordsByDate.set(record.date, record);
    }
  }

  return finalizeResult('recovery', recordsByDate, totalRows, skipped, warnings);
}

/** Определить по заголовку, какой это экспорт Whoop (сон или восстановление). */
export function detectWhoopCsvKind(text: string): WhoopParseKind | null {
  const raw = stripBom(text);
  if (!raw.trim()) return null;
  const lines = raw.split(/\r?\n/);
  if (findSleepHeader(lines)) return 'sleep';
  if (findRecoveryHeader(lines)) return 'recovery';
  return null;
}

/** Авто-разбор CSV Whoop: по имени файла (если подсказывает) или по заголовку. */
export function parseWhoopCsv(text: string, fileName?: string): WhoopParseResult {
  const raw = stripBom(text);
  if (!raw.trim()) throw new WhoopImportError('Файл Whoop пуст — CSV не содержит данных.', 'empty');
  const kind = detectWhoopCsvKind(raw);
  if (kind === null) {
    const label = typeof fileName === 'string' && fileName.trim() ? ` «${fileName.trim()}»` : '';
    throw new WhoopImportError(
      `Не удалось распознать CSV Whoop${label}: ожидались колонки сна (Sleep Onset / Asleep Duration / REM / Deep / Light) или восстановления (Recovery / HRV / RHR).`,
      'not-whoop-csv',
    );
  }
  // Заголовок авторитетнее имени файла: файл sleep.csv с колонками Recovery разберётся как восстановление.
  return kind === 'sleep' ? parseWhoopSleepCsv(raw) : parseWhoopRecoveryCsv(raw);
}

/* ── Объединение записей и wearable-хранилища ───────────────────────────── */

/** Объединить записи Whoop (например, сон + восстановление) по дате, не теряя поля. */
export function mergeWhoopRecords(
  ...groups: ReadonlyArray<readonly WhoopDayRecord[] | null | undefined>
): WhoopDayRecord[] {
  const byDate = new Map<string, WhoopDayRecord>();
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const rec of group) {
      if (!rec || typeof rec !== 'object' || !isIsoDate(rec.date)) continue;
      const existing = byDate.get(rec.date);
      if (!existing) {
        byDate.set(rec.date, { ...rec });
        continue;
      }
      fillMissingDetail(existing, rec);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function parseLocalDateTimeMs(value: string | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

function timeOnlyMinutes(value: string | undefined): number | null {
  if (!value || !/^\d{2}:\d{2}(?::\d{2})?$/.test(value)) return null;
  const [hh, mm] = value.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

/** Часы сна из записи Whoop: asleepMin → сумма стадий → разница onset/wake. */
function sleepHoursFromWhoop(rec: WhoopDayRecord): number | null {
  if (typeof rec.asleepMin === 'number' && rec.asleepMin > 0 && rec.asleepMin <= 1440) {
    return round1(rec.asleepMin / 60);
  }
  // Сумма стадий = часы сна только если присутствуют все три стадии (частичные данные не додумываем).
  const rem = rec.remMin;
  const deep = rec.deepMin;
  const light = rec.lightMin;
  if (
    typeof rem === 'number' &&
    Number.isFinite(rem) &&
    rem >= 0 &&
    typeof deep === 'number' &&
    Number.isFinite(deep) &&
    deep >= 0 &&
    typeof light === 'number' &&
    Number.isFinite(light) &&
    light >= 0
  ) {
    const sum = rem + deep + light;
    if (sum > 0 && sum <= 1440) return round1(sum / 60);
  }
  const onsetMs = parseLocalDateTimeMs(rec.sleepOnset);
  const wakeMs = parseLocalDateTimeMs(rec.wakeOnset);
  if (onsetMs !== null && wakeMs !== null) {
    const diff = wakeMs - onsetMs;
    if (diff > 0 && diff <= 24 * 3600 * 1000) return round1(diff / 60000 / 60);
  }
  const onsetMin = timeOnlyMinutes(rec.sleepOnset);
  const wakeMin = timeOnlyMinutes(rec.wakeOnset);
  if (onsetMin !== null && wakeMin !== null) {
    const diff = (wakeMin - onsetMin + 1440) % 1440;
    if (diff > 0) return round1(diff / 60);
  }
  return null;
}

/**
 * Слить записи Whoop с существующим хранилищем носимого (`he_wearable_history_v1` /
 * `he_wearable_daily`). `existing` — массив истории или один дневной срез; возвращается
 * массив по возрастанию даты (не больше `WEARABLE_HISTORY_MAX_DAYS`).
 * Существующие значения не перезаписываются: заполняются только пустые поля
 * (`morningHRV`, `restingHR`, `sleepHours`) и недостающие поля `whoop`. Для новых
 * дат источник — `garmin_import` (единый бакет импорта в схеме бриджа).
 */
export function mergeWhoopIntoWearableDaily(
  records: readonly WhoopDayRecord[] | null | undefined,
  existing?: WhoopWearableDaily | readonly WhoopWearableDaily[] | null,
): WhoopWearableDaily[] {
  const byDate = new Map<string, WhoopWearableDaily>();
  if (Array.isArray(existing)) {
    for (const row of existing) {
      if (row && typeof row === 'object' && typeof row.date === 'string' && isIsoDate(row.date)) {
        byDate.set(row.date, { ...row });
      }
    }
  } else if (existing && typeof existing === 'object') {
    const row = existing as WhoopWearableDaily;
    if (typeof row.date === 'string' && isIsoDate(row.date)) byDate.set(row.date, { ...row });
  }

  const importSource: WearableSource = 'garmin_import';
  for (const rec of mergeWhoopRecords(records ?? [])) {
    const existingRow = byDate.get(rec.date);
    const out: WhoopWearableDaily = existingRow ? { ...existingRow } : { date: rec.date, source: importSource };
    out.date = rec.date;
    if (!out.source) out.source = importSource;
    const hasHrv = typeof out.morningHRV === 'number' && Number.isFinite(out.morningHRV) && out.morningHRV > 0;
    if (!hasHrv && typeof rec.hrvMs === 'number' && Number.isFinite(rec.hrvMs) && rec.hrvMs > 0) {
      out.morningHRV = Math.round(rec.hrvMs);
    }
    const hasRhr = typeof out.restingHR === 'number' && Number.isFinite(out.restingHR) && out.restingHR > 0;
    if (!hasRhr && typeof rec.rhrBpm === 'number' && Number.isFinite(rec.rhrBpm) && rec.rhrBpm > 0) {
      out.restingHR = Math.round(rec.rhrBpm);
    }
    const hasSleep = typeof out.sleepHours === 'number' && Number.isFinite(out.sleepHours) && out.sleepHours > 0;
    if (!hasSleep) {
      const hours = sleepHoursFromWhoop(rec);
      if (hours !== null) out.sleepHours = hours;
    }
    const detail: WhoopDayDetail = existingRow?.whoop ? { ...existingRow.whoop } : {};
    fillMissingDetail(detail, rec);
    if (Object.keys(detail).length > 0) out.whoop = detail;
    byDate.set(rec.date, out);
  }

  return [...byDate.values()]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(-WEARABLE_HISTORY_MAX_DAYS);
}
