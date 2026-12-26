/**
 * arm-competition-calendar.test.ts — дата-центричный календарь соревнований ARM (WAF 2026).
 *
 * Факты/источники: WAF Rules & Regulations (version 2026) PDF
 * (https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf),
 * WAF Worlds 2026 26.10–07.11.2026, Нью-Дели, снапшот WAF_2026_SNAPSHOT (verifiedAt 2026-12-19).
 * Тесты детерминированы на любой TZ (даты — календарные компоненты, не локальный Date).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ARM_CALENDAR_DISCLAIMER,
  ARM_EVENT_KINDS,
  ARM_KNOWN_EVENTS_2026,
  ARM_WAF_2026_RULES_URL,
  ARM_WAF_2026_RULES_VERIFIED_AT,
  ARM_WAF_2026_WORLDS_URL,
  armEventKindLabel,
  buildArmCompetitionCalendar,
  buildArmCompetitionIcs,
  evaluateArmEventEntry,
  eventCountdown,
  normalizeCompetitionEvents,
  parseArmCompetitionIcs,
  weighInWindowForEvent,
  type ArmCalendarEvent,
} from '../arm-competition-calendar.engine';
import { ARMLIFTING_USA_2026_SNAPSHOT, WAF_2026_SNAPSHOT, type RulebookSnapshot } from '../arm-rulebook';
import type { WafWeighInRecord } from '../arm-rulebook-eligibility.engine';
import { buildArmCalendar } from '../arm-calendar.engine';

const WORLDS = ARM_KNOWN_EVENTS_2026[0];
const IST_START_UTC_MS = Date.UTC(2026, 9, 26) - 330 * 60 * 1000; // 2026-10-26T00:00:00+05:30

function weighInBefore(
  hoursBefore: number,
  bodyWeightKg: number,
  over: Partial<WafWeighInRecord> = {},
): WafWeighInRecord {
  const atIso = new Date(IST_START_UTC_MS - hoursBefore * 60 * 60 * 1000).toISOString();
  return {
    atIso,
    bodyWeightKg,
    approvedScale: true,
    clothingKg: 0,
    artificialLimbsIncluded: true,
    ...over,
  };
}

describe('ARM calendar: константы, WAF 2026 sources и дата-центричность', () => {
  it('URL/verifiedAt/дисклеймер: WAF 2026 PDF, Worlds 2026, §1.4.7 спорен, 2027 — от пользователя', () => {
    expect(ARM_WAF_2026_RULES_URL).toBe(
      'https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf',
    );
    expect(ARM_WAF_2026_WORLDS_URL).toBe('https://www.waf-armwrestling.com/welcome-to-the-2026-world-championships/');
    expect(ARM_WAF_2026_RULES_VERIFIED_AT).toBe('2026-12-26');
    expect(ARM_CALENDAR_DISCLAIMER).toContain(ARM_WAF_2026_RULES_URL);
    expect(ARM_CALENDAR_DISCLAIMER).toContain(ARM_WAF_2026_WORLDS_URL);
    expect(ARM_CALENDAR_DISCLAIMER).toContain('26.10–07.11.2026');
    expect(ARM_CALENDAR_DISCLAIMER).toMatch(/может обновляться/);
    expect(ARM_CALENDAR_DISCLAIMER).toContain('§1.4.7');
    expect(ARM_CALENDAR_DISCLAIMER).toMatch(/спор/i);
    expect(ARM_CALENDAR_DISCLAIMER).toMatch(/организатор/);
    expect(ARM_CALENDAR_DISCLAIMER).toContain('2027');
  });

  it('ARM_KNOWN_EVENTS_2026: WAF Worlds 2026 26.10–07.11.2026, Нью-Дели, Asia/Kolkata +0530; без 2027', () => {
    expect(ARM_KNOWN_EVENTS_2026.length).toBeGreaterThanOrEqual(1);
    expect(WORLDS).toMatchObject({
      id: 'waf-worlds-2026',
      kind: 'waf_worlds',
      startIso: '2026-10-26',
      endIso: '2026-11-07',
      location: 'Нью-Дели',
      timezone: 'Asia/Kolkata',
      timezoneOffsetMinutes: 330,
      official: true,
      sourceUrl: ARM_WAF_2026_WORLDS_URL,
    });
    expect(WORLDS.name).toMatch(/WAF/i);
    expect(WORLDS.name).toContain('2026');
    expect(ARM_KNOWN_EVENTS_2026.every((event) => !event.startIso.startsWith('2027'))).toBe(true);
    expect(ARM_EVENT_KINDS).toEqual(['waf_worlds', 'waf_continental', 'armlifting', 'local']);
  });

  it('источники дат: нет слова «сентябрь»; waf_worlds упоминает WAF 2026 и 24–30ч', () => {
    const calendarSrc = readFileSync(resolve(process.cwd(), 'src/engines/arm/arm-calendar.engine.ts'), 'utf8');
    const engineSrc = readFileSync(
      resolve(process.cwd(), 'src/engines/arm/arm-competition-calendar.engine.ts'),
      'utf8',
    );
    expect(calendarSrc).not.toMatch(/сентябр/i);
    expect(engineSrc).not.toMatch(/сентябр/i);
    expect(calendarSrc).toContain('26.10–07.11.2026');
    expect(engineSrc).toContain('2026-10-26');
    expect(engineSrc).toContain('24–30');
    const wafNote = buildArmCalendar({ series: 'waf_worlds' }).milestones.join(' ');
    expect(wafNote).toContain('26.10–07.11.2026');
    expect(wafNote).toMatch(/24–30ч/i);
    expect(wafNote).toContain('Нью-Дели');
  });

  it('armEventKindLabel: RU/EN для всех видов событий', () => {
    for (const kind of ARM_EVENT_KINDS) {
      const ru = armEventKindLabel(kind);
      const en = armEventKindLabel(kind, 'en');
      expect(ru.length, kind).toBeGreaterThan(0);
      expect(en.length, kind).toBeGreaterThan(0);
      expect(ru, kind).not.toBe(en);
    }
    expect(armEventKindLabel('waf_worlds')).toContain('WAF');
    expect(armEventKindLabel('waf_worlds', 'en')).toContain('WAF');
    expect(armEventKindLabel('local')).toMatch(/Локальный/);
    expect(armEventKindLabel('local', 'en')).toMatch(/Local/);
  });
});

describe('ARM calendar: окно взвешивания 24–30 ч', () => {
  it('WAF Worlds 2026: earliest = старт − 30ч, latest = старт − 24ч, формат без Z', () => {
    const w = weighInWindowForEvent(WORLDS);
    expect(w).not.toBeNull();
    expect(w!.minHoursBefore).toBe(24);
    expect(w!.maxHoursBefore).toBe(30);
    expect(w!.earliestIso).toBe('2026-10-24T18:00:00');
    expect(w!.latestIso).toBe('2026-10-25T00:00:00');
    expect(w!.earliestIso).not.toMatch(/Z$/);
    expect(w!.latestIso).not.toMatch(/Z$/);
    expect(w!.note).toContain('24–30');
    expect(w!.note).toContain('Asia/Kolkata');
    expect(w!.note).toContain(ARM_WAF_2026_RULES_VERIFIED_AT);
  });

  it('date-only без пояса: то же настенное окно, пояс не выдумывается', () => {
    const custom: ArmCalendarEvent = {
      id: 'waf-date-only',
      name: 'WAF date only',
      kind: 'waf_worlds',
      startIso: '2026-10-26',
    };
    const w = weighInWindowForEvent(custom);
    expect(w).not.toBeNull();
    expect(w!.earliestIso).toBe('2026-10-24T18:00:00');
    expect(w!.latestIso).toBe('2026-10-25T00:00:00');
    expect(w!.note).toMatch(/пояс не указан/i);
    expect(w!.note).toMatch(/00:00/);
  });

  it('явный Z/offset старта пересчитывается в пояс события (Kolkata): 06:30Z = 12:00 IST', () => {
    const base: ArmCalendarEvent = {
      ...WORLDS,
      id: 'waf-utc-start',
      startIso: '2026-10-26T06:30:00Z',
      endIso: undefined,
    };
    const w = weighInWindowForEvent(base);
    expect(w!.earliestIso).toBe('2026-10-25T06:00:00');
    expect(w!.latestIso).toBe('2026-10-25T12:00:00');

    const offsetStart: ArmCalendarEvent = {
      ...base,
      id: 'waf-offset-start',
      startIso: '2026-10-26T12:00:00+05:30',
    };
    expect(weighInWindowForEvent(offsetStart)!.earliestIso).toBe('2026-10-25T06:00:00');
    expect(weighInWindowForEvent(offsetStart)!.latestIso).toBe('2026-10-25T12:00:00');
  });

  it('не-WAF → null; явное поле weighInWindowHours допускает окно; снапшот не-WAF → null', () => {
    const local: ArmCalendarEvent = {
      id: 'local',
      name: 'Локальный',
      kind: 'local',
      startIso: '2026-10-26',
      timezone: 'Europe/Moscow',
      timezoneOffsetMinutes: 180,
    };
    expect(weighInWindowForEvent(local)).toBeNull();

    const explicit: ArmCalendarEvent = { ...local, id: 'local-explicit', weighInWindowHours: { min: 2, max: 4 } };
    const w = weighInWindowForEvent(explicit);
    expect(w).not.toBeNull();
    expect(w!.minHoursBefore).toBe(2);
    expect(w!.maxHoursBefore).toBe(4);
    expect(w!.earliestIso).toBe('2026-10-25T20:00:00');
    expect(w!.latestIso).toBe('2026-10-25T22:00:00');
    expect(w!.note).toMatch(/не WAF/i);
    expect(w!.note).toMatch(/организатор/);

    expect(weighInWindowForEvent(WORLDS, ARMLIFTING_USA_2026_SNAPSHOT)).toBeNull();
  });

  it('окно берётся из переданного WAF-снапшота (не хардкод 24–30)', () => {
    const wafRules = WAF_2026_SNAPSHOT.rules;
    if (wafRules.kind !== 'waf') throw new Error('WAF snapshot must be waf');
    const customSnapshot: RulebookSnapshot = {
      ...WAF_2026_SNAPSHOT,
      rules: {
        ...wafRules,
        weighIn: {
          ...wafRules.weighIn,
          windowHoursBeforeCompetition: { min: 12, max: 24 },
        },
      },
    };
    const w = weighInWindowForEvent(WORLDS, customSnapshot);
    expect(w!.minHoursBefore).toBe(12);
    expect(w!.maxHoursBefore).toBe(24);
    expect(w!.earliestIso).toBe('2026-10-25T00:00:00');
    expect(w!.latestIso).toBe('2026-10-25T12:00:00');
  });

  it('WAF-события: явное weighInWindowHours (10–12) НЕ перекрывает регламент WAF (24–30); не-WAF explicit работает', () => {
    const wafWorldsWithExplicit: ArmCalendarEvent = {
      ...WORLDS,
      id: 'waf-worlds-explicit-override',
      weighInWindowHours: { min: 10, max: 12 },
    };
    const w = weighInWindowForEvent(wafWorldsWithExplicit);
    expect(w).not.toBeNull();
    expect(w!.minHoursBefore).toBe(24);
    expect(w!.maxHoursBefore).toBe(30);
    expect(w!.earliestIso).toBe('2026-10-24T18:00:00');
    expect(w!.latestIso).toBe('2026-10-25T00:00:00');
    expect(w!.note).toContain('24–30');
    expect(w!.note).toContain('WAF Rules & Regulations 2026 §1.4.2');
    expect(w!.note).not.toContain('Окно из данных события');

    const wafContinentalWithExplicit: ArmCalendarEvent = {
      id: 'waf-continental-explicit-override',
      name: 'WAF Continental override attempt',
      kind: 'waf_continental',
      startIso: '2026-10-26',
      timezone: 'Asia/Kolkata',
      timezoneOffsetMinutes: 330,
      weighInWindowHours: { min: 10, max: 12 },
    };
    const wc = weighInWindowForEvent(wafContinentalWithExplicit);
    expect(wc).not.toBeNull();
    expect(wc!.minHoursBefore).toBe(24);
    expect(wc!.maxHoursBefore).toBe(30);

    const localExplicit: ArmCalendarEvent = {
      id: 'local-explicit-10-12',
      name: 'Локальный с явным окном',
      kind: 'local',
      startIso: '2026-10-26',
      timezone: 'Europe/Moscow',
      timezoneOffsetMinutes: 180,
      weighInWindowHours: { min: 10, max: 12 },
    };
    const wl = weighInWindowForEvent(localExplicit);
    expect(wl).not.toBeNull();
    expect(wl!.minHoursBefore).toBe(10);
    expect(wl!.maxHoursBefore).toBe(12);
    expect(wl!.earliestIso).toBe('2026-10-25T12:00:00');
    expect(wl!.latestIso).toBe('2026-10-25T14:00:00');
    expect(wl!.note).toMatch(/не WAF/i);
  });
});

describe('ARM calendar: eventCountdown и фазы', () => {
  it('4 недели: A → taper (1 + taper 3 = 4), B/C → strength; 2 недели A → taper; 8 недель → strength; 13 → base', () => {
    const a4 = eventCountdown(WORLDS, '2026-09-28');
    expect(a4.days).toBe(28);
    expect(a4.weeks).toBe(4);
    expect(a4.isPast).toBe(false);
    expect(a4.phase).toBe('taper');

    const b4 = eventCountdown({ ...WORLDS, priority: 'B' }, '2026-09-28');
    expect(b4.weeks).toBe(4);
    expect(b4.phase).toBe('strength');
    const c4 = eventCountdown({ ...WORLDS, priority: 'C' }, '2026-09-28');
    expect(c4.phase).toBe('strength');

    const a2 = eventCountdown(WORLDS, '2026-10-12');
    expect(a2.days).toBe(14);
    expect(a2.weeks).toBe(2);
    expect(a2.phase).toBe('taper');

    const strength = eventCountdown(WORLDS, '2026-09-01');
    expect(strength.days).toBe(55);
    expect(strength.weeks).toBe(8);
    expect(strength.phase).toBe('strength');

    const base = eventCountdown(WORLDS, '2026-08-01');
    expect(base.weeks).toBe(13);
    expect(base.phase).toBe('base');
  });

  it('сегодня/будущее = peak; старт в прошлом → isPast и phase past', () => {
    const today = eventCountdown(WORLDS, '2026-10-26');
    expect(today.days).toBe(0);
    expect(today.weeks).toBe(0);
    expect(today.isPast).toBe(false);
    expect(today.phase).toBe('peak');

    const past = eventCountdown(WORLDS, '2026-10-27');
    expect(past.days).toBe(-1);
    expect(past.weeks).toBe(0);
    expect(past.isPast).toBe(true);
    expect(past.phase).toBe('past');

    const longPast = eventCountdown(WORLDS, '2026-12-26');
    expect(longPast.days).toBeLessThan(0);
    expect(longPast.isPast).toBe(true);
    expect(longPast.phase).toBe('past');
  });

  it('пользовательский старт 2027-03-15 (from 2026-12-26): days 79, weeks 12, base', () => {
    const userEvent: ArmCalendarEvent = {
      id: 'local-2027',
      name: 'Локальный 2027',
      kind: 'local',
      startIso: '2027-03-15',
    };
    const c = eventCountdown(userEvent, '2026-12-26');
    expect(c.days).toBe(79);
    expect(c.weeks).toBe(12);
    expect(c.isPast).toBe(false);
    expect(c.phase).toBe('base');
  });
});

describe('ARM calendar: normalizeCompetitionEvents', () => {
  it('не-массив → []; валидные поля чистятся, неизвестные отбрасываются', () => {
    expect(normalizeCompetitionEvents(null)).toEqual([]);
    expect(normalizeCompetitionEvents('garbage')).toEqual([]);
    expect(normalizeCompetitionEvents({ id: 'x' })).toEqual([]);

    const raw = [
      {
        id: '  local-1  ',
        name: '  Локальный старт  ',
        kind: 'LOCAL',
        startIso: ' 2026-12-05 ',
        location: ' Москва ',
        timezone: ' Europe/Moscow ',
        timezoneOffsetMinutes: '180',
        official: true,
        priority: 'b',
        sourceUrl: 'https://example.com/arm/event',
        notes: '  Заметка  ',
        weighInWindowHours: { min: 2, max: 4 },
        extra: 'дроп',
        hack: { injected: true },
      },
    ];
    const out = normalizeCompetitionEvents(raw);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      id: 'local-1',
      name: 'Локальный старт',
      kind: 'local',
      startIso: '2026-12-05',
      location: 'Москва',
      timezone: 'Europe/Moscow',
      timezoneOffsetMinutes: 180,
      official: true,
      priority: 'B',
      sourceUrl: 'https://example.com/arm/event',
      notes: 'Заметка',
      weighInWindowHours: { min: 2, max: 4 },
    });
    expect(out[0]).not.toHaveProperty('extra');
    expect(out[0]).not.toHaveProperty('hack');
  });

  it('мусор/невалидные даты/конец<старт/опасные ключи отбрасываются; __proto__ не загрязняется', () => {
    const pollutedRaw = JSON.parse(
      '{"id":"proto-test","name":"Prototype Test","kind":"local","startIso":"2026-12-05","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}},"prototype":"x","extra":"drop"}',
    );
    const items = [
      pollutedRaw,
      null,
      'str',
      42,
      [],
      { id: '', name: 'No id', kind: 'local', startIso: '2026-12-05' },
      { id: 'no-name', name: '   ', kind: 'local', startIso: '2026-12-05' },
      { id: 'bad-kind', name: 'Bad kind', kind: 'ufc', startIso: '2026-12-05' },
      { id: 'bad-date', name: 'Bad date', kind: 'local', startIso: '2026-02-31' },
      { id: 'bad-time', name: 'Bad time', kind: 'local', startIso: '2026-12-05T25:00:00' },
      { id: 'bad-end', name: 'Bad end', kind: 'local', startIso: '2026-12-05', endIso: '2026-12-04' },
      { id: 'bad-end2', name: 'Bad end2', kind: 'local', startIso: '2026-12-05', endIso: 'not-a-date' },
      { id: 'bad-offset', name: 'Bad offset', kind: 'local', startIso: '2026-12-05', timezoneOffsetMinutes: 9999 },
      { id: 'bad-tz', name: 'Bad tz', kind: 'local', startIso: '2026-12-05', timezone: 'Bad\nTZ' },
      {
        id: 'valid-dt',
        name: 'Valid datetime',
        kind: 'waf_continental',
        startIso: '2026-10-26T10:00:00+05:30',
        endIso: '2026-10-26T18:00:00+05:30',
      },
    ];
    const out = normalizeCompetitionEvents(items);
    expect(out.map((e) => e.id)).toEqual(['proto-test', 'bad-offset', 'bad-tz', 'valid-dt']);
    expect(out[0]).toMatchObject({ id: 'proto-test', name: 'Prototype Test', kind: 'local', startIso: '2026-12-05' });
    for (const forbidden of ['__proto__', 'constructor', 'prototype', 'extra']) {
      expect(Object.keys(out[0])).not.toContain(forbidden);
    }
    expect(out[1]).not.toHaveProperty('timezoneOffsetMinutes');
    expect(out[2]).not.toHaveProperty('timezone');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(out[3]).toMatchObject({
      id: 'valid-dt',
      kind: 'waf_continental',
      startIso: '2026-10-26T10:00:00+05:30',
      endIso: '2026-10-26T18:00:00+05:30',
    });
  });

  it('дедуп по id (первый wins) и кап 100 событий', () => {
    const dup = normalizeCompetitionEvents([
      { id: 'dup', name: 'Первый', kind: 'local', startIso: '2026-12-05' },
      { id: ' dup ', name: 'Второй', kind: 'local', startIso: '2026-12-06' },
    ]);
    expect(dup).toHaveLength(1);
    expect(dup[0].name).toBe('Первый');

    const many = Array.from({ length: 105 }, (_, i) => ({
      id: `e-${i}`,
      name: `Event ${i}`,
      kind: 'local' as const,
      startIso: '2026-12-05',
    }));
    const capped = normalizeCompetitionEvents(many);
    expect(capped).toHaveLength(100);
    expect(capped[99].id).toBe('e-99');
  });
});

describe('ARM calendar: buildArmCompetitionCalendar', () => {
  it('по умолчанию: WAF Worlds 2026, 25 дней / 4 нед / taper, weighInRules с «24–30», «в ноль», «+1»', () => {
    const cal = buildArmCompetitionCalendar({ fromIso: '2026-10-01' });
    expect(cal.events).toHaveLength(1);
    const item = cal.events[0];
    expect(item.event.id).toBe('waf-worlds-2026');
    expect(item.days).toBe(25);
    expect(item.weeks).toBe(4);
    expect(item.phase).toBe('taper');
    expect(item.weighIn).not.toBeNull();
    expect(item.weighIn!.minHoursBefore).toBe(24);
    expect(item.weighIn!.maxHoursBefore).toBe(30);
    expect(item.weighIn!.earliestIso).toBe('2026-10-24T18:00:00');
    expect(item.weighIn!.latestIso).toBe('2026-10-25T00:00:00');
    expect(item.weighInRules).not.toBeNull();
    expect(item.weighInRules!.maxWeightClassJump).toBe(1);
    expect(item.weighInRules!.zeroWeightRequired).toBe(true);
    const rulesJson = JSON.stringify(item.weighInRules);
    expect(rulesJson).toContain('24–30');
    expect(rulesJson).toContain('в ноль');
    expect(rulesJson).toContain('+1');
    expect(cal.warnings.join(' ')).toContain('1.4.7');
    expect(cal.disclaimer).toBe(ARM_CALENDAR_DISCLAIMER);
    expect(cal.sources).toContain(ARM_WAF_2026_RULES_URL);
    expect(cal.sources).toContain(ARM_WAF_2026_WORLDS_URL);
  });

  it('сортировка: будущие раньше прошедших; предупреждения date-only/не-WAF/§1.4.7/прошлое; 2027 принимается', () => {
    const events: ArmCalendarEvent[] = [
      { id: 'past-local', name: 'Прошлый локальный', kind: 'local', startIso: '2026-01-10' },
      {
        id: 'future-local-2027',
        name: 'Локальный 2027',
        kind: 'local',
        startIso: '2027-03-15',
        timezone: 'Europe/Moscow',
        timezoneOffsetMinutes: 180,
      },
      { id: 'dateonly-no-tz', name: 'Дата без пояса', kind: 'local', startIso: '2026-12-05' },
      WORLDS,
    ];
    const cal = buildArmCompetitionCalendar({ events, fromIso: '2026-10-01' });
    expect(cal.events.map((i) => i.event.id)).toEqual([
      'waf-worlds-2026',
      'dateonly-no-tz',
      'future-local-2027',
      'past-local',
    ]);
    const future2027 = cal.events.find((i) => i.event.id === 'future-local-2027')!;
    expect(future2027.days).toBe(165);
    expect(future2027.weeks).toBe(24);
    expect(future2027.phase).toBe('base');
    expect(future2027.weighIn).toBeNull();
    expect(future2027.weighInRules).toBeNull();

    const past = cal.events.find((i) => i.event.id === 'past-local')!;
    expect(past.days).toBeLessThan(0);
    expect(past.phase).toBe('past');

    const warningText = cal.warnings.join('\n');
    expect(cal.warnings.some((w) => w.includes('date-only') && w.includes('Дата без пояса'))).toBe(true);
    expect(cal.warnings.some((w) => w.includes('не-WAF') && w.includes('организатор'))).toBe(true);
    expect(cal.warnings.some((w) => w.includes('1.4.7'))).toBe(true);
    expect(cal.warnings.some((w) => w.includes('уже прошло') && w.includes('Прошлый локальный'))).toBe(true);
    expect(warningText).not.toContain('future-local-2027');
    expect(cal.events.every((i) => i.event.kind !== 'local' || i.weighInRules === null)).toBe(true);
  });

  it('priority из входа управляет фазой, если у события приоритет не задан', () => {
    const one = [{ id: 'p', name: 'P', kind: 'local', startIso: '2026-10-29' }];
    const calA = buildArmCompetitionCalendar({ events: one, fromIso: '2026-10-01', priority: 'A' });
    const calC = buildArmCompetitionCalendar({ events: one, fromIso: '2026-10-01', priority: 'C' });
    expect(calA.events[0].days).toBe(28);
    expect(calA.events[0].weeks).toBe(4);
    expect(calA.events[0].phase).toBe('taper');
    expect(calC.events[0].phase).toBe('strength');
  });

  it('не-массив events → пустой календарь + предупреждение; явный пустой массив без предупреждений об отбросе', () => {
    const garbage = buildArmCompetitionCalendar({ events: 'oops', fromIso: '2026-10-01' });
    expect(garbage.events).toEqual([]);
    expect(garbage.warnings.join(' ')).toMatch(/не является массивом/);
    const empty = buildArmCompetitionCalendar({ events: [], fromIso: '2026-10-01' });
    expect(empty.events).toEqual([]);
    expect(empty.warnings).toEqual([]);
  });
});

describe('ARM calendar: evaluateArmEventEntry (WAF 2026 eligibility без дублирования правил)', () => {
  const ageCases: Array<[number, string, string]> = [
    [14, 'sub-junior-15-male', 'sub_junior_15'],
    [15, 'sub-junior-15-male', 'sub_junior_15'],
    [16, 'junior-18-male', 'junior_18'],
    [18, 'junior-18-male', 'junior_18'],
    [19, 'youth-23-male', 'youth_23'],
    [23, 'youth-23-male', 'youth_23'],
    [24, 'senior-male', 'senior'],
    [30, 'senior-male', 'senior'],
    [39, 'senior-male', 'senior'],
    [40, 'masters-40-49-male', 'masters_40_49'],
    [49, 'masters-40-49-male', 'masters_40_49'],
    [50, 'grand-masters-50-59-male', 'grand_masters_50_59'],
    [59, 'grand-masters-50-59-male', 'grand_masters_50_59'],
    [60, 'senior-grand-masters-60-69-male', 'senior_grand_masters_60_69'],
    [69, 'senior-grand-masters-60-69-male', 'senior_grand_masters_60_69'],
    [70, 'super-senior-grand-masters-70-male', 'super_senior_grand_masters_70'],
    [80, 'super-senior-grand-masters-70-male', 'super_senior_grand_masters_70'],
  ];

  it('границы возрастов 14/15/16/18/19/23/24/39/40/49/50/59/60/69/70/80 → фактические категории снапшота', () => {
    const wafRules = WAF_2026_SNAPSHOT.rules;
    if (wafRules.kind !== 'waf') throw new Error('WAF snapshot must be waf');
    const categoryIds = new Set(wafRules.categories.map((category) => category.id));
    for (const [age, expectedId, expectedAgeGroup] of ageCases) {
      const category = wafRules.categories.find((item) => item.id === expectedId);
      expect(category, `snapshot category ${expectedId}`).toBeTruthy();
      expect(category!.ageGroup).toBe(expectedAgeGroup);
      expect(categoryIds.has(expectedId)).toBe(true);

      const { result } = evaluateArmEventEntry(
        WORLDS,
        { id: `age-${age}`, sex: 'male', ageYears: age, bodyWeightKg: 70, arm: 'left' },
        weighInBefore(26, 70),
      );
      expect(result.status, `age ${age}`).toBe('eligible');
      expect(result.selectedCategory?.id, `age ${age}`).toBe(expectedId);
      expect(result.selectedCategory?.ageGroup, `age ${age}`).toBe(expectedAgeGroup);
      expect(result.weighInHoursBefore, `age ${age}`).toBe(26);
    }
  });

  it('возраст <14 → ineligible (entry_age fail), без выдуманной категории', () => {
    const { result } = evaluateArmEventEntry(
      WORLDS,
      { id: 'too-young', sex: 'male', ageYears: 13, bodyWeightKg: 70, arm: 'right' },
      weighInBefore(26, 70),
    );
    expect(result.status).toBe('ineligible');
    expect(result.selectedCategory).toBeNull();
    expect(result.checks.find((c) => c.id === 'entry_age')?.status).toBe('fail');
  });

  it('граница весовой категории: limitKg (80) → эта категория, +0.1 кг → следующая (85); >110 → открытая', () => {
    const wafRules = WAF_2026_SNAPSHOT.rules;
    if (wafRules.kind !== 'waf') throw new Error('WAF snapshot must be waf');
    const senior = wafRules.categories.find((category) => category.id === 'senior-male')!;
    const classes = senior.weightClassesBySex.male;
    const idx80 = classes.findIndex((c) => c.limitKg === 80);
    expect(idx80).toBeGreaterThanOrEqual(0);
    const class80 = classes[idx80];
    const nextClass = classes[idx80 + 1];
    expect(nextClass).toBeTruthy();

    const exact = evaluateArmEventEntry(
      WORLDS,
      { id: 'w-exact', sex: 'male', ageYears: 30, bodyWeightKg: 80, arm: 'left' },
      weighInBefore(26, 80),
    ).result;
    expect(exact.status).toBe('eligible');
    expect(exact.weightClass?.id).toBe(class80.id);
    expect(exact.weightClass?.label).toBe(class80.label);

    const over = evaluateArmEventEntry(
      WORLDS,
      { id: 'w-over', sex: 'male', ageYears: 30, bodyWeightKg: 80.1, arm: 'left' },
      weighInBefore(26, 80.1),
    ).result;
    expect(over.status).toBe('eligible');
    expect(over.weightClass?.id).toBe(nextClass.id);
    expect(over.weightClass?.label).toBe(nextClass.label);

    const openClass = classes.find((c) => c.open)!;
    const open = evaluateArmEventEntry(
      WORLDS,
      { id: 'w-open', sex: 'male', ageYears: 30, bodyWeightKg: 110.1, arm: 'left' },
      weighInBefore(26, 110.1),
    ).result;
    expect(open.status).toBe('eligible');
    expect(open.weightClass?.id).toBe(openClass.id);
    expect(open.weightClass?.open).toBe(true);
  });

  it('окно взвешивания: 24 и 30 ч проходят, 23 ч и 31 ч → fail weigh_in_window', () => {
    for (const hours of [24, 26, 30]) {
      const res = evaluateArmEventEntry(
        WORLDS,
        { id: `win-${hours}`, sex: 'male', ageYears: 30, bodyWeightKg: 70, arm: 'left' },
        weighInBefore(hours, 70),
      ).result;
      expect(res.status, `${hours}h`).toBe('eligible');
      expect(res.checks.find((c) => c.id === 'weigh_in_window')?.status, `${hours}h`).toBe('pass');
      expect(res.weighInHoursBefore, `${hours}h`).toBe(hours);
    }
    for (const hours of [23, 31]) {
      const res = evaluateArmEventEntry(
        WORLDS,
        { id: `win-${hours}`, sex: 'male', ageYears: 30, bodyWeightKg: 70, arm: 'left' },
        weighInBefore(hours, 70),
      ).result;
      expect(res.status, `${hours}h`).toBe('ineligible');
      expect(res.checks.find((c) => c.id === 'weigh_in_window')?.status, `${hours}h`).toBe('fail');
      expect(res.reasons.join(' '), `${hours}h`).toContain('24–30');
    }
  });

  it('§1.4.7: предупреждение для Masters (40+) и категории; «сверьте с организаторами» всегда', () => {
    const masters = evaluateArmEventEntry(
      WORLDS,
      { id: 'm-45', sex: 'male', ageYears: 45, bodyWeightKg: 70, arm: 'left' },
      weighInBefore(26, 70),
    );
    expect(masters.result.status).toBe('eligible');
    expect(masters.result.selectedCategory?.id).toBe('masters-40-49-male');
    expect(masters.warnings.join(' ')).toContain('1.4.7');
    expect(masters.warnings.join(' ')).toMatch(/Masters\/Senior/);
    expect(masters.warnings.join(' ')).toMatch(/организаторами/);

    const senior = evaluateArmEventEntry(
      WORLDS,
      { id: 's-30', sex: 'male', ageYears: 30, bodyWeightKg: 70, arm: 'left' },
      weighInBefore(26, 70),
    );
    expect(senior.warnings.join(' ')).not.toContain('1.4.7');
    expect(senior.warnings.join(' ')).toMatch(/организаторами/);
  });

  it('правило +1 весовой категории: снапшот и календарь согласованы', () => {
    const wafRules = WAF_2026_SNAPSHOT.rules;
    if (wafRules.kind !== 'waf') throw new Error('WAF snapshot must be waf');
    expect(wafRules.weighIn.maxWeightClassJump).toBe(1);
    const cal = buildArmCompetitionCalendar({ fromIso: '2026-10-01' });
    expect(cal.events[0].weighInRules?.maxWeightClassJump).toBe(1);
    expect(cal.events[0].weighInRules?.zeroWeightRequired).toBe(true);
  });

  it('не-WAF событие → needs_review с review-check rulebook, без выдуманных правил', () => {
    const localEvent: ArmCalendarEvent = {
      id: 'local-e',
      name: 'Локальный старт',
      kind: 'local',
      startIso: '2026-12-05',
    };
    const res = evaluateArmEventEntry(localEvent, {
      id: 'local-entry',
      sex: 'male',
      ageYears: 30,
      bodyWeightKg: 70,
      arm: 'right',
    });
    expect(res.result.status).toBe('needs_review');
    expect(res.result.selectedCategory).toBeNull();
    expect(res.result.eligibleCategories).toEqual([]);
    expect(res.result.weightClass).toBeNull();
    expect(res.result.checks.find((c) => c.id === 'rulebook')?.status).toBe('review');
    expect(res.warnings.join(' ')).toMatch(/организатор/);
  });
});

describe('ARM calendar: ICS (VTIMEZONE, VTODO взвешивания, round-trip, защита от инъекций)', () => {
  it('WAF Worlds: VTIMEZONE Asia/Kolkata +0530, DTSTART VALUE=DATE, VTODO с DUE; окно и правило +1 в тексте', () => {
    const ics = buildArmCompetitionIcs([WORLDS], { nowIso: '2026-12-26T10:00:00Z' });
    expect(
      ics.startsWith(
        'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//BodyBuildHealth//ARM Competition Calendar//RU\r\nCALSCALE:GREGORIAN\r\n',
      ),
    ).toBe(true);
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('TZID:Asia/Kolkata');
    expect(ics).toContain('TZOFFSETFROM:+0530');
    expect(ics).toContain('TZOFFSETTO:+0530');
    expect(ics).toContain('TZNAME:');
    expect(ics).toContain('END:VTIMEZONE');
    expect(ics).toContain('UID:arm-event-waf-worlds-2026@bodybuildhealth');
    expect(ics).toContain('DTSTAMP:20261226T100000Z');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261026');
    // RFC 5545: DTEND для VALUE=DATE невключительный (07.11 включительно → 08.11).
    expect(ics).toContain('DTEND;VALUE=DATE:20261108');
    expect(ics).toContain('SUMMARY:WAF World Armwrestling Championships 2026');
    expect(ics).toContain('LOCATION:Нью-Дели');
    expect(ics).toContain('BEGIN:VTODO');
    expect(ics).toContain('UID:arm-weighin-waf-worlds-2026@bodybuildhealth');
    expect(ics).toContain('DUE;TZID=Asia/Kolkata:20261025T000000');
    expect(ics).toContain('SUMMARY:Взвешивание');
    expect(ics).toContain('END:VTODO');

    const unfolded = ics.replace(/\r\n[ \t]/g, '');
    expect(unfolded).toContain('SUMMARY:Взвешивание — WAF World Armwrestling Championships 2026');
    expect(unfolded).toContain('окно 24–30 ч до старта');
    expect(unfolded).toContain('сверьте с организаторами');
    expect(unfolded).toContain('Начало окна: 2026-10-24T18:00:00');
    expect(unfolded).toContain('конец окна (DUE): 2026-10-25T00:00:00');
    expect(unfolded).toContain('+1 весовая категория выше');
    expect(unfolded).toContain('§1.4.7');
    expect(unfolded).toContain(ARM_WAF_2026_WORLDS_URL);
    expect(unfolded).toContain('Календарь справочный');
    expect(unfolded).toContain('не хардкодятся');
    // Все переводы строк — только CRLF-разделители.
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('date-only локальное событие: VALUE=DATE, без VTODO и без TZID; DTSTAMP по умолчанию 2026-12-26T00:00:00Z', () => {
    const local: ArmCalendarEvent = {
      id: 'local-2027',
      name: 'Локальный старт 2027',
      kind: 'local',
      startIso: '2027-03-15',
      location: 'Москва',
    };
    const ics = buildArmCompetitionIcs([local]);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270315');
    expect(ics).toContain('DTSTAMP:20261226T000000Z');
    expect(ics).not.toContain('BEGIN:VTODO');
    expect(ics).not.toContain('BEGIN:VTIMEZONE');
    expect(ics).not.toContain('TZID=Asia/Kolkata');
  });

  it('datetime с timezone+offset: DTSTART;TZID=..., VTODO DUE;TZID=... в окне', () => {
    const wafDt: ArmCalendarEvent = {
      id: 'waf-dt',
      name: 'WAF Continental DT',
      kind: 'waf_continental',
      startIso: '2026-10-26T12:00:00',
      timezone: 'Asia/Kolkata',
      timezoneOffsetMinutes: 330,
    };
    const ics = buildArmCompetitionIcs([wafDt]);
    expect(ics).toContain('DTSTART;TZID=Asia/Kolkata:20261026T120000');
    expect(ics).toContain('DUE;TZID=Asia/Kolkata:20261025T120000');
    const unfolded = ics.replace(/\r\n[ \t]/g, '');
    expect(unfolded).toContain('Начало окна: 2026-10-25T06:00:00');
    expect(unfolded).not.toMatch(/DTSTART[^:]*:\d{8}T\d{6}Z/);
  });

  it('round-trip parse(build(events)) сохраняет id/name/start/конец/location/пояс/kind/todoCount', () => {
    const localDateOnly: ArmCalendarEvent = {
      id: 'local-2027',
      name: 'Локальный старт 2027',
      kind: 'local',
      startIso: '2027-03-15',
      location: 'Москва',
    };
    const localZoned: ArmCalendarEvent = {
      id: 'local-tz',
      name: 'Локальный с поясом',
      kind: 'armlifting',
      startIso: '2026-12-05T10:30:00',
      endIso: '2026-12-06T18:00:00',
      location: 'Казань',
      timezone: 'Europe/Moscow',
      timezoneOffsetMinutes: 180,
      official: false,
      priority: 'B',
      sourceUrl: 'https://example.com/arm/2026',
    };
    const source = [WORLDS, localDateOnly, localZoned];
    const ics = buildArmCompetitionIcs(source, { nowIso: '2026-10-01T09:00:00Z' });
    const parsed = parseArmCompetitionIcs(ics);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.todoCount).toBe(1);
    expect(parsed.events).toHaveLength(3);
    expect(parsed.events.map((e) => e.id)).toEqual(['waf-worlds-2026', 'local-2027', 'local-tz']);

    expect(parsed.events[0]).toMatchObject({
      id: 'waf-worlds-2026',
      name: WORLDS.name,
      kind: 'waf_worlds',
      startIso: '2026-10-26',
      endIso: '2026-11-07',
      location: 'Нью-Дели',
      timezone: 'Asia/Kolkata',
      timezoneOffsetMinutes: 330,
      official: true,
      priority: 'A',
      sourceUrl: ARM_WAF_2026_WORLDS_URL,
    });
    expect(parsed.events[1]).toMatchObject({
      id: 'local-2027',
      name: 'Локальный старт 2027',
      kind: 'local',
      startIso: '2027-03-15',
      location: 'Москва',
    });
    expect(parsed.events[1].endIso).toBeUndefined();
    expect(parsed.events[2]).toMatchObject({
      id: 'local-tz',
      name: 'Локальный с поясом',
      kind: 'armlifting',
      startIso: '2026-12-05T10:30:00',
      endIso: '2026-12-06T18:00:00',
      location: 'Казань',
      timezone: 'Europe/Moscow',
      timezoneOffsetMinutes: 180,
      official: false,
      priority: 'B',
      sourceUrl: 'https://example.com/arm/2026',
    });
  });

  it('CRLF-инъекция в id/name/location/notes не добавляет VEVENT/VTODO; парсинг возвращает 1 событие', () => {
    const evil: ArmCalendarEvent = {
      id: 'evil\r\nBEGIN:VEVENT',
      name: 'Evil\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:Hacked',
      kind: 'waf_worlds',
      startIso: '2026-12-05T10:00:00',
      location: 'Зал\r\nBEGIN:VTODO',
      notes: 'строка 1\r\nEND:VEVENT\r\nстрока 2\nBEGIN:VTODO',
      timezone: 'Asia/Kolkata',
      timezoneOffsetMinutes: 330,
    };
    const ics = buildArmCompetitionIcs([evil]);
    const lines = ics.split('\r\n');
    expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(lines.filter((line) => line === 'END:VEVENT')).toHaveLength(1);
    expect(lines.filter((line) => line === 'BEGIN:VTODO')).toHaveLength(1);
    expect(lines.filter((line) => line === 'END:VTODO')).toHaveLength(1);
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
    const parsed = parseArmCompetitionIcs(ics);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.todoCount).toBe(1);
    expect(parsed.events[0].name).not.toContain('\n');
    expect(parsed.events[0].name).not.toContain('\r');
    expect(parsed.events[0].id).not.toContain('\n');
  });

  it('parse устойчив к мусору/пустому вводу; кап 100 событий и 200k символов дают предупреждения', () => {
    expect(parseArmCompetitionIcs('')).toEqual({ events: [], todoCount: 0, warnings: [] });
    const junk = parseArmCompetitionIcs('garbage\r\nnot-ics\nBEGIN:VEVENT\r\nEND:VEVENT');
    expect(junk.events).toEqual([]);
    expect(junk.todoCount).toBe(0);

    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN'];
    for (let i = 0; i < 105; i += 1) {
      const day = String((i % 28) + 1).padStart(2, '0');
      lines.push(
        'BEGIN:VEVENT',
        `UID:arm-event-e${i}@bodybuildhealth`,
        `DTSTART;VALUE=DATE:202612${day}`,
        `SUMMARY:Event ${i}`,
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');
    const huge = parseArmCompetitionIcs(lines.join('\r\n'));
    expect(huge.events).toHaveLength(100);
    expect(huge.events[0].id).toBe('e0');
    expect(huge.events[99].id).toBe('e99');
    expect(huge.warnings.join(' ')).toContain('100');

    const oversized = parseArmCompetitionIcs('x'.repeat(200_001));
    expect(oversized.events).toEqual([]);
    expect(oversized.warnings.join(' ')).toContain('200000');
  });
});

describe('окно взвешивания: явный Z/offset без timezoneOffsetMinutes события (P1-3 review)', () => {
  it('не приписывает пояс события к UTC-настенному времени и корректно считает при заданном offset', () => {
    const ev: ArmCalendarEvent = {
      id: 'tz-z',
      name: 'TZ Z',
      kind: 'waf_worlds',
      startIso: '2026-10-26T06:30:00Z',
      timezone: 'Asia/Kolkata',
    };
    const w = weighInWindowForEvent(ev);
    expect(w).not.toBeNull();
    expect(w!.note).toMatch(/UTC/);
    expect(w!.note).toMatch(/не применён|не указан/i);
    expect(w!.earliestIso).toBe('2026-10-25T00:30:00');
    expect(w!.latestIso).toBe('2026-10-25T06:30:00');
    const withOffset = weighInWindowForEvent({ ...ev, timezoneOffsetMinutes: 330 });
    expect(withOffset!.earliestIso).toBe('2026-10-25T06:00:00');
    expect(withOffset!.latestIso).toBe('2026-10-25T12:00:00');
    expect(withOffset!.note).toMatch(/Asia\/Kolkata/);
    expect(withOffset!.note).not.toMatch(/не применён/);
  });
});
