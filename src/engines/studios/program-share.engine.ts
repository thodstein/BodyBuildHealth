/**
 * program-share.engine.ts — D-28: публичный шаринг программ без сервера.
 *
 * ЧИСТЫЙ слой (без DOM/localStorage/сети): ссылка-код + читаемое описание + импорт.
 *
 * Формат ссылки (URL-safe, живёт в hash-фрагменте — не уходит на сервер):
 *   #bb-program=v1.<base64url(payload)>.<fnv1a32-hex>
 *   payload — компактный JSON { v: 1, name, weeks, days, items, createdAt, program }
 *   program — нормализованный UserProgram (та же структура, что у экспорта
 *   program-export.engine.ts); meta.revisions и meta.designRef не переносятся.
 *   checksum — FNV-1a 32-bit (8 hex) от base64url(payload): ловит обрезку/порчу.
 *   v1 — версия формата (PROGRAM_SHARE_VERSION).
 *
 * Жёсткий предел payload — 8 КБ JSON (UTF-8): ссылка не раздувается; больше —
 * явная ошибка `too_large` (для больших программ остаётся экспорт файлом JSON).
 *
 * parseProgramShareInput принимает:
 *   - полную ссылку / hash / query с `bb-program=...`;
 *   - готовый код `v1.<base64url>.<checksum>`;
 *   - чистый base64url(payload) без проверочной суммы;
 *   - JSON: payload-конверт v1 или экспорт программы `training-studios.program.v1`;
 *   - целиком текст из buildProgramShareText (ссылка вычленяется из текста).
 * Коды ошибок: empty | bad_format | bad_version | bad_checksum | bad_payload | too_large.
 *
 * importSharedProgram — чистая функция: новая копия получает новый meta.id
 * (newId('imp') или инъекция idFactory); при совпадении названия с чужой
 * программой имя получает суффикс « (2)», « (3)»…; точная копия (то же имя и
 * то же содержимое) не плодит дубликат — возвращается с action 'replaced'
 * (id и createdAt существующей записи сохраняются). Вход не мутируется.
 */
import { normalizeUserProgram } from '../user-program/program-store';
import { newId, type UserProgram } from '../user-program/user-program.types';
import { PROGRAM_EXPORT_FORMAT, PROGRAM_EXPORT_MAX_BYTES, parseProgramExport } from './program-export.engine';

export const PROGRAM_SHARE_VERSION = 1 as const;
export const PROGRAM_SHARE_PARAM = 'bb-program';
export const PROGRAM_SHARE_FRAGMENT_PREFIX = '#bb-program=';
/** Лимит JSON-payload (UTF-8): 8 КБ. Больше — too_large. */
export const PROGRAM_SHARE_MAX_JSON_BYTES = 8 * 1024;
/** Предохранитель на сырой ввод (чтобы не парсить гигантские строки). */
export const PROGRAM_SHARE_MAX_INPUT_CHARS = 700 * 1024;
/** Максимум ключевых упражнений в описании/сводке. */
export const PROGRAM_SHARE_MAX_ITEMS = 12;

const DIRECTIONS = ['bb', 'pl', 'hybrid', 'arm', 'combat'] as const;
const CODE_VERSION_PREFIX = `v${PROGRAM_SHARE_VERSION}`;
const CHECKSUM_HEX_LENGTH = 8;
const MAX_CODE_B64_CHARS = Math.ceil((PROGRAM_SHARE_MAX_JSON_BYTES * 4) / 3);
const B64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export type ProgramShareErrorCode =
  'empty' | 'bad_format' | 'bad_version' | 'bad_checksum' | 'bad_payload' | 'too_large';

export interface ProgramShareOptions {
  /** Момент сборки createdAt (для детерминизма). */
  now?: Date | string;
  /** База для полной ссылки (`https://host/path`); без неё — только hash-фрагмент. */
  baseUrl?: string;
}

export interface ProgramShareSummary {
  name: string;
  weeks: number;
  days: number;
  items: string[];
  createdAt: string;
}

export interface ProgramSharePayload extends ProgramShareSummary {
  v: typeof PROGRAM_SHARE_VERSION;
  program: UserProgram;
}

export type ProgramShareBuildResult =
  | {
      ok: true;
      code: string;
      link: string;
      text: string;
      summary: ProgramShareSummary;
      payloadBytes: number;
    }
  | { ok: false; error: ProgramShareErrorCode; message: string };

export type ProgramShareParseResult =
  { ok: true; program: UserProgram } | { ok: false; error: ProgramShareErrorCode; message: string };

export interface ProgramShareImportOptions {
  now?: Date | string;
  /** Инъекция генератора id (для детерминизма в тестах/вызовах). */
  idFactory?: (prefix: string) => string;
}

export type ProgramShareImportResult =
  | { ok: true; program: UserProgram; action: 'added' | 'replaced' }
  | { ok: false; error: ProgramShareErrorCode; message: string };

/** Ошибка сборки ссылки/текста с явным кодом (`too_large`, `bad_payload`). */
export class ProgramShareBuildError extends Error {
  readonly code: ProgramShareErrorCode;

  constructor(code: ProgramShareErrorCode, message: string) {
    super(message);
    this.name = 'ProgramShareBuildError';
    this.code = code;
  }
}

function failParse(code: ProgramShareErrorCode, message: string): ProgramShareParseResult {
  return { ok: false, error: code, message };
}

function failImport(code: ProgramShareErrorCode, message: string): ProgramShareImportResult {
  return { ok: false, error: code, message };
}

function failBuild(code: ProgramShareErrorCode, message: string): ProgramShareBuildResult {
  return { ok: false, error: code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function resolveDate(now?: Date | string): Date {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === 'string') {
    const parsed = new Date(now);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date();
}

function cloneProgram(program: UserProgram): UserProgram {
  return JSON.parse(JSON.stringify(program)) as UserProgram;
}

/** Название без хвостовых пробелов и двойных пробелов внутри. */
function normalizeTitleText(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

/* ───────────────────────── UTF-8 / base64url / контрольная сумма ───────────────────────── */

function utf8Encode(text: string): Uint8Array {
  try {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  } catch {
    /* fallback ниже */
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return Uint8Array.from(bytes);
}

function utf8Decode(bytes: Uint8Array): string | null {
  try {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  try {
    return decodeURIComponent(Array.from(bytes, (b) => '%' + b.toString(16).padStart(2, '0')).join(''));
  } catch {
    return null;
  }
}

function utf8Bytes(text: string): number {
  return utf8Encode(text).length;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out +=
      B64URL_ALPHABET[(n >>> 18) & 63] +
      B64URL_ALPHABET[(n >>> 12) & 63] +
      B64URL_ALPHABET[(n >>> 6) & 63] +
      B64URL_ALPHABET[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    out += B64URL_ALPHABET[(n >>> 18) & 63] + B64URL_ALPHABET[(n >>> 12) & 63];
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64URL_ALPHABET[(n >>> 18) & 63] + B64URL_ALPHABET[(n >>> 12) & 63] + B64URL_ALPHABET[(n >>> 6) & 63];
  }
  return out;
}

function base64UrlToBytes(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const rem0 = text.length % 4;
  if (rem0 === 1) return null;
  const outLen = Math.floor((text.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let o = 0;
  const idx = (ch: string): number => B64URL_ALPHABET.indexOf(ch);
  const full = text.length - rem0;
  for (let i = 0; i < full; i += 4) {
    const a = idx(text[i]);
    const b = idx(text[i + 1]);
    const c = idx(text[i + 2]);
    const d = idx(text[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) return null;
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < outLen) out[o++] = (n >>> 16) & 255;
    if (o < outLen) out[o++] = (n >>> 8) & 255;
    if (o < outLen) out[o++] = n & 255;
  }
  if (rem0 === 2) {
    const a = idx(text[full]);
    const b = idx(text[full + 1]);
    if (a < 0 || b < 0) return null;
    const n = (a << 18) | (b << 12);
    if (o < outLen) out[o++] = (n >>> 16) & 255;
  } else if (rem0 === 3) {
    const a = idx(text[full]);
    const b = idx(text[full + 1]);
    const c = idx(text[full + 2]);
    if (a < 0 || b < 0 || c < 0) return null;
    const n = (a << 18) | (b << 12) | (c << 6);
    if (o < outLen) out[o++] = (n >>> 16) & 255;
    if (o < outLen) out[o++] = (n >>> 8) & 255;
  }
  return o === outLen ? out : out.subarray(0, o);
}

/** FNV-1a 32-bit в hex (8 символов) — детерминированная контрольная сумма base64url-строки. */
function fnv1a32Hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(CHECKSUM_HEX_LENGTH, '0');
}

/* ───────────────────────── Сводка программы ───────────────────────── */

function sessionListOfFirstWeek(program: UserProgram): Array<{ blocks?: unknown; name?: unknown }> {
  const body = program.bb ?? program.arm ?? program.combat;
  if (body && Array.isArray(body.weeks)) {
    const firstWeek = body.weeks[0];
    if (firstWeek && Array.isArray(firstWeek.sessions)) {
      return firstWeek.sessions as Array<{ blocks?: unknown; name?: unknown }>;
    }
  }
  if (program.hybrid && Array.isArray(program.hybrid.bbWeeks)) {
    const firstWeek = program.hybrid.bbWeeks[0];
    if (firstWeek && Array.isArray(firstWeek.sessions)) {
      return firstWeek.sessions as Array<{ blocks?: unknown; name?: unknown }>;
    }
  }
  if (program.pl && Array.isArray(program.pl.customWeeks)) {
    const firstWeek = program.pl.customWeeks[0];
    if (firstWeek && Array.isArray(firstWeek.days)) {
      return firstWeek.days.map((d) => ({ name: d?.name })) as Array<{ blocks?: unknown; name?: unknown }>;
    }
  }
  return [];
}

/** Число тренировочных дней в первой неделе программы (1–7); фолбэк — meta.daysPerWeek. */
function countProgramDays(program: UserProgram): number {
  const sessions = sessionListOfFirstWeek(program);
  const fallback = Number.isFinite(program.meta?.daysPerWeek) ? Math.trunc(program.meta.daysPerWeek) : 1;
  const raw = sessions.length > 0 ? sessions.length : fallback;
  return Math.min(7, Math.max(1, raw));
}

function pushUniqueItem(items: string[], seen: Set<string>, raw: unknown): void {
  if (items.length >= PROGRAM_SHARE_MAX_ITEMS) return;
  if (typeof raw !== 'string') return;
  const name = raw.trim();
  if (!name) return;
  const key = name.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  items.push(name);
}

function collectWeekItems(weeks: unknown, items: string[], seen: Set<string>, sessionKey: 'sessions' | 'days'): void {
  if (!Array.isArray(weeks)) return;
  for (const week of weeks) {
    if (!isRecord(week)) continue;
    const sessions = week[sessionKey];
    if (!Array.isArray(sessions)) continue;
    for (const session of sessions) {
      if (!isRecord(session)) continue;
      if (sessionKey === 'sessions') {
        const blocks = session.blocks;
        if (!Array.isArray(blocks)) continue;
        for (const block of blocks) {
          if (!isRecord(block)) continue;
          if (block.warmupActivator === true) continue;
          pushUniqueItem(items, seen, block.exerciseName);
        }
      } else {
        const exercises = session.exercises;
        if (!Array.isArray(exercises)) continue;
        for (const exercise of exercises) {
          if (!isRecord(exercise)) continue;
          pushUniqueItem(items, seen, exercise.name);
        }
      }
    }
  }
}

/** Ключевые упражнения программы (уникальные, до 12, в порядке появления). */
function collectProgramItems(program: UserProgram): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  const bbLike = program.bb ?? program.arm ?? program.combat;
  if (bbLike) collectWeekItems(bbLike.weeks, items, seen, 'sessions');
  if (program.hybrid) collectWeekItems(program.hybrid.bbWeeks, items, seen, 'sessions');
  if (program.pl?.customWeeks) collectWeekItems(program.pl.customWeeks, items, seen, 'days');
  return items;
}

function countProgramSets(program: UserProgram): number {
  let sets = 0;
  const countWeeks = (weeks: unknown, sessionKey: 'sessions' | 'days'): void => {
    if (!Array.isArray(weeks)) return;
    for (const week of weeks) {
      if (!isRecord(week)) continue;
      const sessions = week[sessionKey];
      if (!Array.isArray(sessions)) continue;
      for (const session of sessions) {
        if (!isRecord(session)) continue;
        if (sessionKey === 'sessions') {
          const blocks = session.blocks;
          if (!Array.isArray(blocks)) continue;
          for (const block of blocks) {
            if (!isRecord(block)) continue;
            if (block.warmupActivator === true) continue;
            if (Array.isArray(block.sets)) sets += block.sets.length;
          }
        } else {
          const exercises = session.exercises;
          if (!Array.isArray(exercises)) continue;
          for (const exercise of exercises) {
            if (!isRecord(exercise)) continue;
            if (typeof exercise.sets === 'number' && Number.isFinite(exercise.sets)) sets += Math.max(0, exercise.sets);
          }
        }
      }
    }
  };
  const bbLike = program.bb ?? program.arm ?? program.combat;
  if (bbLike) countWeeks(bbLike.weeks, 'sessions');
  if (program.hybrid) countWeeks(program.hybrid.bbWeeks, 'sessions');
  if (program.pl?.customWeeks) countWeeks(program.pl.customWeeks, 'days');
  return sets;
}

/* ───────────────────────── Сборка ссылки/текста ───────────────────────── */

interface PreparedShare {
  code: string;
  link: string;
  text: string;
  summary: ProgramShareSummary;
  payloadBytes: number;
}

function normalizeBaseUrl(baseUrl: string | undefined): string {
  const base = String(baseUrl ?? '')
    .trim()
    .replace(/#.*$/, '');
  return base;
}

function buildLinkFromCode(code: string, baseUrl: string | undefined): string {
  const fragment = `${PROGRAM_SHARE_FRAGMENT_PREFIX}${code}`;
  const base = normalizeBaseUrl(baseUrl);
  return base ? `${base}${fragment}` : fragment;
}

function formatShareText(summary: ProgramShareSummary, link: string, totalSets: number): string {
  const lines: string[] = [`Программа «${summary.name}»`];
  const statParts = [`${summary.weeks} нед`, `${summary.days} дн/нед`];
  if (totalSets > 0) statParts.push(`${totalSets} подходов`);
  lines.push(statParts.join(' · '));
  if (summary.items.length > 0) {
    lines.push(`Ключевые упражнения: ${summary.items.slice(0, 8).join(', ')}`);
  }
  lines.push(
    'Открывается в BodyBuildHealth — вставьте ссылку или код в «Периодизация → Экспорт и импорт программы → Импорт по ссылке/коду».',
  );
  lines.push(link);
  return lines.join('\n');
}

function prepareShare(
  program: UserProgram,
  options?: ProgramShareOptions,
): { ok: true; prepared: PreparedShare } | { ok: false; error: ProgramShareErrorCode; message: string } {
  if (!isRecord(program) || !isRecord(program.meta)) {
    return { ok: false, error: 'bad_payload', message: 'В программе нет обязательных полей: meta' };
  }
  const meta = program.meta;
  if (typeof meta.id !== 'string' || meta.id.trim().length === 0) {
    return { ok: false, error: 'bad_payload', message: 'В программе нет обязательных полей: meta.id' };
  }
  if (typeof meta.title !== 'string' || normalizeTitleText(meta.title).length === 0) {
    return { ok: false, error: 'bad_payload', message: 'В программе нет обязательных полей: название программы' };
  }
  if (typeof meta.direction !== 'string' || !(DIRECTIONS as readonly string[]).includes(meta.direction)) {
    return {
      ok: false,
      error: 'bad_payload',
      message: 'В программе нет обязательных полей: направление (meta.direction)',
    };
  }
  if (
    typeof meta.daysPerWeek !== 'number' ||
    !Number.isInteger(meta.daysPerWeek) ||
    meta.daysPerWeek < 1 ||
    meta.daysPerWeek > 7
  ) {
    return {
      ok: false,
      error: 'bad_payload',
      message: 'В программе нет обязательных полей: meta.daysPerWeek (целое 1–7)',
    };
  }
  if (typeof meta.weeks !== 'number' || !Number.isInteger(meta.weeks) || meta.weeks < 1 || meta.weeks > 52) {
    return { ok: false, error: 'bad_payload', message: 'В программе нет обязательных полей: meta.weeks (целое 1–52)' };
  }
  let normalized: UserProgram | null;
  try {
    normalized = normalizeUserProgram(cloneProgram(program));
  } catch {
    normalized = null;
  }
  if (!normalized) {
    return {
      ok: false,
      error: 'bad_payload',
      message: 'В программе нет обязательных полей: структура недель/сессий/блоков не соответствует формату программы',
    };
  }
  const clean = cloneProgram(normalized);
  delete clean.meta.revisions;
  delete clean.meta.designRef;
  clean.meta.title = normalizeTitleText(clean.meta.title);
  const createdAt = resolveDate(options?.now).toISOString();
  const summary: ProgramShareSummary = {
    name: clean.meta.title,
    weeks: clean.meta.weeks,
    days: countProgramDays(clean),
    items: collectProgramItems(clean),
    createdAt,
  };
  const payload: ProgramSharePayload = {
    v: PROGRAM_SHARE_VERSION,
    name: summary.name,
    weeks: summary.weeks,
    days: summary.days,
    items: summary.items,
    createdAt: summary.createdAt,
    program: clean,
  };
  const json = JSON.stringify(payload);
  const payloadBytes = utf8Bytes(json);
  if (payloadBytes > PROGRAM_SHARE_MAX_JSON_BYTES) {
    const kb = Math.ceil(payloadBytes / 1024);
    return {
      ok: false,
      error: 'too_large',
      message: `Программа слишком большая для ссылки (${kb} КБ JSON при лимите 8 КБ) — поделитесь файлом экспорта JSON`,
    };
  }
  const b64 = bytesToBase64Url(utf8Encode(json));
  if (b64.length > MAX_CODE_B64_CHARS) {
    return {
      ok: false,
      error: 'too_large',
      message: 'Программа слишком большая для ссылки (лимит 8 КБ JSON) — поделитесь файлом экспорта JSON',
    };
  }
  const code = `${CODE_VERSION_PREFIX}.${b64}.${fnv1a32Hex(b64)}`;
  const link = buildLinkFromCode(code, options?.baseUrl);
  const text = formatShareText(summary, link, countProgramSets(clean));
  return { ok: true, prepared: { code, link, text, summary, payloadBytes } };
}

/** Сборка без исключений: результат или честная ошибка (`too_large` / `bad_payload`). */
export function tryBuildProgramShare(program: UserProgram, options?: ProgramShareOptions): ProgramShareBuildResult {
  const result = prepareShare(program, options);
  if (!result.ok) return failBuild(result.error, result.message);
  const { code, link, text, summary, payloadBytes } = result.prepared;
  return { ok: true, code, link, text, summary, payloadBytes };
}

function requirePrepared(program: UserProgram, options?: ProgramShareOptions): PreparedShare {
  const result = prepareShare(program, options);
  if (!result.ok) throw new ProgramShareBuildError(result.error, result.message);
  return result.prepared;
}

/** Канонический код программы `v1.<base64url(payload)>.<checksum>`. Бросает ProgramShareBuildError. */
export function buildProgramShareCode(program: UserProgram, options?: ProgramShareOptions): string {
  return requirePrepared(program, options).code;
}

/**
 * Ссылка-код `#bb-program=v1.<base64url(payload)>.<checksum>`; при переданном
 * `baseUrl` — полный URL `<baseUrl>#bb-program=...`. Бросает ProgramShareBuildError.
 */
export function buildProgramShareLink(program: UserProgram, options?: ProgramShareOptions): string {
  return requirePrepared(program, options).link;
}

/** Человекочитаемое описание + ссылка-код + подпись «Открывается в BodyBuildHealth». */
export function buildProgramShareText(program: UserProgram, options?: ProgramShareOptions): string {
  return requirePrepared(program, options).text;
}

/* ───────────────────────── Разбор ссылки/кода/JSON ───────────────────────── */

function extractProgramShareParam(raw: string): string | null {
  const marker = `${PROGRAM_SHARE_PARAM}=`;
  const idx = raw.indexOf(marker);
  if (idx < 0) return null;
  let value = raw.slice(idx + marker.length);
  const stop = value.search(/[&#\s"'<>]/);
  if (stop >= 0) value = value.slice(0, stop);
  try {
    value = decodeURIComponent(value);
  } catch {
    /* оставляем как есть — дальше строгий разбор кода */
  }
  return value.trim();
}

function validateProgramCandidate(candidate: unknown): ProgramShareParseResult {
  if (!isRecord(candidate)) {
    return failParse('bad_payload', 'В программе нет обязательных полей: отсутствует объект program');
  }
  const meta = candidate.meta;
  if (!isRecord(meta)) {
    return failParse('bad_payload', 'В программе нет обязательных полей: meta');
  }
  if (typeof meta.id !== 'string' || meta.id.trim().length === 0) {
    return failParse('bad_payload', 'В программе нет обязательных полей: meta.id');
  }
  if (typeof meta.title !== 'string' || meta.title.trim().length === 0) {
    return failParse('bad_payload', 'В программе нет обязательных полей: название программы (meta.title)');
  }
  if (typeof meta.direction !== 'string' || !(DIRECTIONS as readonly string[]).includes(meta.direction)) {
    return failParse('bad_payload', 'В программе нет обязательных полей: направление (meta.direction)');
  }
  if (
    typeof meta.daysPerWeek !== 'number' ||
    !Number.isInteger(meta.daysPerWeek) ||
    meta.daysPerWeek < 1 ||
    meta.daysPerWeek > 7
  ) {
    return failParse('bad_payload', 'В программе нет обязательных полей: meta.daysPerWeek (целое 1–7)');
  }
  if (typeof meta.weeks !== 'number' || !Number.isInteger(meta.weeks) || meta.weeks < 1 || meta.weeks > 52) {
    return failParse('bad_payload', 'В программе нет обязательных полей: meta.weeks (целое 1–52)');
  }
  let normalized: UserProgram | null;
  try {
    normalized = normalizeUserProgram(JSON.parse(JSON.stringify(candidate)) as unknown);
  } catch {
    normalized = null;
  }
  if (!normalized) {
    return failParse(
      'bad_payload',
      'В программе нет обязательных полей: структура недель/сессий/блоков не соответствует формату программы',
    );
  }
  return { ok: true, program: normalized };
}

function looksLikeSharePayload(value: Record<string, unknown>): boolean {
  return 'v' in value || 'program' in value || 'items' in value || 'name' in value;
}

function validateSharePayload(value: unknown): ProgramShareParseResult {
  if (!isRecord(value)) return failParse('bad_payload', 'Код программы повреждён: payload не является объектом');
  if (value.v === undefined) return failParse('bad_payload', 'В коде программы нет версии формата (v)');
  if (typeof value.v !== 'number' || !Number.isInteger(value.v)) {
    return failParse('bad_payload', 'В коде программы некорректная версия формата (v)');
  }
  if (value.v !== PROGRAM_SHARE_VERSION) {
    return failParse(
      'bad_version',
      `Версия кода программы v${value.v} не поддерживается (поддерживается v${PROGRAM_SHARE_VERSION})`,
    );
  }
  if (typeof value.name !== 'string' || value.name.trim().length === 0) {
    return failParse('bad_payload', 'В коде программы отсутствует название (name)');
  }
  if (
    typeof value.createdAt !== 'string' ||
    value.createdAt.trim().length === 0 ||
    !Number.isFinite(Date.parse(value.createdAt))
  ) {
    return failParse('bad_payload', 'В коде программы некорректная дата создания (createdAt)');
  }
  if (typeof value.weeks !== 'number' || !Number.isInteger(value.weeks) || value.weeks < 1 || value.weeks > 52) {
    return failParse('bad_payload', 'В коде программы некорректное число недель (weeks)');
  }
  if (typeof value.days !== 'number' || !Number.isInteger(value.days) || value.days < 1 || value.days > 7) {
    return failParse('bad_payload', 'В коде программы некорректное число дней (days)');
  }
  if (!Array.isArray(value.items)) {
    return failParse('bad_payload', 'В коде программы некорректный список упражнений (items)');
  }
  for (const item of value.items) {
    if (typeof item !== 'string' || item.trim().length === 0) {
      return failParse('bad_payload', 'В коде программы некорректный список упражнений (items)');
    }
  }
  const programResult = validateProgramCandidate(value.program);
  if (!programResult.ok) return programResult;
  const program = programResult.program;
  if (normalizeTitleText(value.name) !== normalizeTitleText(program.meta.title)) {
    return failParse('bad_payload', 'Название в коде не совпадает с названием программы');
  }
  if (value.weeks !== program.meta.weeks) {
    return failParse('bad_payload', 'Число недель в коде не совпадает с программой');
  }
  if (value.days !== countProgramDays(program)) {
    return failParse('bad_payload', 'Число дней в коде не совпадает с программой');
  }
  return { ok: true, program };
}

function parseExportJsonText(raw: string): ProgramShareParseResult {
  const res = parseProgramExport(raw);
  if (res.ok) return { ok: true, program: res.program };
  if (/слишком большой/.test(res.error)) return failParse('too_large', res.error);
  if (/нет обязательных полей/.test(res.error)) return failParse('bad_payload', res.error);
  return failParse('bad_format', res.error);
}

function parseJsonShareInput(raw: string): ProgramShareParseResult {
  const bytes = utf8Bytes(raw);
  if (bytes > PROGRAM_EXPORT_MAX_BYTES) {
    return failParse('too_large', 'JSON программы слишком большой (лимит 512 КБ)');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return failParse('bad_format', 'Не удалось разобрать JSON программы');
  }
  if (!isRecord(parsed)) {
    return failParse('bad_format', 'JSON не является объектом программы BodyBuildHealth');
  }
  if (parsed.format === PROGRAM_EXPORT_FORMAT) return parseExportJsonText(raw);
  if (!looksLikeSharePayload(parsed)) {
    return failParse('bad_format', 'JSON не является кодом или экспортом программы BodyBuildHealth');
  }
  if (bytes > PROGRAM_SHARE_MAX_JSON_BYTES) {
    const kb = Math.ceil(bytes / 1024);
    return failParse('too_large', `JSON программы слишком большой для ссылки (${kb} КБ при лимите 8 КБ)`);
  }
  return validateSharePayload(parsed);
}

function decodeSharePayloadBytes(
  bytes: Uint8Array,
  invalidEncodingCode: ProgramShareErrorCode,
): ProgramShareParseResult {
  if (bytes.length > PROGRAM_SHARE_MAX_JSON_BYTES) {
    const kb = Math.ceil(bytes.length / 1024);
    return failParse('too_large', `Код программы слишком большой (${kb} КБ JSON при лимите 8 КБ)`);
  }
  const json = utf8Decode(bytes);
  if (json === null) return failParse('bad_payload', 'Код программы повреждён: некорректная кодировка UTF-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return failParse(invalidEncodingCode, 'Код программы повреждён: не удалось разобрать данные');
  }
  if (!isRecord(parsed)) {
    return failParse(invalidEncodingCode, 'Код программы повреждён: payload не является объектом');
  }
  return validateSharePayload(parsed);
}

function parseShareCode(codeRaw: string): ProgramShareParseResult {
  const code = codeRaw.trim();
  if (!code) return failParse('bad_format', 'Пустой код программы');
  const parts = code.split('.');
  const versionPart = parts[0] ?? '';
  if (/^v\d+$/.test(versionPart) && versionPart !== CODE_VERSION_PREFIX) {
    return failParse(
      'bad_version',
      `Версия кода ${versionPart} не поддерживается (поддерживается ${CODE_VERSION_PREFIX})`,
    );
  }
  if (parts.length !== 3) {
    return failParse('bad_format', 'Код программы обрезан или имеет неверный формат (ожидается v1.<код>.<сумма>)');
  }
  if (versionPart !== CODE_VERSION_PREFIX) {
    return failParse('bad_format', `Код программы должен начинаться с ${CODE_VERSION_PREFIX}.`);
  }
  const b64 = parts[1] ?? '';
  const checksum = parts[2] ?? '';
  if (!/^[A-Za-z0-9_-]+$/.test(b64)) {
    return failParse('bad_format', 'Код программы содержит недопустимые символы');
  }
  if (!new RegExp(`^[0-9a-f]{${CHECKSUM_HEX_LENGTH}}$`).test(checksum)) {
    return failParse('bad_checksum', 'Контрольная сумма кода программы отсутствует или повреждена');
  }
  if (b64.length > MAX_CODE_B64_CHARS) {
    return failParse('too_large', 'Код программы слишком большой (лимит 8 КБ JSON)');
  }
  if (fnv1a32Hex(b64) !== checksum) {
    return failParse('bad_checksum', 'Код программы повреждён: контрольная сумма не совпадает');
  }
  const bytes = base64UrlToBytes(b64);
  if (!bytes) return failParse('bad_format', 'Не удалось декодировать код программы');
  return decodeSharePayloadBytes(bytes, 'bad_payload');
}

function parseBareBase64Payload(b64: string): ProgramShareParseResult {
  if (b64.length < 4) return failParse('bad_format', 'Это не ссылка и не код программы BodyBuildHealth');
  if (b64.length > MAX_CODE_B64_CHARS) {
    return failParse('too_large', 'Код программы слишком большой (лимит 8 КБ JSON)');
  }
  const bytes = base64UrlToBytes(b64);
  if (!bytes) return failParse('bad_format', 'Это не ссылка и не код программы BodyBuildHealth');
  if (bytes.length > PROGRAM_SHARE_MAX_JSON_BYTES) {
    return failParse('too_large', 'Код программы слишком большой (лимит 8 КБ JSON)');
  }
  const json = utf8Decode(bytes);
  if (json === null) return failParse('bad_format', 'Это не ссылка и не код программы BodyBuildHealth');
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return failParse('bad_format', 'Это не ссылка и не код программы BodyBuildHealth');
  }
  if (!isRecord(parsed)) return failParse('bad_format', 'Это не ссылка и не код программы BodyBuildHealth');
  if (parsed.format === PROGRAM_EXPORT_FORMAT) return parseExportJsonText(json);
  if (!looksLikeSharePayload(parsed)) {
    return failParse('bad_format', 'Это не ссылка и не код программы BodyBuildHealth');
  }
  return validateSharePayload(parsed);
}

/** Разобрать ссылку/хэш/код/JSON программы; строгая валидация с кодами ошибок. */
export function parseProgramShareInput(textOrUrl: string): ProgramShareParseResult {
  const raw = (typeof textOrUrl === 'string' ? textOrUrl : '').replace(/^\uFEFF/, '').trim();
  if (!raw) return failParse('empty', 'Пустая строка: вставьте ссылку или код программы');
  if (raw.length > PROGRAM_SHARE_MAX_INPUT_CHARS) {
    return failParse('too_large', 'Слишком длинный ввод: это не код программы (лимит 8 КБ JSON)');
  }
  if (raw.startsWith('{') || raw.startsWith('[')) return parseJsonShareInput(raw);
  const fromMarker = extractProgramShareParam(raw);
  if (fromMarker !== null) {
    if (!fromMarker) return failParse('bad_format', 'В ссылке пустой параметр bb-program');
    return parseShareCode(fromMarker);
  }
  if (raw.includes(PROGRAM_SHARE_PARAM)) {
    return failParse('bad_format', 'Ссылка не содержит код программы в параметре bb-program=...');
  }
  if (/^v\d+\./.test(raw)) return parseShareCode(raw);
  if (/^[A-Za-z0-9_-]+$/.test(raw)) return parseBareBase64Payload(raw);
  return failParse('bad_format', 'Это не ссылка и не код программы BodyBuildHealth');
}

/* ───────────────────────── Импорт в список программ ───────────────────────── */

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? 'null' : serialized;
  }
  if (Array.isArray(value)) return '[' + value.map((item) => stableStringify(item)).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((key) => obj[key] !== undefined)
    .sort();
  return '{' + keys.map((key) => `${JSON.stringify(key)}:${stableStringify(obj[key])}`).join(',') + '}';
}

function normalizedTitleKey(raw: unknown): string {
  return normalizeTitleText(raw).toLowerCase();
}

/** Содержимое программы без локальных id/дат/журнала правок — для дедупликации. */
function programContentSignature(program: UserProgram): string | null {
  let normalized: UserProgram | null;
  try {
    normalized = normalizeUserProgram(cloneProgram(program));
  } catch {
    normalized = null;
  }
  if (!normalized) return null;
  const clone = cloneProgram(normalized);
  const meta = clone.meta as unknown as Record<string, unknown>;
  delete meta.id;
  delete meta.createdAt;
  delete meta.updatedAt;
  delete meta.revisions;
  delete meta.designRef;
  if (typeof meta.title === 'string') meta.title = normalizeTitleText(meta.title);
  return stableStringify(clone);
}

/**
 * Импортировать программу из шаринга в существующий список (чистая функция).
 *  - Точная копия (то же название и содержимое, без учёта id/дат/ревизий) —
 *    не плодит дубликат: `action: 'replaced'`, id и createdAt существующей записи.
 *  - Иначе — новая программа с новым `meta.id`; при конфликте названия имя
 *    получает суффикс « (2)», « (3)»… (`action: 'added'`).
 *  - Вход не мутируется; revisions/designRef не переносятся.
 */
export function importSharedProgram(
  program: UserProgram,
  existingPrograms: readonly UserProgram[],
  options?: ProgramShareImportOptions,
): ProgramShareImportResult {
  if (!isRecord(program) || !isRecord(program.meta)) {
    return failImport('bad_payload', 'Программа не прошла проверку формата: отсутствует meta');
  }
  let normalized: UserProgram | null;
  try {
    normalized = normalizeUserProgram(cloneProgram(program));
  } catch {
    normalized = null;
  }
  if (!normalized) {
    return failImport('bad_payload', 'Программа не прошла проверку формата');
  }
  if (normalizeTitleText(normalized.meta.title).length === 0) {
    return failImport('bad_payload', 'У программы пустое название');
  }
  const incoming = cloneProgram(normalized);
  delete incoming.meta.revisions;
  delete incoming.meta.designRef;
  incoming.meta.title = normalizeTitleText(incoming.meta.title);
  const nowIso = resolveDate(options?.now).toISOString();
  const existing = Array.isArray(existingPrograms)
    ? existingPrograms.filter((item): item is UserProgram => isRecord(item) && isRecord(item.meta))
    : [];

  const incomingSig = programContentSignature(incoming);
  if (incomingSig) {
    for (const saved of existing) {
      if (programContentSignature(saved) !== incomingSig) continue;
      const replaced = cloneProgram(incoming);
      replaced.meta.id = saved.meta.id;
      replaced.meta.title =
        typeof saved.meta.title === 'string' && saved.meta.title.trim() ? saved.meta.title : incoming.meta.title;
      replaced.meta.createdAt =
        typeof saved.meta.createdAt === 'string' && saved.meta.createdAt ? saved.meta.createdAt : nowIso;
      replaced.meta.updatedAt = nowIso;
      return { ok: true, program: replaced, action: 'replaced' };
    }
  }

  const setTitle = new Set<string>();
  const usedIds = new Set<string>();
  for (const saved of existing) {
    if (typeof saved.meta.id === 'string') usedIds.add(saved.meta.id);
    setTitle.add(normalizedTitleKey(saved.meta.title));
  }
  const idFactory = options?.idFactory ?? ((prefix: string) => newId(prefix));
  let newProgramId = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = String(idFactory('imp') ?? '');
    if (candidate && !usedIds.has(candidate)) {
      newProgramId = candidate;
      break;
    }
  }
  if (!newProgramId) newProgramId = newId('imp');
  const baseTitle = incoming.meta.title;
  if (!setTitle.has(normalizedTitleKey(baseTitle))) {
    const added = cloneProgram(incoming);
    added.meta.id = newProgramId;
    added.meta.title = baseTitle;
    added.meta.createdAt = nowIso;
    added.meta.updatedAt = nowIso;
    return { ok: true, program: added, action: 'added' };
  }
  const cleanBase = baseTitle.replace(/\s*\(\d+\)\s*$/, '').trim() || baseTitle;
  let n = 2;
  let candidateTitle = `${cleanBase} (${n})`;
  while (setTitle.has(normalizedTitleKey(candidateTitle))) {
    n++;
    candidateTitle = `${cleanBase} (${n})`;
  }
  const added = cloneProgram(incoming);
  added.meta.id = newProgramId;
  added.meta.title = candidateTitle;
  added.meta.createdAt = nowIso;
  added.meta.updatedAt = nowIso;
  return { ok: true, program: added, action: 'added' };
}

/* ───────────────────────── Deep-link (hash/query) ───────────────────────── */

/**
 * Достать код `bb-program=...` из hash/search (без DOM-зависимостей: можно
 * передать `{ hash, search }`; по умолчанию — window.location).
 */
export function readProgramShareFromLocation(loc?: { hash?: string; search?: string } | null): string | null {
  const target =
    loc !== undefined
      ? loc
      : typeof window !== 'undefined' && window.location
        ? { hash: window.location.hash, search: window.location.search }
        : null;
  if (!target) return null;
  const hash = typeof target.hash === 'string' ? target.hash : '';
  const search = typeof target.search === 'string' ? target.search : '';
  const fromHash = extractProgramShareParam(hash);
  if (fromHash) return fromHash;
  const fromSearch = extractProgramShareParam(search);
  if (fromSearch) return fromSearch;
  return null;
}

/** База для полной ссылки из location (`origin+pathname`); null для file:///SSR. */
export function shareBaseUrlFromLocation(loc?: { origin?: string; pathname?: string } | null): string | undefined {
  const target =
    loc !== undefined
      ? loc
      : typeof window !== 'undefined' && window.location
        ? { origin: window.location.origin, pathname: window.location.pathname }
        : null;
  if (!target) return undefined;
  const origin = String(target.origin ?? '');
  if (!origin || origin === 'null') return undefined;
  const pathname = String(target.pathname ?? '/') || '/';
  return `${origin}${pathname}`;
}
