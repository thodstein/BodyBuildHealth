/**
 * planner-export-wave20.test.ts — ICS-точность экспорта/импорта планёра:
 * CATEGORIES ↔ теги (приоритет X-BBH-TAGS), складывание/CRLF, экранированные
 * запятые, VALARM/DTEND/DURATION/STATUS внешних событий, обратимые UID со
 * спецсимволами и коллизиями, согласованность напоминаний и слияние.
 */
import { describe, it, expect } from 'vitest';
import { icsEscape, icsFoldLine, icsUnfold } from '../../../../engines/ics-format';
import {
  addCoachTask,
  emptyCoachPlanner,
  type CoachPlannerStore,
} from '../../../../engines/coach/coach-planner.engine';
import { buildPlannerIcs, mergePlannerImport, parsePlannerIcs, parsePlannerImport } from '../planner-export';

const NOW = '2026-12-01T10:00:00.000Z';
const STAMP = new Date('2026-12-17T10:00:00Z');

const addTask = (store: CoachPlannerStore, id: string, input: Parameters<typeof addCoachTask>[1]): CoachPlannerStore =>
  addCoachTask(store, input, { id, now: NOW }).store;

const icsCalendar = (events: string[]): string =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//Wave20//RU', ...events, 'END:VCALENDAR'].join('\r\n') + '\r\n';

const vevent = (lines: string[]): string => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');

const eventBlocks = (ics: string): string[] =>
  icsUnfold(ics)
    .split('BEGIN:VEVENT')
    .slice(1)
    .map((block) => block.split('END:VEVENT')[0]);

const blockOf = (ics: string, marker: string): string => {
  const block = eventBlocks(ics).find((b) => b.includes(marker));
  if (!block) throw new Error(`VEVENT не найден: ${marker}`);
  return block;
};

const encoder = new TextEncoder();
const utf8Len = (line: string): number => encoder.encode(line).length;

describe('planner-export W20: CATEGORIES и теги', () => {
  it('экспорт: CATEGORIES экранирует запятые/точку с запятой/слеш; без тегов строки нет', () => {
    let s = emptyCoachPlanner();
    s = addTask(s, 'tags', {
      title: 'С тегами',
      date: '2026-12-18',
      tags: ['зал, силовой', 'сила; спина', 'путь\\назад'],
    });
    s = addTask(s, 'plain', { title: 'Без тегов', date: '2026-12-18' });
    const raw = buildPlannerIcs(s, STAMP);
    const tagsBlock = blockOf(raw, 'UID:planner-tags@bodybuildhealth');
    const plainBlock = blockOf(raw, 'UID:planner-plain@bodybuildhealth');

    expect(tagsBlock).toContain('X-BBH-TAGS:');
    expect(tagsBlock).toContain('CATEGORIES:зал\\, силовой,сила\\; спина,путь\\\\назад');
    expect(plainBlock).not.toContain('CATEGORIES');
    expect(plainBlock).not.toContain('X-BBH-TAGS');
    // CRLF, без одиночных LF.
    expect(raw.endsWith('\r\n')).toBe(true);
    expect(raw.replace(/\r\n/g, '')).not.toContain('\n');

    const parsed = parsePlannerIcs(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const byId = Object.fromEntries(parsed.items.map((t) => [t.id, t]));
    expect(byId.tags.tags).toEqual(['зал, силовой', 'сила; спина', 'путь\\назад']);
    expect(byId.plain.tags).toBeUndefined();
  });

  it('длинные CATEGORIES складываются по 75 октетов UTF-8 (CRLF+пробел) и читаются после разворота', () => {
    const longTags = [
      'оченьдлинныйтег01',
      'оченьдлинныйтег02',
      'оченьдлинныйтег03',
      'оченьдлинныйтег04',
      'оченьдлинныйтег05',
      'оченьдлинныйтег06',
      'оченьдлинныйтег07',
      'оченьдлинныйтег08',
      'оченьдлинныйтег09',
      'оченьдлинныйтег10',
    ];
    const s = addTask(emptyCoachPlanner(), 'long-tags', {
      title: 'Длинные теги',
      date: '2026-12-18',
      tags: longTags,
    });
    const raw = buildPlannerIcs(s, STAMP);
    const physical = raw.split('\r\n').filter((line) => line.length > 0);
    expect(physical.every((line) => utf8Len(line) <= 75)).toBe(true);
    const catIndex = physical.findIndex((line) => line.startsWith('CATEGORIES:'));
    expect(catIndex).toBeGreaterThanOrEqual(0);
    expect(physical[catIndex + 1]?.startsWith(' ')).toBe(true);
    expect(raw).toContain('\r\n ');

    // Свой файл: точный JSON из X-BBH-TAGS.
    const own = parsePlannerIcs(raw);
    expect(own.ok).toBe(true);
    if (!own.ok) return;
    expect(own.items[0].tags).toEqual(longTags);

    // Внешний файл: та же длинная строка, сложенная CRLF, но без X-BBH-*.
    const foldedCategories = icsFoldLine(`CATEGORIES:${longTags.map((t) => icsEscape(t)).join(',')}`);
    const external = icsCalendar([
      vevent([
        'UID:planner-long-tags@bodybuildhealth',
        'DTSTART;VALUE=DATE:20261218',
        'SUMMARY:Длинные теги',
        foldedCategories,
      ]),
    ]);
    expect(external).toContain('\r\n ');
    const ext = parsePlannerIcs(external);
    expect(ext.ok).toBe(true);
    if (!ext.ok) return;
    expect(ext.items[0].tags).toEqual(longTags);
  });

  it('импорт внешнего ICS: CATEGORIES (несколько свойств, \\,, #, дубли) → нормализованные теги', () => {
    const ics = icsCalendar([
      vevent([
        'UID:planner-ext-cat@bodybuildhealth',
        'DTSTART;VALUE=DATE:20261218',
        'SUMMARY:Внешние категории',
        'CATEGORIES:зал\\, силовой, сила, СИЛА , #сила, дубль, дубль',
        'CATEGORIES:бег, утро',
      ]),
      vevent(['UID:planner-ext-plain@bodybuildhealth', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Без категорий']),
    ]);
    const res = parsePlannerImport(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const byId = Object.fromEntries(res.items.map((t) => [t.id, t]));
    expect(byId['ext-cat'].tags).toEqual(['зал, силовой', 'сила', 'дубль', 'бег', 'утро']);
    expect(byId['ext-plain'].tags).toBeUndefined();
  });

  it('свой ICS: X-BBH-TAGS приоритетнее CATEGORIES; без X-BBH-TAGS — фолбэк на CATEGORIES', () => {
    const s = addTask(emptyCoachPlanner(), 'own-tags', {
      title: 'Свои теги',
      date: '2026-12-18',
      tags: ['зал', 'сила'],
    });
    const raw = buildPlannerIcs(s, STAMP);
    expect(raw).toContain('CATEGORIES:зал,сила');
    const edited = raw.replace('CATEGORIES:зал,сила', 'CATEGORIES:чужие,теги');
    expect(edited).toContain('CATEGORIES:чужие,теги');

    const own = parsePlannerIcs(edited);
    expect(own.ok).toBe(true);
    if (!own.ok) return;
    expect(own.items[0].tags).toEqual(['зал', 'сила']);

    const withoutX = edited.replace(/\r\nX-BBH-TAGS:[^\r\n]*/, '');
    expect(withoutX).not.toContain('X-BBH-TAGS');
    const fallback = parsePlannerIcs(withoutX);
    expect(fallback.ok).toBe(true);
    if (!fallback.ok) return;
    expect(fallback.items[0].tags).toEqual(['чужие', 'теги']);
  });
});

describe('planner-export W20: внешние свойства импорта', () => {
  it('DTEND и DURATION принимаются молча, дата/время берутся из DTSTART', () => {
    const ics = icsCalendar([
      vevent([
        'UID:planner-duration@bodybuildhealth',
        'DTSTART:20261218T183000',
        'DURATION:PT45M',
        'SUMMARY:С длительностью',
      ]),
      vevent([
        'UID:planner-dtend@bodybuildhealth',
        'DTSTART;VALUE=DATE:20261219',
        'DTEND;VALUE=DATE:20261221',
        'SUMMARY:С концом',
      ]),
    ]);
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.skipped).toBe(0);
    const byId = Object.fromEntries(res.items.map((t) => [t.id, t]));
    expect(byId.duration).toMatchObject({ date: '2026-12-18', time: '18:30', title: 'С длительностью' });
    expect(byId.dtend).toMatchObject({ date: '2026-12-19', time: null, title: 'С концом' });
  });

  it('внешний VALARM игнорируется целиком и не протекает в заметку', () => {
    const ics = icsCalendar([
      vevent([
        'UID:planner-alarm@bodybuildhealth',
        'DTSTART:20261218T183000',
        'SUMMARY:С будильником',
        'DESCRIPTION:Заметка события\\nвторая строка',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:Напоминание будильника',
        'TRIGGER:-PT15M',
        'DURATION:PT5M',
        'REPEAT:2',
        'END:VALARM',
      ]),
      vevent([
        'UID:planner-alarm-only@bodybuildhealth',
        'DTSTART;VALUE=DATE:20261219',
        'SUMMARY:Только будильник',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:Секрет будильника',
        'TRIGGER;VALUE=DATE-TIME:20261219T070000Z',
        'END:VALARM',
      ]),
    ]);
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.skipped).toBe(0);
    const byId = Object.fromEntries(res.items.map((t) => [t.id, t]));
    expect(byId.alarm.note).toBe('Заметка события\nвторая строка');
    expect(byId.alarm.note).not.toContain('будильник');
    expect(byId.alarm.reminder).toBeUndefined();
    expect(byId['alarm-only'].note).toBe('');
    expect(byId['alarm-only'].note).not.toContain('Секрет');
    expect(byId['alarm-only'].reminder).toBeUndefined();
  });

  it('STATUS:CANCELLED пропускается (skipped), CONFIRMED импортируется', () => {
    const ics = icsCalendar([
      vevent([
        'UID:planner-cancelled@bodybuildhealth',
        'DTSTART;VALUE=DATE:20261218',
        'SUMMARY:Отменённая встреча',
        'STATUS:CANCELLED',
      ]),
      vevent([
        'UID:planner-confirmed@bodybuildhealth',
        'DTSTART;VALUE=DATE:20261218',
        'SUMMARY:Активная встреча',
        'STATUS:CONFIRMED',
      ]),
    ]);
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.items.map((t) => t.id)).toEqual(['confirmed']);
    expect(res.skipped).toBe(1);

    const onlyCancelled = parsePlannerIcs(
      icsCalendar([
        vevent([
          'UID:planner-c@bodybuildhealth',
          'DTSTART;VALUE=DATE:20261218',
          'SUMMARY:Отменено',
          'STATUS:CANCELLED',
        ]),
      ]),
    );
    expect(onlyCancelled.ok).toBe(false);
    if (!onlyCancelled.ok) expect(onlyCancelled.error).toContain('корректных задач');
  });
});

describe('planner-export W20: UID', () => {
  it('id со спецсимволами кодируется обратимо (encodeURIComponent), UID стабилен', () => {
    let s = emptyCoachPlanner();
    s = addTask(s, 'a:b/c d@e', { title: 'Спецсимволы', date: '2026-12-18' });
    s = addTask(s, 'путь\\назад;1,2', { title: 'Ещё спецсимволы', date: '2026-12-18' });
    const raw = buildPlannerIcs(s, STAMP);
    const text = icsUnfold(raw);
    const expectedFirst = `planner-a_b_c_d_e-~${encodeURIComponent('a:b/c d@e')}@bodybuildhealth`;
    expect(expectedFirst).toBe('planner-a_b_c_d_e-~a%3Ab%2Fc%20d%40e@bodybuildhealth');
    expect(text).toContain(`UID:${expectedFirst}`);
    const secondSafe = 'путь\\назад;1,2'.replace(/[^A-Za-z0-9_.-]/g, '_');
    expect(text).toContain(`UID:planner-${secondSafe}-~${encodeURIComponent('путь\\назад;1,2')}@bodybuildhealth`);
    // UID не зависит от времени выгрузки.
    const uidsAt = (now: Date): string[] =>
      icsUnfold(buildPlannerIcs(s, now))
        .split('\r\n')
        .filter((line) => line.startsWith('UID:'))
        .map((line) => line.slice(4));
    expect(uidsAt(new Date('2026-12-17T10:00:00Z'))).toEqual(uidsAt(new Date('2027-01-01T00:00:00Z')));

    const parsed = parsePlannerIcs(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.items.map((t) => t.id).sort()).toEqual(['a:b/c d@e', 'путь\\назад;1,2'].sort());
    const byTitle = Object.fromEntries(parsed.items.map((t) => [t.title, t]));
    expect(byTitle['Спецсимволы']).toMatchObject({ id: 'a:b/c d@e', date: '2026-12-18' });
    expect(byTitle['Ещё спецсимволы']).toMatchObject({ id: 'путь\\назад;1,2', date: '2026-12-18' });
  });

  it('старые шаблоны UID (planner-<id>, planner-<safe>-<hash>, внешний urn:uuid) читаются', () => {
    const ics = icsCalendar([
      vevent(['UID:planner-legacy-id@bodybuildhealth', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Чистый']),
      vevent(['UID:planner-a_b-1abc2def@bodybuildhealth', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Старый хэш']),
      vevent(['UID:urn:uuid:1234', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Внешний']),
    ]);
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const byId = Object.fromEntries(res.items.map((t) => [t.id, t]));
    expect(byId['legacy-id']).toMatchObject({ title: 'Чистый' });
    expect(byId['a_b-1abc2def']).toMatchObject({ title: 'Старый хэш' });
    expect(byId['ics_1234']).toMatchObject({ title: 'Внешний' });
  });

  it('коллизии UID (санитизация/одинаковый UID) получают суффикс, длинные id не обрезаются до дубля', () => {
    const ics = icsCalendar([
      vevent(['UID:urn:uuid:same?x=1', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Первый']),
      vevent(['UID:urn:uuid:same?x=1', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Второй']),
      vevent(['UID:planner-dup@bodybuildhealth', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Дубль A']),
      vevent(['UID:planner-dup@bodybuildhealth', 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Дубль B']),
    ]);
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.items).toHaveLength(4);
    const ids = res.items.map((t) => t.id);
    expect(ids).toContain('ics_same_x_1');
    expect(ids).toContain('ics_same_x_1_2');
    expect(ids).toContain('dup');
    expect(ids).toContain('dup_2');
    expect(new Set(res.items.map((t) => t.title)).size).toBe(4);

    const longId = 'a'.repeat(80);
    const longIcs = icsCalendar([
      vevent([`UID:planner-${longId}@bodybuildhealth`, 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Длинный A']),
      vevent([`UID:planner-${longId}@bodybuildhealth`, 'DTSTART;VALUE=DATE:20261218', 'SUMMARY:Длинный B']),
    ]);
    const longRes = parsePlannerIcs(longIcs);
    expect(longRes.ok).toBe(true);
    if (!longRes.ok) return;
    expect(longRes.items).toHaveLength(2);
    expect(longRes.items[0].id).toBe(longId);
    const secondId = longRes.items[1].id;
    expect(secondId).not.toBe(longId);
    expect(secondId.length).toBeLessThanOrEqual(80);
    expect(secondId.endsWith('_2')).toBe(true);
    expect(longRes.items.map((t) => t.title).sort()).toEqual(['Длинный A', 'Длинный B']);
  });
});

describe('planner-export W20: напоминания и слияние', () => {
  it('X-BBH-REMINDER и VALARM UTC согласованы; all-day без напоминания — без VALARM', () => {
    let s = emptyCoachPlanner();
    s = addTask(s, 'timed-rem', {
      title: 'Время + напоминание',
      date: '2026-12-20',
      time: '18:30',
      reminder: '09:30',
    });
    s = addTask(s, 'timed-plain', { title: 'Время без напоминания', date: '2026-12-20', time: '12:00' });
    s = addTask(s, 'all-day-rem', {
      title: 'Весь день + напоминание',
      date: '2026-12-21',
      reminder: '07:05',
    });
    s = addTask(s, 'all-day-plain', { title: 'Весь день без напоминания', date: '2026-12-21' });
    const raw = buildPlannerIcs(s, STAMP);
    const text = icsUnfold(raw);
    const utcStampOfLocal = (localDateTime: string): string => {
      const d = new Date(localDateTime);
      const p2 = (n: number): string => String(n).padStart(2, '0');
      return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(
        d.getUTCMinutes(),
      )}${p2(d.getUTCSeconds())}Z`;
    };
    const block = (id: string): string => blockOf(raw, `UID:planner-${id}@bodybuildhealth`);

    // Таймированная задача: DTSTART/DURATION прежние, триггер — абсолютный UTC.
    expect(block('timed-rem')).toContain('DTSTART:20261220T183000');
    expect(block('timed-rem')).toContain('DURATION:PT30M');
    expect(block('timed-rem')).toContain('X-BBH-REMINDER:09:30');
    expect(block('timed-rem')).toContain(`TRIGGER;VALUE=DATE-TIME:${utcStampOfLocal('2026-12-20T09:30:00')}`);
    expect(block('timed-plain')).not.toContain('X-BBH-REMINDER');
    expect(block('timed-plain')).not.toContain('BEGIN:VALARM');

    // All-day: DTSTART/DTEND без времени; VALARM только при напоминании.
    expect(block('all-day-rem')).toContain('DTSTART;VALUE=DATE:20261221');
    expect(block('all-day-rem')).toContain('DTEND;VALUE=DATE:20261222');
    expect(block('all-day-rem')).toContain('X-BBH-REMINDER:07:05');
    expect(block('all-day-rem')).toContain(`TRIGGER;VALUE=DATE-TIME:${utcStampOfLocal('2026-12-21T07:05:00')}`);
    expect(block('all-day-plain')).not.toContain('X-BBH-REMINDER');
    expect(block('all-day-plain')).not.toContain('BEGIN:VALARM');

    expect(text.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect((text.match(/TRIGGER;VALUE=DATE-TIME:\d{8}T\d{6}Z/g) ?? []).length).toBe(2);

    const parsed = parsePlannerIcs(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const byId = Object.fromEntries(parsed.items.map((t) => [t.id, t]));
    expect(byId['timed-rem']).toMatchObject({ date: '2026-12-20', time: '18:30', reminder: '09:30' });
    expect(byId['all-day-rem']).toMatchObject({ date: '2026-12-21', time: null, reminder: '07:05' });
    expect(byId['timed-plain'].reminder).toBeUndefined();
    expect(byId['all-day-plain'].reminder).toBeUndefined();
  });

  it('mergePlannerImport: теги входят в отпечаток, импорт CATEGORIES не меняет правила слияния', () => {
    const current = addTask(emptyCoachPlanner(), 'cur', {
      title: 'Задача',
      date: '2026-12-18',
      tags: ['зал'],
    });
    const parsed = parsePlannerIcs(
      icsCalendar([
        vevent([
          'UID:planner-imported@bodybuildhealth',
          'DTSTART;VALUE=DATE:20261218',
          'SUMMARY:Задача',
          'CATEGORIES:сила',
        ]),
      ]),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // Другие теги → другое содержимое: задача добавляется, существующая не меняется.
    const res = mergePlannerImport(current, parsed.items);
    expect(res.added).toBe(1);
    expect(res.duplicates).toBe(0);
    expect(res.store.items.find((t) => t.id === 'cur')?.tags).toEqual(['зал']);
    expect(res.store.items.find((t) => t.id === 'imported')?.tags).toEqual(['сила']);

    // Тот же отпечаток с другим id — дубликат.
    const dup = parsePlannerIcs(
      icsCalendar([
        vevent([
          'UID:planner-other@bodybuildhealth',
          'DTSTART;VALUE=DATE:20261218',
          'SUMMARY:Задача',
          'CATEGORIES:сила',
        ]),
      ]),
    );
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    const again = mergePlannerImport(res.store, dup.items);
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(1);
  });
});
