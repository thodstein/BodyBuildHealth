/**
 * support-plan/calendar-ics.ts — H11: календарь приёма и графика анализов.
 *
 * Чистый построитель `.ics` (RFC 5545) для двух поверхностей:
 *  1) расписание приёма плана (`PlanResult.schedule`: утро/день/вечер) —
 *     ежедневные события на горизонт (по умолчанию 14 дней) + напоминание
 *     внутри календаря (VALARM);
 *  2) график анализов K0–K10 (`PhaseLabCard`) — даты-ориентиры от якорной даты,
 *     выведенные из текста самих карточек (`title`/`when`), плюс напоминание.
 *
 * Время приёма (08:00/13:00/20:00) — презентационный ориентир, а не медицинское
 * правило; напоминания — это VALARM внутри файла календаря (внешний календарь),
 * они не создают системных уведомлений приложения и не дублируют каналы
 * `support-reminders` (id 43000/43001), `reminders` (42000+) и фарма-канал.
 */
import type { PhaseLabCard, ClassLabAddon } from '../support-phase-labs.engine';

export interface IcsEventInput {
  uid: string;
  start: Date;
  durationMinutes?: number;
  summary: string;
  description?: string;
  location?: string;
  /** RFC 5545 RRULE без префикса `RRULE:` (например `FREQ=DAILY;COUNT=14`). */
  rrule?: string;
  /** VALARM: за сколько минут до события напомнить (undefined — без напоминания). */
  alarmMinutesBefore?: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** UTC-метка RFC 5545: YYYYMMDDTHHMMSSZ. */
export function formatIcsUtc(date: Date): string {
  const d = Number.isNaN(date.getTime()) ? new Date(0) : date;
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

/** Экранирование TEXT-значений RFC 5545 (§3.3.11). */
export function escapeIcsText(text: string): string {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function utf8ByteLength(ch: string): number {
  const code = ch.codePointAt(0) || 0;
  if (code <= 0x7f) return 1;
  if (code <= 0x7ff) return 2;
  if (code <= 0xffff) return 3;
  return 4;
}

/** Фолдинг строки по 75 октетов (RFC 5545 §3.1): продолжение начинается с пробела. */
export function foldIcsLine(line: string): string {
  if (line.length === 0) return line;
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  const limitFirst = 75;
  const limitNext = 74; // 75 - 1 байт ведущего пробела
  let limit = limitFirst;
  for (const ch of line) {
    const b = utf8ByteLength(ch);
    if (bytes + b > limit && current.length > 0) {
      out.push(current);
      current = ch;
      bytes = b;
      limit = limitNext;
    } else {
      current += ch;
      bytes += b;
    }
  }
  if (current.length > 0) out.push(current);
  return out.join('\r\n ');
}

export interface BuildIcsOptions {
  calendarName?: string;
  now?: Date;
  prodId?: string;
}

/** Собрать валидный `.ics` из событий. Все даты — UTC (`Z`), без VTIMEZONE. */
export function buildIcs(events: IcsEventInput[], opts: BuildIcsOptions = {}): string {
  const now = opts.now || new Date();
  const dtstamp = formatIcsUtc(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${opts.prodId || '-//BodyBuildHealth//Support Calendar//RU'}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(opts.calendarName || 'BodyBuildHealth — поддержка')}`,
  ];
  for (const ev of events) {
    const start = ev.start instanceof Date ? ev.start : new Date(ev.start);
    const duration = Math.max(1, Math.round(ev.durationMinutes ?? 15));
    const end = new Date(start.getTime() + duration * 60_000);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcsText(ev.uid)}`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART:${formatIcsUtc(start)}`);
    lines.push(`DTEND:${formatIcsUtc(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.summary)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    if (ev.rrule) lines.push(`RRULE:${ev.rrule}`);
    if (typeof ev.alarmMinutesBefore === 'number' && ev.alarmMinutesBefore > 0) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`TRIGGER:-PT${Math.round(ev.alarmMinutesBefore)}M`);
      lines.push(`DESCRIPTION:${escapeIcsText(ev.summary)}`);
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export interface ScheduleIcsOptions {
  /** Якорная дата (старт расписания): Date или `YYYY-MM-DD` (локальный день). */
  anchorDate?: Date | string;
  /** Сколько дней подряд повторять приём (по умолчанию 14). */
  horizonDays?: number;
  /** Время блоков приёма (часы/минуты); по умолчанию 08:00 / 13:00 / 20:00. */
  times?: Partial<Record<'morning' | 'afternoon' | 'evening', { hour: number; minute: number }>>;
  /** VALARM за N минут до приёма (0 — без напоминания); по умолчанию 15. */
  alarmMinutesBefore?: number;
  now?: Date;
}

const SCHEDULE_BLOCK_TIMES: Record<'morning' | 'afternoon' | 'evening', { hour: number; minute: number }> = {
  morning: { hour: 8, minute: 0 },
  afternoon: { hour: 13, minute: 0 },
  evening: { hour: 20, minute: 0 },
};

const SCHEDULE_BLOCK_LABEL: Record<string, string> = {
  morning: 'Утро (с завтраком)',
  afternoon: 'День (с обедом)',
  evening: 'Вечер (за 1-2 ч до сна)',
};

/** Разобрать `YYYY-MM-DD` как локальную дату (без UTC-сдвига). */
export function parseAnchorDate(value?: Date | string): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return new Date(value.getTime());
  if (typeof value === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

export interface ScheduleIcsResult {
  ics: string;
  eventCount: number;
}

/**
 * Расписание приёма → `.ics`: по одному ежедневному событию на непустой блок
 * (утро/день/вечер) с RRULE `FREQ=DAILY;COUNT=horizonDays`.
 */
export function buildScheduleIcs(
  schedule: Array<{
    timeBlock: string;
    substances: Array<{ id: string; name: string; dose: string; instructions: string }>;
  }>,
  opts: ScheduleIcsOptions = {},
): ScheduleIcsResult {
  const anchor = parseAnchorDate(opts.anchorDate);
  const horizon = Math.max(1, Math.min(365, Math.round(opts.horizonDays ?? 14)));
  const alarm = opts.alarmMinutesBefore === undefined ? 15 : opts.alarmMinutesBefore;
  const events: IcsEventInput[] = [];
  for (const block of ['morning', 'afternoon', 'evening'] as const) {
    const entry = (schedule || []).find((s) => s.timeBlock === block);
    const substances = entry?.substances || [];
    if (substances.length === 0) continue;
    const t = opts.times?.[block] || SCHEDULE_BLOCK_TIMES[block];
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), t.hour, t.minute, 0, 0);
    const description = [
      `${SCHEDULE_BLOCK_LABEL[block]}`,
      ...substances.map(
        (s) => `• ${s.name}${s.dose ? ` — ${s.dose}` : ''}${s.instructions ? ` (${s.instructions})` : ''}`,
      ),
      '',
      'Время приёма — ориентир для календаря; схему и дозы подтверждает врач.',
    ].join('\n');
    events.push({
      uid: `schedule-${block}@bodybuildhealth.support`,
      start,
      durationMinutes: 15,
      summary: `Поддержка · ${SCHEDULE_BLOCK_LABEL[block]}`,
      description,
      rrule: `FREQ=DAILY;COUNT=${horizon}`,
      alarmMinutesBefore: alarm,
    });
  }
  return {
    ics: buildIcs(events, { calendarName: 'BodyBuildHealth — приём поддержки', now: opts.now }),
    eventCount: events.length,
  };
}

/**
 * Смещения дней для карточек K0–K10 — арифметика из текста самих карточек
 * (`src/engines/support-phase-labs.engine.ts`, `title`/`when`), новых интервалов
 * не вводится. Якорь — старт курса; для K6 (выход/ПКТ) — дата отмены; для
 * K4 — старт моста. K8 (экстренно) и K9 (преаналитика) событий не создают.
 */
export const LAB_CARD_OFFSETS_DAYS: Record<string, readonly number[]> = {
  // K0: «0 нед — за 2–4 недели до старта» → ориентир -14 дней
  K0: [-14],
  // K1: «через 2 недели»
  K1: [14],
  // K2: «нед 4, затем каждые 4 недели курса»
  K2: [28],
  // K3: «нед 8 и 12, затем каждые 12 недель»
  K3: [56, 84],
  // K4: «каждые 6 недель моста»
  K4: [0],
  // K5: «каждые 8–12 нед после стабилизации» → ориентир 12 нед
  K5: [84],
  // K6: «нед 2 и 6 после отмены, затем 3 и 6 мес»
  K6: [14, 42, 90, 180],
  // K7: «baseline + каждые 6–8 нед» → baseline + 8 нед (в пределах 6–8)
  K7: [0, 56],
  // K8: экстренно при симптомах — не по календарю
  K8: [],
  // K9: преаналитика «перед каждой сдачей» — памятка, не отдельная дата
  K9: [],
  // K10: «baseline + ежегодно»
  K10: [0, 365],
};

/**
 * Даты карточки в пределах горизонта: явные смещения + повтор по тексту карточки
 * (K2 — каждые 28 дней после 4 нед; K3 — каждые 84 дня после 12 нед; K4 — каждые
 * 42 дня; K5 — ежегодно после первого ориентира; K7 — каждые 56 дней).
 */
export function labOffsetsForCard(cardId: string, horizonDays = 365): number[] {
  const base = LAB_CARD_OFFSETS_DAYS[cardId];
  if (!base || base.length === 0) return [];
  const out = new Set<number>(base);
  if (cardId === 'K2') {
    for (let d = 56; d <= horizonDays; d += 28) out.add(d);
  } else if (cardId === 'K3') {
    for (let d = 168; d <= horizonDays; d += 84) out.add(d);
  } else if (cardId === 'K4') {
    for (let d = 42; d <= horizonDays; d += 42) out.add(d);
  } else if (cardId === 'K5') {
    for (let d = 84 + 365; d <= horizonDays; d += 365) out.add(d);
  } else if (cardId === 'K7') {
    for (let d = 112; d <= horizonDays; d += 56) out.add(d);
  }
  return [...out].sort((a, b) => a - b);
}

export interface LabGraphIcsOptions {
  /** Якорная дата (старт курса/отмены): Date или `YYYY-MM-DD`. */
  anchorDate?: Date | string;
  /** Горизонт планирования в днях (по умолчанию 365). */
  horizonDays?: number;
  /** VALARM за N минут (1440 = за сутки); 0 — без напоминания; по умолчанию 1440. */
  alarmMinutesBefore?: number;
  /** Время события по местному времени (по умолчанию 09:00). */
  hour?: number;
  minute?: number;
  now?: Date;
}

export interface LabGraphIcsResult {
  ics: string;
  eventCount: number;
  dates: Array<{ cardId: string; dayOffset: number; summary: string }>;
}

function addDaysLocal(base: Date, days: number, hour: number, minute: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, hour, minute, 0, 0);
}

/**
 * График анализов K0–K10 → `.ics`. В описание события входят маркеры карточки
 * (цели/красные флаги из движка) и аддоны классов, привязанные к этой карточке.
 */
export function buildLabGraphIcs(
  cards: PhaseLabCard[],
  addons: ClassLabAddon[] = [],
  opts: LabGraphIcsOptions = {},
): LabGraphIcsResult {
  const anchor = parseAnchorDate(opts.anchorDate);
  const horizon = Math.max(1, Math.min(730, Math.round(opts.horizonDays ?? 365)));
  const alarm = opts.alarmMinutesBefore === undefined ? 1440 : opts.alarmMinutesBefore;
  const hour = opts.hour ?? 9;
  const minute = opts.minute ?? 0;
  const events: IcsEventInput[] = [];
  const dates: Array<{ cardId: string; dayOffset: number; summary: string }> = [];
  for (const card of cards || []) {
    const offsets = labOffsetsForCard(card.id, horizon);
    if (offsets.length === 0) continue;
    const attachedAddons = (addons || []).filter((a) => (a.attachTo || []).includes(card.id));
    const markerLines: string[] = [];
    for (const gr of card.groups || []) {
      for (const m of gr.items || []) {
        markerLines.push(`• ${m.marker}${m.target ? ` (цель: ${m.target})` : ''}${m.red ? ` — ⚠ ${m.red}` : ''}`);
      }
    }
    const addonLines = attachedAddons.map((a) => `• 💊 ${a.label}: ${a.items.map((m) => m.marker).join('; ')}`);
    const description = [
      `${card.id} · ${card.title}`,
      `Срок по карточке: ${card.when}`,
      '',
      ...markerLines,
      ...(addonLines.length > 0 ? ['', 'Дополнительно по классам:', ...addonLines] : []),
      '',
      'Дата — ориентир от якорной даты по тексту карточки K0–K10; проверьте и поправьте в календаре. Не медицинская рекомендация.',
    ].join('\n');
    const summary = `Анализы ${card.id} · ${card.title}`;
    for (const day of offsets) {
      events.push({
        uid: `labs-${card.id}-d${day}@bodybuildhealth.support`,
        start: addDaysLocal(anchor, day, hour, minute),
        durationMinutes: 30,
        summary,
        description,
        alarmMinutesBefore: alarm,
      });
      dates.push({ cardId: card.id, dayOffset: day, summary });
    }
  }
  return {
    ics: buildIcs(events, { calendarName: 'BodyBuildHealth — график анализов K0–K10', now: opts.now }),
    eventCount: events.length,
    dates,
  };
}
