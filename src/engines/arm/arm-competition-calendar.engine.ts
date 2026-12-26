/**
 * arm-competition-calendar.engine.ts — дата-центричный календарь соревнований ARM (WAF 2026+).
 *
 * Источники (проверено 26.12.2026, факты не выдумываются):
 *  - WAF Rules & Regulations (version 2026) PDF:
 *    https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf
 *    (снапшот `WAF_2026_SNAPSHOT` в arm-rulebook.ts, verifiedAt 2026-12-19: окно
 *    взвешивания 24–30 ч, взвешивание в ноль, максимум +1 весовая категория выше §1.4.6,
 *    мульти-зачёт §1.4.7, возраст по календарному году §1.5, Para §5.4);
 *  - WAF Worlds 2026: 26.10–07.11.2026, Нью-Дели (Индия):
 *    https://www.waf-armwrestling.com/welcome-to-the-2026-world-championships/
 *
 * Даты 2027+ не хардкодятся: их вводит пользователь/организатор. Дата-центричный
 * календарь не привязан к месяцу года — известные события заданы явными startIso/endIso.
 * §1.4.7 (Masters/Senior) трактуется неоднозначно: приложение не считает его
 * однозначным и просит сверяться с организаторами.
 *
 * Детерминизм дат/времени (без зависимости от TZ машины):
 *  - даты и время события разбираются как компоненты календаря; арифметика окна
 *    взвешивания идёт по «настенным» компонентам (UTC-getters как счётчик, не как пояс);
 *  - `earliestIso`/`latestIso` окна взвешивания — строки `YYYY-MM-DDTHH:mm:ss` БЕЗ Z
 *    в часовом поясе события (или локальном времени события, если пояс не указан);
 *  - `fromIso` по умолчанию — локальная календарная дата `localIsoDate()` из core/local-date.
 */

import { isIsoDate, localIsoDate } from '../../core/local-date';
import { icsEscape, icsFoldLine, icsProperty } from '../ics-format';
import type { CalPhase } from './arm-calendar.engine';
import { WAF_2026_SNAPSHOT, type RulebookSnapshot } from './arm-rulebook';
import {
  evaluateWafEligibility,
  type WafEligibilityResult,
  type WafTournamentEntry,
  type WafWeighInRecord,
} from './arm-rulebook-eligibility.engine';

export const ARM_WAF_2026_RULES_URL = 'https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf';
export const ARM_WAF_2026_RULES_VERIFIED_AT = '2026-12-26';
export const ARM_WAF_2026_WORLDS_URL = 'https://www.waf-armwrestling.com/welcome-to-the-2026-world-championships/';

/** Дисклеймер календаря: справочность, обновляемость PDF, спорность §1.4.7, 2027 даты — от пользователя. */
export const ARM_CALENDAR_DISCLAIMER =
  `Календарь справочный: даты, место, время и правила сверяйте с организаторами и официальными страницами. ` +
  `WAF Rules & Regulations (version 2026) PDF: ${ARM_WAF_2026_RULES_URL} (проверено ${ARM_WAF_2026_RULES_VERIFIED_AT}) — файл может обновляться. ` +
  `WAF Worlds 2026: 26.10–07.11.2026, Нью-Дели (${ARM_WAF_2026_WORLDS_URL}). ` +
  `§1.4.7 WAF (Masters/Senior) спорен и не трактуется однозначно — сверьтесь с организаторами. ` +
  `Даты 2027 года и далее не хардкодятся: их вводит пользователь или организатор.`;

export type ArmEventKind = 'waf_worlds' | 'waf_continental' | 'armlifting' | 'local';
export type ArmEventPriority = 'A' | 'B' | 'C';

/** Явное организационное окно взвешивания (часы до старта) — только для не-WAF событий:
 *  WAF-события всегда считаются по регламенту WAF (§1.4.2, окно 24–30 ч из снапшота). */
export interface ArmWeighInWindowHours {
  readonly min: number;
  readonly max: number;
}

export interface ArmCalendarEvent {
  id: string;
  name: string;
  kind: ArmEventKind;
  startIso: string;
  endIso?: string;
  location?: string;
  timezone?: string;
  timezoneOffsetMinutes?: number;
  official?: boolean;
  priority?: ArmEventPriority;
  sourceUrl?: string;
  notes?: string;
  /** Явное поле организатора (только не-WAF): окно взвешивания в часах до старта
   *  (иначе для не-WAF окна нет). WAF-события всегда используют регламент WAF из снапшота. */
  weighInWindowHours?: ArmWeighInWindowHours;
}

export const ARM_EVENT_KINDS: readonly ArmEventKind[] = ['waf_worlds', 'waf_continental', 'armlifting', 'local'];

export const ARM_KNOWN_EVENTS_2026: readonly ArmCalendarEvent[] = Object.freeze([
  {
    id: 'waf-worlds-2026',
    name: 'WAF World Armwrestling Championships 2026',
    kind: 'waf_worlds',
    startIso: '2026-10-26',
    endIso: '2026-11-07',
    location: 'Нью-Дели',
    timezone: 'Asia/Kolkata',
    timezoneOffsetMinutes: 330,
    official: true,
    priority: 'A',
    sourceUrl: ARM_WAF_2026_WORLDS_URL,
    notes:
      'WAF Worlds 2026: 26.10–07.11.2026, Нью-Дели (Индия). Взвешивание в окне 24–30 ч до старта (WAF 2026 §1.4.2); §1.4.7 (Masters/Senior) спорен — сверьтесь с организаторами.',
  } satisfies ArmCalendarEvent,
]);

const ARM_EVENT_KIND_LABELS: Record<'ru' | 'en', Record<ArmEventKind, string>> = {
  ru: {
    waf_worlds: 'Чемпионат мира WAF',
    waf_continental: 'Континентальный чемпионат WAF',
    armlifting: 'Армлифтинг',
    local: 'Локальный старт',
  },
  en: {
    waf_worlds: 'WAF World Championships',
    waf_continental: 'WAF Continental Championships',
    armlifting: 'Armlifting',
    local: 'Local competition',
  },
};

export function armEventKindLabel(kind: ArmEventKind, locale: 'ru' | 'en' = 'ru'): string {
  const lang = String(locale).toLowerCase() === 'en' ? 'en' : 'ru';
  return ARM_EVENT_KIND_LABELS[lang][kind] ?? String(kind);
}

export function isWafCalendarEvent(event: Pick<ArmCalendarEvent, 'kind'>): boolean {
  return event.kind === 'waf_worlds' || event.kind === 'waf_continental';
}

/* ───────────────────────────── дата/время (детерминированно) ───────────────────────────── */

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_EVENTS = 100;
const MAX_ICS_CHARS = 200_000;
const DEFAULT_ICS_STAMP_ISO = '2026-12-26T00:00:00Z';

const pad2 = (n: number): string => String(n).padStart(2, '0');
const pad4 = (n: number): string => String(n).padStart(4, '0');

interface ParsedIsoParts {
  readonly dateOnly: boolean;
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  /** Смещение явного Z/±HH:MM в минутах; null — наивное/date-only время без пояса. */
  readonly explicitOffsetMinutes: number | null;
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

function parseOffsetText(zone: string): number | null {
  if (zone === 'Z' || zone === 'z') return 0;
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(zone);
  if (!m) return null;
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return null;
  const total = hh * 60 + mm;
  return m[1] === '-' ? -total : total;
}

function parseIsoParts(iso: unknown): ParsedIsoParts | null {
  const raw = typeof iso === 'string' ? iso.trim() : '';
  if (!raw) return null;
  const dateOnly = DATE_ONLY_RE.exec(raw);
  if (dateOnly) {
    const datePart = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    if (!isIsoDate(datePart)) return null;
    return {
      dateOnly: true,
      year: Number(dateOnly[1]),
      month: Number(dateOnly[2]),
      day: Number(dateOnly[3]),
      hour: 0,
      minute: 0,
      second: 0,
      explicitOffsetMinutes: null,
    };
  }
  const m = DATE_TIME_RE.exec(raw);
  if (!m) return null;
  const datePart = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isIsoDate(datePart)) return null;
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  if (hour > 23 || minute > 59 || second > 59) return null;
  let explicitOffsetMinutes: number | null = null;
  if (m[7] !== undefined) {
    explicitOffsetMinutes = parseOffsetText(m[7]);
    if (explicitOffsetMinutes === null) return null;
  }
  return {
    dateOnly: false,
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour,
    minute,
    second,
    explicitOffsetMinutes,
  };
}

/** «Настенные» миллисекунды (UTC-getters используются как календарный счётчик, не как пояс). */
function wallMsFromParts(p: ParsedIsoParts): number {
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/**
 * Старт события в «настенном» времени пояса события:
 * наивное/date-only — как задано; с явным Z/offset — пересчёт instant в пояс события
 * (если пояс события не задан — остаётся UTC-настенное время).
 */
function eventWallMs(parts: ParsedIsoParts, eventOffsetMinutes?: number): number {
  const wall = wallMsFromParts(parts);
  if (parts.explicitOffsetMinutes === null) return wall;
  const instant = wall - parts.explicitOffsetMinutes * MINUTE_MS;
  if (typeof eventOffsetMinutes === 'number' && Number.isFinite(eventOffsetMinutes)) {
    return instant + eventOffsetMinutes * MINUTE_MS;
  }
  return instant;
}

function isoDateFromParts(p: ParsedIsoParts): string {
  return `${pad4(p.year)}-${pad2(p.month)}-${pad2(p.day)}`;
}

function formatWallIso(ms: number): string {
  const d = new Date(ms);
  return `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(
    d.getUTCHours(),
  )}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

function formatDateOnlyFromMs(ms: number): string {
  const d = new Date(ms);
  return `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function compactDate(ms: number): string {
  const d = new Date(ms);
  return `${pad4(d.getUTCFullYear())}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
}

function compactDateTime(ms: number): string {
  const d = new Date(ms);
  return `${compactDate(ms)}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}`;
}

function compactDateFromParts(p: ParsedIsoParts): string {
  return `${pad4(p.year)}${pad2(p.month)}${pad2(p.day)}`;
}

function offsetPieces(offsetMinutes: number): { sign: string; hh: string; mm: string } {
  const rounded = Math.round(offsetMinutes);
  const sign = rounded < 0 ? '-' : '+';
  const abs = Math.abs(rounded);
  return { sign, hh: pad2(Math.floor(abs / 60)), mm: pad2(abs % 60) };
}

/** ±HHMM для VTIMEZONE. */
function formatOffset(offsetMinutes: number): string {
  const p = offsetPieces(offsetMinutes);
  return `${p.sign}${p.hh}${p.mm}`;
}

/** ±HH:MM для ISO-строк. */
function formatOffsetColon(offsetMinutes: number): string {
  const p = offsetPieces(offsetMinutes);
  return `${p.sign}${p.hh}:${p.mm}`;
}

/* ───────────────────────────── нормализация входных событий ───────────────────────────── */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanSingleLine(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen).trim();
}

function cleanMultiline(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen).trim();
}

function cleanTimezone(value: unknown): string | undefined {
  const s = cleanSingleLine(value, 64);
  if (!s) return undefined;
  return /^[A-Za-z0-9_+\-/]+$/.test(s) ? s : undefined;
}

function normalizeOffset(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  const rounded = Math.round(n);
  if (Math.abs(n - rounded) > 1e-9) return undefined;
  if (rounded < -840 || rounded > 840) return undefined;
  return rounded;
}

function normalizePriority(value: unknown): ArmEventPriority | undefined {
  const s = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return s === 'A' || s === 'B' || s === 'C' ? s : undefined;
}

function normalizeKind(value: unknown): ArmEventKind | null {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (ARM_EVENT_KINDS as readonly string[]).includes(s) ? (s as ArmEventKind) : null;
}

function cleanSourceUrl(value: unknown): string | undefined {
  const s = cleanSingleLine(value, 500);
  if (!s) return undefined;
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : undefined;
}

function cleanWindowHours(value: unknown): ArmWeighInWindowHours | undefined {
  if (!isRecord(value)) return undefined;
  const min = Number(value.min);
  const max = Number(value.max);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return undefined;
  if (min < 0 || max < min || max > 720) return undefined;
  return { min, max };
}

function normalizeEventOne(raw: unknown): ArmCalendarEvent | null {
  if (!isRecord(raw)) return null;
  try {
    const id = cleanSingleLine(raw.id, 80);
    const name = cleanSingleLine(raw.name, 160);
    const kind = normalizeKind(raw.kind);
    if (!id || !name || !kind) return null;
    const startRaw = typeof raw.startIso === 'string' ? raw.startIso.trim() : '';
    const startParsed = parseIsoParts(startRaw);
    if (!startParsed) return null;
    const offset = normalizeOffset(raw.timezoneOffsetMinutes);
    const startIso = startRaw;
    let endIso: string | undefined;
    if (raw.endIso !== undefined && raw.endIso !== null && raw.endIso !== '') {
      if (typeof raw.endIso !== 'string') return null;
      const endRaw = raw.endIso.trim();
      const endParsed = parseIsoParts(endRaw);
      if (!endParsed) return null;
      const startMs = eventWallMs(startParsed, offset);
      const endMs = eventWallMs(endParsed, offset);
      if (endMs < startMs) return null;
      endIso = endRaw;
    }
    const event: ArmCalendarEvent = { id, name, kind, startIso };
    if (endIso !== undefined) event.endIso = endIso;
    const location = cleanSingleLine(raw.location, 160);
    if (location) event.location = location;
    const timezone = cleanTimezone(raw.timezone);
    if (timezone) event.timezone = timezone;
    if (offset !== undefined) event.timezoneOffsetMinutes = offset;
    if (typeof raw.official === 'boolean') event.official = raw.official;
    const priority = normalizePriority(raw.priority);
    if (priority) event.priority = priority;
    const sourceUrl = cleanSourceUrl(raw.sourceUrl);
    if (sourceUrl) event.sourceUrl = sourceUrl;
    const notes = cleanMultiline(raw.notes, 1000);
    if (notes) event.notes = notes;
    const windowHours = cleanWindowHours(raw.weighInWindowHours);
    if (windowHours) event.weighInWindowHours = windowHours;
    return event;
  } catch {
    return null;
  }
}

/**
 * Валидация/чистка событий: id/name непустые, kind из whitelist, startIso/endIso валидны,
 * end >= start, дедуп по id, кап 100, неизвестные поля и опасные ключи (`__proto__`,
 * `constructor`, `prototype`) не копируются — объект собирается только из известных полей.
 */
export function normalizeCompetitionEvents(raw: unknown): ArmCalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ArmCalendarEvent[] = [];
  for (const item of raw) {
    if (out.length >= MAX_EVENTS) break;
    const event = normalizeEventOne(item);
    if (!event) continue;
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    out.push(event);
  }
  return out;
}

/* ───────────────────────────── окно взвешивания ───────────────────────────── */

export interface ArmWeighInWindow {
  minHoursBefore: number;
  maxHoursBefore: number;
  /** `YYYY-MM-DDTHH:mm:ss` без Z — настенное время пояса события (начало окна = старт − max ч). */
  earliestIso: string;
  /** `YYYY-MM-DDTHH:mm:ss` без Z — настенное время пояса события (конец окна = старт − min ч). */
  latestIso: string;
  note: string;
}

function finiteWindow(value: unknown): ArmWeighInWindowHours | null {
  if (!isRecord(value)) return null;
  const min = Number(value.min);
  const max = Number(value.max);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (min < 0 || max < min || max > 720) return null;
  return { min, max };
}

/**
 * Приоритет правил окна взвешивания:
 *  - WAF-события (`waf_worlds`/`waf_continental`): ВСЕГДА регламент WAF из
 *    `snapshot.rules.weighIn.windowHoursBeforeCompetition` (по умолчанию 24–30 ч, §1.4.2);
 *    явное `event.weighInWindowHours` НЕ перекрывает регламент WAF (снапшот не-WAF → null);
 *  - не-WAF: только явное поле события `weighInWindowHours`, иначе null.
 */
function windowRuleForEvent(
  event: ArmCalendarEvent,
  snapshot: RulebookSnapshot,
): { min: number; max: number; source: 'waf' | 'explicit' } | null {
  if (isWafCalendarEvent(event)) {
    if (snapshot.rules.kind !== 'waf') return null;
    const wafWindow = finiteWindow(snapshot.rules.weighIn.windowHoursBeforeCompetition);
    if (!wafWindow) return null;
    return { min: wafWindow.min, max: wafWindow.max, source: 'waf' };
  }
  const explicit = cleanWindowHours(event.weighInWindowHours);
  if (explicit) return { min: explicit.min, max: explicit.max, source: 'explicit' };
  return null;
}

/**
 * Окно взвешивания события:
 *  - WAF-события (`waf_worlds`/`waf_continental`): всегда из
 *    `snapshot.rules.weighIn.windowHoursBeforeCompetition` (по умолчанию `WAF_2026_SNAPSHOT` → 24–30 ч,
 *    §1.4.2); явное `event.weighInWindowHours` регламент WAF не перекрывает;
 *  - не-WAF: только если у события явно задано `weighInWindowHours`, иначе `null`
 *    (не выдумываем регламент — в календаре будет предупреждение «уточняйте у организаторов»).
 * `earliestIso = start − maxHours`, `latestIso = start − minHours`; формат без Z, см. шапку файла.
 */
export function weighInWindowForEvent(
  event: ArmCalendarEvent,
  snapshot: RulebookSnapshot = WAF_2026_SNAPSHOT,
): ArmWeighInWindow | null {
  const rule = windowRuleForEvent(event, snapshot);
  if (!rule) return null;
  const parsed = parseIsoParts(event.startIso);
  if (!parsed) return null;
  const offset = normalizeOffset(event.timezoneOffsetMinutes);
  const startWall = eventWallMs(parsed, offset);
  if (!Number.isFinite(startWall)) return null;
  const earliestIso = formatWallIso(startWall - rule.max * HOUR_MS);
  const latestIso = formatWallIso(startWall - rule.min * HOUR_MS);
  const explicitButNoOffset = parsed.explicitOffsetMinutes !== null && offset === undefined;
  const zoneText = explicitButNoOffset
    ? `UTC (у старта указано Z/смещение, а timezoneOffsetMinutes события не задан — пояс ${event.timezone || 'не указан'} не применён; сверьте с организаторами)`
    : event.timezone
      ? `по поясу ${event.timezone}${offset !== undefined ? ` (UTC${formatOffsetColon(offset)})` : ''}`
      : 'местное время события (пояс не указан — уточните у организаторов)';
  const sourceText =
    rule.source === 'waf'
      ? `WAF Rules & Regulations 2026 §1.4.2: ${rule.min}–${rule.max} ч до старта (${ARM_WAF_2026_RULES_URL}, сверено ${ARM_WAF_2026_RULES_VERIFIED_AT}).`
      : `Окно из данных события: ${rule.min}–${rule.max} ч до старта (не WAF — сверьте с организаторами).`;
  const dateOnlyText = parsed.dateOnly
    ? ' Старт задан датой без времени — принято 00:00 местного времени события.'
    : '';
  return {
    minHoursBefore: rule.min,
    maxHoursBefore: rule.max,
    earliestIso,
    latestIso,
    note: `${sourceText}${dateOnlyText} Формат без Z — ${zoneText}.`,
  };
}

/* ───────────────────────────── обратный отсчёт и фаза ───────────────────────────── */

export interface ArmEventCountdown {
  days: number;
  weeks: number;
  isPast: boolean;
  phase: CalPhase;
}

function parsePriorityOrA(value: unknown): ArmEventPriority {
  const p = normalizePriority(value);
  return p ?? 'A';
}

/**
 * Обратный отсчёт до старта события: `days` — календарная разница (отрицательная для прошлого),
 * `weeks = ceil(days/7)` (0 для сегодня/прошлого). Фаза — та же лестница, что в
 * `arm-calendar.engine.ts`: past при старте в прошлом, peak ≤1 нед, taper ≤ 1+taperWeeks
 * (A=3, B=2, C=0), strength ≤8 нед, иначе base.
 */
export function eventCountdown(event: ArmCalendarEvent, fromIso?: string): ArmEventCountdown {
  const startParsed = parseIsoParts(event.startIso);
  const rawFrom = typeof fromIso === 'string' ? fromIso.trim() : '';
  const fromParsed = parseIsoParts(rawFrom) ?? parseIsoParts(localIsoDate());
  if (!startParsed || !fromParsed) {
    return { days: 0, weeks: 0, isPast: true, phase: 'past' };
  }
  const startDay = Math.floor(Date.UTC(startParsed.year, startParsed.month - 1, startParsed.day) / DAY_MS);
  const fromDay = Math.floor(Date.UTC(fromParsed.year, fromParsed.month - 1, fromParsed.day) / DAY_MS);
  const days = startDay - fromDay;
  const isPast = days < 0;
  const weeks = days > 0 ? Math.ceil(days / 7) : 0;
  const priority = parsePriorityOrA(event.priority);
  const taperWeeks = priority === 'A' ? 3 : priority === 'B' ? 2 : 0;
  let phase: CalPhase;
  if (isPast) phase = 'past';
  else if (weeks <= 1) phase = 'peak';
  else if (weeks <= 1 + taperWeeks) phase = 'taper';
  else if (weeks <= 8) phase = 'strength';
  else phase = 'base';
  return { days, weeks, isPast, phase };
}

/* ───────────────────────────── календарь соревнований ───────────────────────────── */

export interface ArmWeighInRulesSummary {
  windowHoursText: string;
  maxWeightClassJump: number | null;
  zeroWeightRequired: boolean;
}

export interface ArmCompetitionCalendarItem {
  event: ArmCalendarEvent;
  days: number;
  weeks: number;
  phase: CalPhase;
  weighIn: ArmWeighInWindow | null;
  weighInRules: ArmWeighInRulesSummary | null;
}

export interface ArmCompetitionCalendarInput {
  events?: unknown;
  fromIso?: string;
  priority?: ArmEventPriority;
  snapshot?: RulebookSnapshot;
}

export interface ArmCompetitionCalendar {
  events: ArmCompetitionCalendarItem[];
  warnings: string[];
  disclaimer: string;
  sources: string[];
}

function weighInRulesForWaf(snapshot: RulebookSnapshot): ArmWeighInRulesSummary | null {
  if (snapshot.rules.kind !== 'waf') return null;
  const wi = snapshot.rules.weighIn;
  const w = finiteWindow(wi.windowHoursBeforeCompetition);
  if (!w) return null;
  const rawJump = wi.maxWeightClassJump;
  const jumpRaw = Number(rawJump);
  const jump = rawJump !== undefined && Number.isFinite(jumpRaw) ? jumpRaw : null;
  const zero = wi.weightMustRegisterToZero === true;
  const jumpText =
    jump === 1
      ? '+1 весовая категория выше'
      : jump !== null
        ? `+${jump} весовая категория выше`
        : 'переход в другую категорию не задан';
  const zeroText = zero ? 'взвешивание в ноль (допуск на одежду 0 кг)' : 'взвешивание в ноль не задано';
  return {
    windowHoursText: `${w.min}–${w.max} ч до старта; ${zeroText}; ${jumpText}`,
    maxWeightClassJump: jump,
    zeroWeightRequired: zero,
  };
}

export function buildArmCompetitionCalendar(input: ArmCompetitionCalendarInput = {}): ArmCompetitionCalendar {
  const snapshot = input.snapshot ?? WAF_2026_SNAPSHOT;
  const fromIso = typeof input.fromIso === 'string' && input.fromIso.trim() ? input.fromIso.trim() : localIsoDate();
  const inputPriority = normalizePriority(input.priority);
  const warnings: string[] = [];

  let normalized: ArmCalendarEvent[];
  if (input.events === undefined) {
    normalized = normalizeCompetitionEvents(ARM_KNOWN_EVENTS_2026);
  } else if (!Array.isArray(input.events)) {
    normalized = [];
    warnings.push('Список событий не является массивом — календарь пуст.');
  } else {
    normalized = normalizeCompetitionEvents(input.events);
    if (normalized.length < input.events.length) {
      warnings.push('Часть событий отброшена при валидации (некорректные поля/даты, дубли id или лимит 100).');
    }
  }

  const items: ArmCompetitionCalendarItem[] = normalized.map((event) => {
    const eventForCountdown: ArmCalendarEvent =
      event.priority === undefined && inputPriority !== undefined ? { ...event, priority: inputPriority } : event;
    const countdown = eventCountdown(eventForCountdown, fromIso);
    const weighIn = weighInWindowForEvent(event, snapshot);
    const wafEvent = isWafCalendarEvent(event);
    const weighInRules = wafEvent ? weighInRulesForWaf(snapshot) : null;
    const parsedStart = parseIsoParts(event.startIso);
    if (parsedStart?.dateOnly && !event.timezone) {
      warnings.push(
        `«${event.name}»: дата без времени и часового пояса (date-only) — уточните время и пояс у организаторов.`,
      );
    }
    if (!wafEvent && weighIn === null) {
      warnings.push(
        `«${event.name}»: не-WAF событие — окно взвешивания не задано, взвешивание уточняйте у организаторов.`,
      );
    }
    if (wafEvent && weighIn === null) {
      warnings.push(
        `«${event.name}»: окно взвешивания WAF не определено (снапшот правил не WAF 2026) — уточняйте у организаторов.`,
      );
    }
    if (countdown.isPast) {
      warnings.push(
        `«${event.name}»: событие уже прошло (старт ${event.startIso}) — проверьте дату или добавьте следующий старт.`,
      );
    }
    return {
      event,
      days: countdown.days,
      weeks: countdown.weeks,
      phase: countdown.phase,
      weighIn,
      weighInRules,
    };
  });

  if (normalized.some((event) => isWafCalendarEvent(event))) {
    warnings.push(
      'WAF §1.4.7 (мульти-зачёт, Masters/Senior): трактовка спорна — не трактуем однозначно; сверьтесь с организаторами и PDF WAF 2026.',
    );
  }

  const sorted = items.slice().sort((a, b) => {
    const aPast = a.days < 0 ? 1 : 0;
    const bPast = b.days < 0 ? 1 : 0;
    if (aPast !== bPast) return aPast - bPast;
    if (a.event.startIso !== b.event.startIso) return a.event.startIso < b.event.startIso ? -1 : 1;
    return a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0;
  });

  const sources: string[] = [];
  const addSource = (url: string | undefined): void => {
    if (url && !sources.includes(url)) sources.push(url);
  };
  addSource(ARM_WAF_2026_RULES_URL);
  addSource(ARM_WAF_2026_WORLDS_URL);
  for (const source of snapshot.sources ?? []) addSource(source.url);
  for (const event of normalized) addSource(event.sourceUrl);

  return {
    events: sorted,
    warnings,
    disclaimer: ARM_CALENDAR_DISCLAIMER,
    sources,
  };
}

/* ───────────────────────────── допуск на WAF-событие ───────────────────────────── */

export interface ArmEventEntryEvaluation {
  result: WafEligibilityResult;
  warnings: string[];
}

function competitionIsoForEvent(event: ArmCalendarEvent): string {
  const parsed = parseIsoParts(event.startIso);
  if (!parsed) return typeof event.startIso === 'string' ? event.startIso : '';
  const dateIso = isoDateFromParts(parsed);
  const offset = normalizeOffset(event.timezoneOffsetMinutes);
  if (parsed.dateOnly) {
    return offset !== undefined ? `${dateIso}T00:00:00${formatOffsetColon(offset)}` : `${dateIso}T00:00:00Z`;
  }
  const base = `${dateIso}T${pad2(parsed.hour)}:${pad2(parsed.minute)}:${pad2(parsed.second)}`;
  if (parsed.explicitOffsetMinutes !== null) {
    return parsed.explicitOffsetMinutes === 0
      ? `${base}Z`
      : `${base}${formatOffsetColon(parsed.explicitOffsetMinutes)}`;
  }
  return offset !== undefined ? `${base}${formatOffsetColon(offset)}` : base;
}

const MASTERS_AGE_GROUPS = new Set([
  'masters_40_49',
  'grand_masters_50_59',
  'senior_grand_masters_60_69',
  'super_senior_grand_masters_70',
]);

/**
 * Допуск заявки на событие календаря.
 *  - WAF-события: вызывает `evaluateWafEligibility` с `competitionAtIso` = старт события
 *    (offset/локально, см. competitionIsoForEvent), правила не дублируются. Плюс предупреждение
 *    о спорности §1.4.7 (для 40+ / masters-категорий) и «сверьте с организаторами».
 *  - не-WAF: `needs_review` с review-check `rulebook` — правила WAF не применяются и не выдумываются.
 */
export function evaluateArmEventEntry(
  event: ArmCalendarEvent,
  entry: WafTournamentEntry,
  weighIn?: WafWeighInRecord,
  snapshot?: RulebookSnapshot,
): ArmEventEntryEvaluation {
  if (!isWafCalendarEvent(event)) {
    const detail = `Событие «${event.name}» (${armEventKindLabel(event.kind)}) не относится к WAF — правила допуска WAF 2026 не применяются; уточните регламент у организаторов.`;
    return {
      result: {
        entryId: entry.id,
        status: 'needs_review',
        selectedCategory: null,
        eligibleCategories: [],
        weightClass: null,
        weighInHoursBefore: null,
        checks: [{ id: 'rulebook', status: 'review', detail }],
        reasons: [detail],
      },
      warnings: [detail, 'Сверьте допуск, категорию и взвешивание с организаторами события.'],
    };
  }

  const snap = snapshot ?? WAF_2026_SNAPSHOT;
  const result = evaluateWafEligibility(entry, { competitionAtIso: competitionIsoForEvent(event), weighIn }, snap);

  const warnings: string[] = [];
  const mastersAge = Number.isFinite(entry.ageYears) && entry.ageYears >= 40;
  const selectedAgeGroup = result.selectedCategory?.ageGroup;
  const mastersCategory = selectedAgeGroup !== undefined && MASTERS_AGE_GROUPS.has(selectedAgeGroup);
  if (mastersAge || mastersCategory) {
    warnings.push(
      'WAF §1.4.7 (Masters/Senior): трактовка спорна — не трактуем однозначно; сверьте зачёт с организаторами и актуальным PDF WAF 2026.',
    );
  }
  if (snap.rules.kind !== 'waf') {
    warnings.push('Снапшот правил не относится к WAF 2026 — допуск не подтверждён, сверьтесь с организаторами.');
  }
  warnings.push('Сверьте допуск, категорию, взвешивание и актуальный PDF WAF 2026 с организаторами.');
  return { result, warnings };
}

/* ───────────────────────────── ICS: экспорт и импорт ───────────────────────────── */

export interface ArmCompetitionIcsOpts {
  nowIso?: string;
  snapshot?: RulebookSnapshot;
}

export interface ArmCompetitionIcsParseResult {
  events: ArmCalendarEvent[];
  todoCount: number;
  warnings: string[];
}

function normalizeIcsText(value: unknown): string {
  return String(value ?? '').replace(/\r\n?/g, '\n');
}

function icsTextProperty(name: string, value: unknown): string {
  return icsProperty(name, normalizeIcsText(value));
}

function icsDtstamp(nowIso?: string): string {
  const source = typeof nowIso === 'string' && nowIso.trim() ? nowIso.trim() : DEFAULT_ICS_STAMP_ISO;
  const parsed = parseIsoParts(source);
  if (!parsed) return compactDateTime(wallMsFromParts(parseIsoParts(DEFAULT_ICS_STAMP_ISO)!)) + 'Z';
  const instant =
    parsed.dateOnly || parsed.explicitOffsetMinutes === null
      ? wallMsFromParts(parsed)
      : wallMsFromParts(parsed) - parsed.explicitOffsetMinutes * MINUTE_MS;
  return `${compactDateTime(instant)}Z`;
}

function formatIcsDateProperty(
  propName: 'DTSTART' | 'DTEND' | 'DUE',
  iso: string,
  event: ArmCalendarEvent,
): string | null {
  const parsed = parseIsoParts(iso);
  if (!parsed) return null;
  if (parsed.dateOnly) return `${propName};VALUE=DATE:${compactDateFromParts(parsed)}`;
  const timezone = cleanTimezone(event.timezone);
  const offset = normalizeOffset(event.timezoneOffsetMinutes);
  if (timezone && offset !== undefined) {
    const wall = eventWallMs(parsed, offset);
    return `${propName};TZID=${timezone}:${compactDateTime(wall)}`;
  }
  if (parsed.explicitOffsetMinutes !== null) {
    const instant = wallMsFromParts(parsed) - parsed.explicitOffsetMinutes * MINUTE_MS;
    return `${propName}:${compactDateTime(instant)}Z`;
  }
  return `${propName}:${compactDateTime(wallMsFromParts(parsed))}`;
}

/**
 * Собрать `.ics` календаря ARM (RFC 5545):
 *  - заголовок VCALENDAR; для событий с `timezone`+`timezoneOffsetMinutes` — VTIMEZONE
 *    (STANDARD, TZOFFSETFROM/TO ±HHMM, TZNAME) и `DTSTART;TZID=<tz>:YYYYMMDDTHHMMSS` (без Z);
 *    date-only — `DTSTART;VALUE=DATE:YYYYMMDD`;
 *  - `UID:arm-event-<id>@bodybuildhealth`, `DTSTAMP` (UTC из `opts.nowIso` или 2026-12-26T00:00:00Z),
 *    SUMMARY/LOCATION/DESCRIPTION (источник + дисклеймер + правило WAF);
 *  - для WAF-событий — VTODO на взвешивание: `DUE;TZID=...` = конец окна (latestIso),
 *    SUMMARY «Взвешивание — …», DESCRIPTION с окном и «сверьте с организаторами».
 * Текст экранируется (`icsEscape`), CR/LF нормализуются — CRLF-инъекция не ломает структуру.
 */
export function buildArmCompetitionIcs(events: readonly ArmCalendarEvent[], opts: ArmCompetitionIcsOpts = {}): string {
  const normalized = normalizeCompetitionEvents(events);
  const snapshot = opts.snapshot ?? WAF_2026_SNAPSHOT;
  const dtstamp = icsDtstamp(opts.nowIso);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//ARM Competition Calendar//RU',
    'CALSCALE:GREGORIAN',
  ];

  const timezones = new Map<string, { tz: string; offset: number }>();
  for (const event of normalized) {
    const tz = cleanTimezone(event.timezone);
    const offset = normalizeOffset(event.timezoneOffsetMinutes);
    if (tz && offset !== undefined) timezones.set(`${tz}|${offset}`, { tz, offset });
  }
  for (const { tz, offset } of timezones.values()) {
    const off = formatOffset(offset);
    lines.push(
      'BEGIN:VTIMEZONE',
      `TZID:${tz}`,
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      `TZOFFSETFROM:${off}`,
      `TZOFFSETTO:${off}`,
      `TZNAME:${tz}`,
      'END:STANDARD',
      'END:VTIMEZONE',
    );
  }

  for (const event of normalized) {
    const tz = cleanTimezone(event.timezone);
    const offset = normalizeOffset(event.timezoneOffsetMinutes);
    const hasZone = !!tz && offset !== undefined;
    const wafEvent = isWafCalendarEvent(event);
    const weighIn = weighInWindowForEvent(event, snapshot);
    const sourceText = event.sourceUrl || 'не указан — уточните у организаторов';

    lines.push('BEGIN:VEVENT');
    lines.push(icsProperty('UID', `arm-event-${event.id}@bodybuildhealth`));
    lines.push(`DTSTAMP:${dtstamp}`);
    const dtstart = formatIcsDateProperty('DTSTART', event.startIso, event);
    if (dtstart) lines.push(dtstart);
    if (event.endIso) {
      const startParsed = parseIsoParts(event.startIso);
      const endParsed = parseIsoParts(event.endIso);
      if (startParsed?.dateOnly && endParsed?.dateOnly) {
        // RFC 5545: DTEND для VALUE=DATE — невключительная граница (end + 1 день),
        // иначе календарь покажет событие без последнего дня (26.10–07.11 → 08.11).
        lines.push(`DTEND;VALUE=DATE:${compactDate(wallMsFromParts(endParsed) + DAY_MS)}`);
      } else {
        const dtend = formatIcsDateProperty('DTEND', event.endIso, event);
        if (dtend) lines.push(dtend);
      }
    }
    lines.push(icsTextProperty('SUMMARY', event.name));
    if (event.location) lines.push(icsTextProperty('LOCATION', event.location));
    if (event.sourceUrl) lines.push(icsProperty('X-ARM-SOURCE-URL', event.sourceUrl));
    lines.push(`X-ARM-KIND:${event.kind}`);
    if (event.priority) lines.push(`X-ARM-PRIORITY:${event.priority}`);
    if (event.official !== undefined) lines.push(`X-ARM-OFFICIAL:${event.official ? 'TRUE' : 'FALSE'}`);
    if (tz) lines.push(`X-ARM-TIMEZONE:${tz}`);
    if (offset !== undefined) lines.push(`X-ARM-OFFSET-MINUTES:${offset}`);

    const descParts: string[] = [`Тип события: ${armEventKindLabel(event.kind)}.`];
    if (event.notes) descParts.push(normalizeIcsText(event.notes));
    if (hasZone) descParts.push(`Часовой пояс: ${tz} (UTC${formatOffsetColon(offset)}).`);
    else if (tz) descParts.push(`Часовой пояс: ${tz} (смещение не указано — уточните у организаторов).`);
    if (wafEvent) {
      const windowText = weighIn
        ? `${weighIn.minHoursBefore}–${weighIn.maxHoursBefore} ч до старта`
        : 'окно по регламенту WAF (уточните у организаторов)';
      descParts.push(
        `Правило WAF 2026: взвешивание за ${windowText} (§1.4.2), взвешивание в ноль, максимум +1 весовая категория выше (§1.4.6); §1.4.7 (Masters/Senior) трактуется неоднозначно — сверьтесь с организаторами.`,
      );
    } else {
      descParts.push('Не-WAF событие: окно взвешивания и регламент уточняйте у организаторов.');
    }
    descParts.push(`Источник: ${sourceText}.`);
    descParts.push(ARM_CALENDAR_DISCLAIMER);
    lines.push(icsTextProperty('DESCRIPTION', descParts.join('\n')));
    lines.push('END:VEVENT');

    if (wafEvent && weighIn) {
      lines.push('BEGIN:VTODO');
      lines.push(icsProperty('UID', `arm-weighin-${event.id}@bodybuildhealth`));
      lines.push(`DTSTAMP:${dtstamp}`);
      const due = formatIcsDateProperty('DUE', weighIn.latestIso, event);
      if (due) lines.push(due);
      lines.push(icsTextProperty('SUMMARY', `Взвешивание — ${event.name}`));
      const todoDesc = [
        `Взвешивание: окно ${weighIn.minHoursBefore}–${weighIn.maxHoursBefore} ч до старта; сверьте с организаторами.`,
        `Начало окна: ${weighIn.earliestIso}; конец окна (DUE): ${weighIn.latestIso}.`,
        'Взвешивание в ноль; максимум +1 весовая категория выше.',
        `Источник: ${sourceText}.`,
      ].join('\n');
      lines.push(icsTextProperty('DESCRIPTION', todoDesc));
      lines.push('END:VTODO');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

interface RawIcsProp {
  readonly value: string;
  readonly params: Record<string, string>;
}

type RawIcsProps = Record<string, RawIcsProp>;

function icsUnescapeValue(value: string): string {
  return String(value ?? '').replace(/\\([\\;,nN])/g, (_match, ch: string) => (ch === 'n' || ch === 'N' ? '\n' : ch));
}

function splitIcsLine(line: string): { name: string; params: Record<string, string>; value: string } | null {
  if (!line) return null;
  let colon = -1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ':' && !inQuotes) {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;
  const left = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const parts = left.split(';');
  const name = parts[0].trim().toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(name)) return null;
  const params: Record<string, string> = Object.create(null);
  for (let i = 1; i < parts.length; i += 1) {
    const eq = parts[i].indexOf('=');
    if (eq <= 0) continue;
    const pName = parts[i].slice(0, eq).trim().toUpperCase();
    let pValue = parts[i].slice(eq + 1).trim();
    if (pValue.length >= 2 && pValue.startsWith('"') && pValue.endsWith('"')) pValue = pValue.slice(1, -1);
    params[pName] = pValue;
  }
  return { name, params, value };
}

function parseTzOffsetToken(value: string): number | null {
  const m = /^([+-])(\d{2})(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || mm > 59) return null;
  const total = hh * 60 + mm;
  if (total > 840) return null;
  return m[1] === '-' ? -total : total;
}

interface ParsedIcsDateValue {
  iso: string;
  timezone?: string;
  offsetMinutes?: number;
}

function parseIcsDateProp(prop: RawIcsProp, tzOffsets: ReadonlyMap<string, number>): ParsedIcsDateValue | null {
  const raw = icsUnescapeValue(prop.value).trim();
  const valueType = (prop.params.VALUE ?? '').toUpperCase();
  if (valueType === 'DATE' || /^\d{8}$/.test(raw)) {
    if (!/^\d{8}$/.test(raw)) return null;
    const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
    return isIsoDate(iso) ? { iso } : null;
  }
  const m = /^(\d{8})T(\d{6})(Z)?$/i.exec(raw);
  if (!m) return null;
  const dateIso = `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6, 8)}`;
  if (!isIsoDate(dateIso)) return null;
  const hh = Number(m[2].slice(0, 2));
  const mm = Number(m[2].slice(2, 4));
  const ss = Number(m[2].slice(4, 6));
  if (hh > 23 || mm > 59 || ss > 59) return null;
  const base = `${dateIso}T${m[2].slice(0, 2)}:${m[2].slice(2, 4)}:${m[2].slice(4, 6)}`;
  if (m[3]) return { iso: `${base}Z` };
  const tzRaw = prop.params.TZID ? icsUnescapeValue(prop.params.TZID).trim() : '';
  const timezone = cleanTimezone(tzRaw);
  if (timezone) {
    const out: ParsedIcsDateValue = { iso: base, timezone };
    const offset = tzOffsets.get(timezone);
    if (offset !== undefined) out.offsetMinutes = offset;
    return out;
  }
  return { iso: base };
}

function buildParsedEvent(
  props: RawIcsProps,
  index: number,
  tzOffsets: ReadonlyMap<string, number>,
): Record<string, unknown> | null {
  const startProp = props.DTSTART;
  if (!startProp) return null;
  const start = parseIcsDateProp(startProp, tzOffsets);
  if (!start) return null;
  const name = props.SUMMARY ? icsUnescapeValue(props.SUMMARY.value).trim() : '';
  if (!name) return null;
  let id = '';
  if (props.UID) {
    const rawUid = icsUnescapeValue(props.UID.value).trim();
    const m = /^arm-event-(.+)@bodybuildhealth$/i.exec(rawUid);
    id = m ? m[1] : rawUid;
  }
  if (!id) id = `ics-event-${index}`;
  const kind = normalizeKind(props['X-ARM-KIND'] ? icsUnescapeValue(props['X-ARM-KIND'].value) : '') ?? 'local';
  const candidate: Record<string, unknown> = {
    id,
    name,
    kind,
    startIso: start.iso,
  };
  if (props.DTEND) {
    const end = parseIcsDateProp(props.DTEND, tzOffsets);
    if (end) {
      // RFC 5545: для VALUE=DATE граница DTEND невключительная → возвращаем
      // включительную дату события (end − 1 день), чтобы round-trip сходился.
      const dtendIsDate =
        (props.DTEND.params.VALUE || '').toUpperCase() === 'DATE' ||
        /^\d{8}$/.test(icsUnescapeValue(props.DTEND.value).trim());
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end.iso);
      if (dtendIsDate && m) {
        const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - DAY_MS);
        candidate.endIso = formatDateOnlyFromMs(d.getTime());
      } else {
        candidate.endIso = end.iso;
      }
    }
  }
  if (props.LOCATION) candidate.location = icsUnescapeValue(props.LOCATION.value);
  if (start.timezone) candidate.timezone = start.timezone;
  else if (props['X-ARM-TIMEZONE']) {
    const timezone = cleanTimezone(icsUnescapeValue(props['X-ARM-TIMEZONE'].value));
    if (timezone) candidate.timezone = timezone;
  }
  if (start.offsetMinutes !== undefined) candidate.timezoneOffsetMinutes = start.offsetMinutes;
  else if (props['X-ARM-OFFSET-MINUTES']) {
    const offset = normalizeOffset(icsUnescapeValue(props['X-ARM-OFFSET-MINUTES'].value).trim());
    if (offset !== undefined) candidate.timezoneOffsetMinutes = offset;
  }
  if (props['X-ARM-PRIORITY']) {
    const priority = normalizePriority(icsUnescapeValue(props['X-ARM-PRIORITY'].value));
    if (priority) candidate.priority = priority;
  }
  if (props['X-ARM-OFFICIAL']) {
    const rawOfficial = icsUnescapeValue(props['X-ARM-OFFICIAL'].value).trim().toUpperCase();
    if (rawOfficial === 'TRUE' || rawOfficial === '1') candidate.official = true;
    else if (rawOfficial === 'FALSE' || rawOfficial === '0') candidate.official = false;
  }
  if (props['X-ARM-SOURCE-URL']) candidate.sourceUrl = icsUnescapeValue(props['X-ARM-SOURCE-URL'].value).trim();
  return candidate;
}

/**
 * Разбор `.ics` обратно в события (устойчив к мусору): VEVENT → события, VTODO считаются
 * (`todoCount`). Поддерживает TZID/VALUE=DATE/UTC, LOCATION, UID `arm-event-<id>@bodybuildhealth`,
 * X-ARM-* поля. Лимиты: 100 событий и 200 000 символов (при превышении — предупреждение).
 */
export function parseArmCompetitionIcs(ics: string): ArmCompetitionIcsParseResult {
  const warnings: string[] = [];
  let text = typeof ics === 'string' ? ics : '';
  if (text.length > MAX_ICS_CHARS) {
    text = text.slice(0, MAX_ICS_CHARS);
    warnings.push(`ICS обрезан до лимита ${MAX_ICS_CHARS} символов.`);
  }
  const unfolded = text
    .replace(/\r\n[ \t]/g, '')
    .replace(/\r[ \t]/g, '')
    .replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r\n|\r|\n/);
  const stack: string[] = [];
  let currentEvent: RawIcsProps | null = null;
  let currentTz: { tzid: string; offset: number | null } | null = null;
  const tzOffsets = new Map<string, number>();
  const rawEventBlocks: RawIcsProps[] = [];
  let todoCount = 0;

  for (const line of lines) {
    if (!line) continue;
    if (/^BEGIN:/i.test(line)) {
      const comp = line.slice(6).trim().toUpperCase();
      stack.push(comp);
      if (comp === 'VEVENT') currentEvent = {};
      else if (comp === 'VTIMEZONE') currentTz = { tzid: '', offset: null };
      continue;
    }
    if (/^END:/i.test(line)) {
      const comp = line.slice(4).trim().toUpperCase();
      if (comp === 'VEVENT') {
        if (currentEvent) rawEventBlocks.push(currentEvent);
        currentEvent = null;
      } else if (comp === 'VTODO') {
        todoCount += 1;
      } else if (comp === 'VTIMEZONE') {
        if (currentTz && currentTz.tzid && currentTz.offset !== null) tzOffsets.set(currentTz.tzid, currentTz.offset);
        currentTz = null;
      }
      const idx = stack.lastIndexOf(comp);
      if (idx >= 0) stack.length = idx;
      continue;
    }
    const prop = splitIcsLine(line);
    if (!prop) continue;
    const top = stack[stack.length - 1];
    if (top === 'VEVENT' && currentEvent) {
      if (!(prop.name in currentEvent)) currentEvent[prop.name] = { value: prop.value, params: prop.params };
    } else if (currentTz && stack.includes('VTIMEZONE')) {
      if (prop.name === 'TZID' && top === 'VTIMEZONE') {
        currentTz.tzid = cleanTimezone(icsUnescapeValue(prop.value)) ?? '';
      } else if (prop.name === 'TZOFFSETTO') {
        const offset = parseTzOffsetToken(icsUnescapeValue(prop.value));
        if (offset !== null) currentTz.offset = offset;
      }
    }
  }

  const rawEvents: Array<Record<string, unknown>> = [];
  let invalidBlocks = 0;
  let capped = false;
  rawEventBlocks.forEach((props, index) => {
    if (rawEvents.length >= MAX_EVENTS) {
      capped = true;
      return;
    }
    const candidate = buildParsedEvent(props, index + 1, tzOffsets);
    if (candidate) rawEvents.push(candidate);
    else invalidBlocks += 1;
  });
  if (capped) warnings.push(`ICS: учтены первые ${MAX_EVENTS} событий (лимит).`);
  if (invalidBlocks > 0) warnings.push(`Пропущено некорректных блоков VEVENT: ${invalidBlocks}.`);
  const events = normalizeCompetitionEvents(rawEvents);
  if (events.length < rawEvents.length) {
    warnings.push('Часть событий ICS отброшена при валидации (некорректные/повторяющиеся id).');
  }
  return { events, todoCount, warnings };
}

/** Удобный алиас для UI: экранирование текста свойства ICS (без CRLF-инъекций). */
export function formatArmCalendarIcsText(value: unknown): string {
  return icsFoldLine(icsEscape(normalizeIcsText(value)));
}
