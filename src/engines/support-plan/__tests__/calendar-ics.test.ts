/**
 * calendar-ics.test.ts — H11: .ics для расписания приёма и графика анализов K0–K10.
 */
import { describe, expect, it } from 'vitest';
import {
  buildIcs,
  buildLabGraphIcs,
  buildScheduleIcs,
  escapeIcsText,
  foldIcsLine,
  formatIcsUtc,
  labOffsetsForCard,
  LAB_CARD_OFFSETS_DAYS,
  parseAnchorDate,
} from '../calendar-ics';
import type { ClassLabAddon, PhaseLabCard } from '../../support-phase-labs.engine';

function physicalLines(ics: string): string[] {
  return ics.split('\r\n').filter((l) => l.length > 0);
}

describe('ICS primitives', () => {
  it('formatIcsUtc даёт YYYYMMDDTHHMMSSZ в UTC', () => {
    expect(formatIcsUtc(new Date(Date.UTC(2026, 11, 21, 8, 5, 9)))).toBe('20261221T080509Z');
  });

  it('escapeIcsText экранирует \\ ; , и переводы строк', () => {
    expect(escapeIcsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('foldIcsLine режет длинные строки по 75 октетов и продолжает с пробела', () => {
    const long = 'SUMMARY:' + 'Я'.repeat(80);
    const folded = foldIcsLine(long);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    for (const line of parts) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });

  it('parseAnchorDate читает YYYY-MM-DD как локальный календарный день', () => {
    const d = parseAnchorDate('2026-12-21');
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 21]);
    expect(d.getHours()).toBe(0);
  });
});

describe('buildScheduleIcs', () => {
  const schedule = [
    {
      timeBlock: 'morning',
      substances: [{ id: 'd3', name: 'Витамин D3', dose: '2000 МЕ', instructions: 'С завтраком, не натощак' }],
    },
    { timeBlock: 'afternoon', substances: [] },
    {
      timeBlock: 'evening',
      substances: [{ id: 'mg', name: 'Магний', dose: '400 мг', instructions: 'За 1-2 ч до сна' }],
    },
  ];

  it('создаёт ежедневные события только для непустых блоков, с RRULE и VALARM', () => {
    const res = buildScheduleIcs(schedule, {
      anchorDate: '2026-12-21',
      horizonDays: 14,
      now: new Date(Date.UTC(2026, 11, 21, 0, 0, 0)),
    });
    expect(res.eventCount).toBe(2);
    expect(res.ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(res.ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(res.ics.match(/BEGIN:VEVENT/g)?.length).toBe(2);
    expect(res.ics).toContain('RRULE:FREQ=DAILY;COUNT=14');
    expect(res.ics).toContain('BEGIN:VALARM');
    expect(res.ics).toContain('TRIGGER:-PT15M');
    expect(res.ics).not.toContain('afternoon');
    // Время блока 08:00 локальное → корректная UTC-метка
    const expectedMorning = formatIcsUtc(new Date(2026, 11, 21, 8, 0, 0));
    expect(res.ics).toContain(`DTSTART:${expectedMorning}`);
    const expectedEvening = formatIcsUtc(new Date(2026, 11, 21, 20, 0, 0));
    expect(res.ics).toContain(`DTSTART:${expectedEvening}`);
    // Экранирование запятой в instructions/названии
    expect(res.ics).toMatch(/SUMMARY:Поддержка · Утро/);
    expect(res.ics).toContain('Витамин D3');
  });

  it('пустое расписание → 0 событий, но валидный календарь', () => {
    const res = buildScheduleIcs([{ timeBlock: 'morning', substances: [] }], { anchorDate: '2026-12-21' });
    expect(res.eventCount).toBe(0);
    expect(res.ics).toContain('BEGIN:VCALENDAR');
    expect(res.ics).not.toContain('BEGIN:VEVENT');
  });

  it('калибровка времени и отключение напоминания', () => {
    const res = buildScheduleIcs(schedule, {
      anchorDate: '2026-12-21',
      times: { morning: { hour: 7, minute: 30 } },
      alarmMinutesBefore: 0,
      horizonDays: 3,
    });
    expect(res.ics).toContain(`DTSTART:${formatIcsUtc(new Date(2026, 11, 21, 7, 30, 0))}`);
    expect(res.ics).not.toContain('BEGIN:VALARM');
    expect(res.ics).toContain('RRULE:FREQ=DAILY;COUNT=3');
  });
});

describe('buildLabGraphIcs (K0–K10)', () => {
  const cards: PhaseLabCard[] = [
    {
      id: 'K0',
      title: 'До курса (исходно, 0 нед)',
      when: '0 нед — за 2–4 недели до старта',
      audience: 'all',
      groups: [{ label: 'База', items: [{ marker: 'ОАК', target: 'норма', red: 'HCT тревога' }] }],
    },
    {
      id: 'K2',
      title: 'На курсе — регулярный контроль (нед 4)',
      when: 'нед 4, затем каждые 4 недели курса',
      audience: 'all',
      groups: [{ label: 'Печень', items: [{ marker: 'АЛТ', target: '< ULN' }] }],
    },
    {
      id: 'K9',
      title: 'Преаналитика',
      when: 'перед каждой сдачей',
      audience: 'all',
      groups: [{ label: 'Правила', items: [{ marker: 'Утро, натощак' }] }],
    },
  ];
  const addons: ClassLabAddon[] = [
    {
      key: 'testosterone',
      label: 'Тестостерон (все эфиры)',
      classes: ['testosterone'],
      attachTo: ['K2'],
      items: [{ marker: 'E2 q4w + HCT q4w' }],
    },
  ];

  it('смещения карточек — из текста карточек, K8/K9 без событий', () => {
    expect(LAB_CARD_OFFSETS_DAYS.K0).toEqual([-14]);
    expect(LAB_CARD_OFFSETS_DAYS.K1).toEqual([14]);
    expect(labOffsetsForCard('K2', 90)).toEqual([28, 56, 84]);
    expect(labOffsetsForCard('K3', 365)).toEqual([56, 84, 168, 252, 336]);
    expect(labOffsetsForCard('K8')).toEqual([]);
    expect(labOffsetsForCard('K9')).toEqual([]);
    expect(labOffsetsForCard('K10', 400)).toEqual([0, 365]);
  });

  it('строит события K0/K2 с VALARM за сутки, маркерами и аддонами; K9 пропускает', () => {
    const res = buildLabGraphIcs(cards, addons, {
      anchorDate: '2026-12-21',
      horizonDays: 90,
      now: new Date(Date.UTC(2026, 11, 21, 0, 0, 0)),
    });
    // K0: 1 (-14); K2: 3 (28, 56, 84); K9: 0
    expect(res.eventCount).toBe(4);
    expect(res.dates.map((d) => `${d.cardId}:${d.dayOffset}`)).toEqual(['K0:-14', 'K2:28', 'K2:56', 'K2:84']);
    expect(res.ics).toContain(`DTSTART:${formatIcsUtc(new Date(2026, 11, 7, 9, 0, 0))}`); // 21 - 14 = 7 дек
    expect(res.ics).toContain(`DTSTART:${formatIcsUtc(new Date(2027, 0, 18, 9, 0, 0))}`); // 21 дек + 28 дн = 18 янв
    expect(res.ics).toContain('TRIGGER:-PT1440M');
    const unfolded = res.ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('ОАК');
    expect(unfolded).toContain('Тестостерон (все эфиры)');
    expect(unfolded).toContain('АЛТ');
    expect(unfolded).not.toContain('Преаналитика');
    expect(res.ics.match(/BEGIN:VEVENT/g)?.length).toBe(4);
  });

  it('все физические строки ≤ 75 октетов даже с длинными русскими описаниями', () => {
    const longCards: PhaseLabCard[] = [
      {
        ...cards[1],
        title: 'Очень длинное название карточки анализов для проверки фолдинга строк в календаре '.repeat(2),
      },
    ];
    const res = buildLabGraphIcs(longCards, [], { anchorDate: '2026-12-21', horizonDays: 30 });
    for (const line of physicalLines(res.ics)) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it('buildIcs не падает на пустом списке событий', () => {
    const ics = buildIcs([], { calendarName: 'Test, name; \\', now: new Date(Date.UTC(2026, 0, 1)) });
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('X-WR-CALNAME:Test\\, name\\; \\\\');
  });
});
