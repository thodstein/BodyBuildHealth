/**
 * planner-export-wave21.test.ts — длительность тайм-блока (durationMin) в
 * экспорте/импорте планёра:
 *  • экспорт: `DURATION:PT<durationMin>M` для задач со временем (5..720),
 *    иначе прежний PT30M; всё-время-дня без DURATION; CRLF/складывание;
 *  • импорт: стандартный `DURATION` (PT90M, PT1H30M, P0DT2H, PT300S…), разница
 *    `DTEND − DTSTART` для локального времени/Z/смещения/TZID и смешанных
 *    floating/absolute пар, приоритет DURATION, диапазон 5..720, всё-время-дня
 *    игнорирует длительность;
 *  • round-trip JSON и ICS сохраняет durationMin; отпечаток слияния различает
 *    длительность и не считает дубликатом повторный импорт своего ICS.
 */
import { describe, it, expect } from 'vitest';
import { icsUnfold } from '../../../../engines/ics-format';
import {
  addCoachTask,
  emptyCoachPlanner,
  type CoachPlannerStore,
  type CoachTask,
} from '../../../../engines/coach/coach-planner.engine';
import {
  buildPlannerExportJson,
  buildPlannerIcs,
  mergePlannerImport,
  parsePlannerIcs,
  parsePlannerImport,
} from '../planner-export';

const NOW = '2026-12-01T10:00:00.000Z';
const STAMP = new Date('2026-12-17T10:00:00Z');

const addTask = (store: CoachPlannerStore, id: string, input: Parameters<typeof addCoachTask>[1]): CoachPlannerStore =>
  addCoachTask(store, input, { id, now: NOW }).store;

const icsCalendar = (events: string[]): string =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//Wave21//RU', ...events, 'END:VCALENDAR'].join('\r\n') + '\r\n';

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

/** Один внешний VEVENT с фиксированными UID/SUMMARY и переданными свойствами. */
const parseOne = (lines: string[]): CoachTask => {
  const res = parsePlannerIcs(icsCalendar([vevent(['UID:planner-t1@bodybuildhealth', 'SUMMARY:Задача', ...lines])]));
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error(res.error);
  expect(res.items).toHaveLength(1);
  return res.items[0];
};

/** Сырая задача в обход нормализации движка (для невалидных durationMin/all-day). */
const rawTask = (overrides: Partial<CoachTask> = {}): CoachTask => ({
  id: 'raw',
  title: 'Сырая задача',
  date: '2026-12-20',
  time: '18:00',
  athleteId: null,
  done: false,
  note: '',
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const rawStore = (task: CoachTask): CoachPlannerStore => ({ version: 1, items: [task] });

describe('planner-export W21: экспорт durationMin', () => {
  it('45/90/720 → DURATION:PT…M; без длительности → PT30M; all-day без DURATION и без новых X-BBH', () => {
    let s = emptyCoachPlanner();
    s = addTask(s, 'd45', { title: '45 минут', date: '2026-12-20', time: '18:00', durationMin: 45 });
    s = addTask(s, 'd90', { title: '90 минут', date: '2026-12-20', time: '19:00', durationMin: 90 });
    s = addTask(s, 'd720', { title: '12 часов', date: '2026-12-20', time: '08:00', durationMin: 720 });
    s = addTask(s, 'absent', { title: 'Без длительности', date: '2026-12-20', time: '10:00' });
    s = addTask(s, 'allday', { title: 'Весь день', date: '2026-12-21', durationMin: 45 });
    const raw = buildPlannerIcs(s, STAMP);
    const text = icsUnfold(raw);

    expect(raw.endsWith('\r\n')).toBe(true);
    expect(raw.replace(/\r\n/g, '')).not.toContain('\n');

    const b45 = blockOf(raw, 'UID:planner-d45@bodybuildhealth');
    expect(b45).toContain('DTSTART:20261220T180000');
    expect(b45).toContain('DURATION:PT45M');
    expect(b45).not.toContain('DURATION:PT30M');
    expect(b45.match(/DURATION:/g) ?? []).toHaveLength(1);

    const b90 = blockOf(raw, 'UID:planner-d90@bodybuildhealth');
    expect(b90).toContain('DURATION:PT90M');
    expect(blockOf(raw, 'UID:planner-d720@bodybuildhealth')).toContain('DURATION:PT720M');
    expect(blockOf(raw, 'UID:planner-absent@bodybuildhealth')).toContain('DURATION:PT30M');

    const allDay = blockOf(raw, 'UID:planner-allday@bodybuildhealth');
    expect(allDay).toContain('DTSTART;VALUE=DATE:20261221');
    expect(allDay).toContain('DTEND;VALUE=DATE:20261222');
    expect(allDay).not.toContain('DURATION');
    // Длительность стандартная (DURATION), новых X-BBH-свойств не добавляем.
    expect(text).not.toContain('X-BBH-DURATION');
  });

  it('невалидная/дробная/вне диапазона durationMin в сыром сторе → прежний PT30M; границы 5 и 720', () => {
    for (const bad of [0, 4, 721, 30.5, -45]) {
      const raw = buildPlannerIcs(rawStore(rawTask({ durationMin: bad })), STAMP);
      const block = blockOf(raw, 'UID:planner-raw@bodybuildhealth');
      expect(block, String(bad)).toContain('DURATION:PT30M');
      expect(block.match(/DURATION:/g) ?? [], String(bad)).toHaveLength(1);
    }
    for (const edge of [5, 720]) {
      const raw = buildPlannerIcs(rawStore(rawTask({ durationMin: edge })), STAMP);
      expect(blockOf(raw, 'UID:planner-raw@bodybuildhealth')).toContain(`DURATION:PT${edge}M`);
    }
    // All-day задача в сыром сторе с durationMin всё равно без DURATION.
    const allDay = buildPlannerIcs(rawStore(rawTask({ id: 'raw-day', time: null, durationMin: 45 })), STAMP);
    expect(blockOf(allDay, 'UID:planner-raw-day@bodybuildhealth')).not.toContain('DURATION');
  });

  it('длинный заголовок по-прежнему складывается по 75 октетов, CRLF и DURATION не ломаются', () => {
    const s = addTask(emptyCoachPlanner(), 'long', {
      title: 'Очень длинный заголовок задачи '.repeat(6),
      date: '2026-12-20',
      time: '18:00',
      durationMin: 45,
      note: 'заметка '.repeat(30),
    });
    const raw = buildPlannerIcs(s, STAMP);
    const encoder = new TextEncoder();
    const physical = raw.split('\r\n').filter((line) => line.length > 0);
    expect(physical.every((line) => encoder.encode(line).length <= 75)).toBe(true);
    expect(raw).toContain('\r\n ');
    expect(raw.endsWith('\r\n')).toBe(true);
    expect(raw.replace(/\r\n/g, '')).not.toContain('\n');
    expect(icsUnfold(raw)).toContain('DURATION:PT45M');
  });
});

describe('planner-export W21: импорт DURATION', () => {
  it('PT90M/PT1H30M/PT2H/PT300S/P0DT1H30M/PT12H → целые минуты 5..720', () => {
    const accepted: Array<[string, number]> = [
      ['PT5M', 5],
      ['PT45M', 45],
      ['PT90M', 90],
      ['PT1H30M', 90],
      ['PT2H', 120],
      ['PT12H', 720],
      ['PT720M', 720],
      ['PT300S', 5],
      ['P0DT1H30M', 90],
      ['+PT45M', 45],
    ];
    for (const [duration, expected] of accepted) {
      const task = parseOne(['DTSTART:20261218T183000', `DURATION:${duration}`]);
      expect(task.durationMin, duration).toBe(expected);
      expect(task, duration).toMatchObject({ date: '2026-12-18', time: '18:30', title: 'Задача' });
    }
  });

  it('битые, нецелые и вне диапазона DURATION игнорируются (durationMin отсутствует)', () => {
    const rejected = [
      'PT0M',
      'PT4M',
      'PT721M',
      'PT5M30S',
      'PT30S',
      'PT13H',
      'P1D',
      'P1DT2H',
      'P2W',
      'P1DT',
      'PT',
      'P',
      '-PT30M',
      '1H30M',
      'PT-5M',
      'PT1,5H',
    ];
    for (const duration of rejected) {
      const task = parseOne(['DTSTART:20261218T183000', `DURATION:${duration}`]);
      expect(task.durationMin, duration).toBeUndefined();
      expect('durationMin' in task, duration).toBe(false);
    }
  });

  it('без DURATION/DTEND и с DURATION внутри VALARM длительность не задаётся', () => {
    const plain = parseOne(['DTSTART:20261218T183000']);
    expect('durationMin' in plain).toBe(false);

    const res = parsePlannerIcs(
      icsCalendar([
        vevent([
          'UID:planner-alarm-dur@bodybuildhealth',
          'DTSTART:20261218T183000',
          'SUMMARY:С будильником',
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          'DESCRIPTION:Напоминание',
          'TRIGGER:-PT15M',
          'DURATION:PT5M',
          'END:VALARM',
        ]),
      ]),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.items[0].durationMin).toBeUndefined();
    expect('durationMin' in res.items[0]).toBe(false);
  });

  it('всё-время-дня игнорирует и DURATION, и многодневный DTEND', () => {
    const withDuration = parseOne(['DTSTART;VALUE=DATE:20261218', 'DURATION:PT45M']);
    expect(withDuration.time).toBeNull();
    expect('durationMin' in withDuration).toBe(false);

    const withDtend = parseOne(['DTSTART;VALUE=DATE:20261218', 'DTEND;VALUE=DATE:20261221']);
    expect(withDtend.time).toBeNull();
    expect('durationMin' in withDtend).toBe(false);
  });
});

describe('planner-export W21: импорт DTEND', () => {
  it('60/90 минут, через полночь, границы 5/720, Z/смещение/TZID — по разнице моментов', () => {
    const ics = icsCalendar([
      vevent([
        'UID:planner-local60@bodybuildhealth',
        'DTSTART:20261218T183000',
        'DTEND:20261218T193000',
        'SUMMARY:Локально 60',
      ]),
      vevent([
        'UID:planner-local90@bodybuildhealth',
        'DTSTART:20261218T183000',
        'DTEND:20261218T200000',
        'SUMMARY:Локально 90',
      ]),
      vevent([
        'UID:planner-midnight@bodybuildhealth',
        'DTSTART:20261218T233000',
        'DTEND:20261219T003000',
        'SUMMARY:Через полночь',
      ]),
      vevent([
        'UID:planner-min@bodybuildhealth',
        'DTSTART:20261218T183000',
        'DTEND:20261218T183500',
        'SUMMARY:Минимум',
      ]),
      vevent([
        'UID:planner-max@bodybuildhealth',
        'DTSTART:20261218T080000',
        'DTEND:20261218T200000',
        'SUMMARY:Максимум',
      ]),
      vevent(['UID:planner-z@bodybuildhealth', 'DTSTART:20261218T183000Z', 'DTEND:20261218T200000Z', 'SUMMARY:UTC']),
      vevent([
        'UID:planner-offset@bodybuildhealth',
        'DTSTART:20261218T183000+0300',
        'DTEND:20261218T200000+0300',
        'SUMMARY:Смещение',
      ]),
      vevent([
        'UID:planner-mixed@bodybuildhealth',
        'DTSTART:20261218T183000+0300',
        'DTEND:20261218T170000Z',
        'SUMMARY:Смешанное',
      ]),
      vevent([
        'UID:planner-tzid@bodybuildhealth',
        'DTSTART;TZID=Europe/Moscow:20261218T183000',
        'DTEND;TZID=Europe/Moscow:20261218T200000',
        'SUMMARY:Пояс',
      ]),
    ]);
    const res = parsePlannerIcs(ics);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.skipped).toBe(0);
    expect(res.items).toHaveLength(9);
    const byId = Object.fromEntries(res.items.map((t) => [t.id, t]));
    expect(byId.local60).toMatchObject({ date: '2026-12-18', time: '18:30', durationMin: 60 });
    expect(byId.local90.durationMin).toBe(90);
    expect(byId.midnight.durationMin).toBe(60);
    expect(byId.min.durationMin).toBe(5);
    expect(byId.max.durationMin).toBe(720);
    expect(byId.z.durationMin).toBe(90);
    expect(byId.offset.durationMin).toBe(90);
    expect(byId.mixed.durationMin).toBe(90);
    expect(byId.tzid.durationMin).toBe(90);
  });

  it('нулевая/отрицательная разница, дробные минуты, 4/721 мин и DATE-конец игнорируются', () => {
    const cases: Array<[string, string, string]> = [
      ['нулевая', '20261218T183000', '20261218T183000'],
      ['отрицательная', '20261218T190000', '20261218T183000'],
      ['меньше 5 минут', '20261218T183000', '20261218T183400'],
      ['больше 720 минут', '20261218T080000', '20261218T200100'],
      ['дробные минуты', '20261218T183000', '20261218T183530'],
    ];
    for (const [label, start, end] of cases) {
      const task = parseOne([`DTSTART:${start}`, `DTEND:${end}`]);
      expect(task.durationMin, label).toBeUndefined();
      expect('durationMin' in task, label).toBe(false);
    }
    const dateEnd = parseOne(['DTSTART:20261218T183000', 'DTEND;VALUE=DATE:20261219']);
    expect('durationMin' in dateEnd).toBe(false);
  });

  it('смешанная пара floating/absolute: настенное время разрешается через локальный пояс устройства', () => {
    const localMs = (y: number, mo: number, d: number, h: number, mi: number, s = 0): number =>
      new Date(y, mo - 1, d, h, mi, s).getTime();
    const expectedMinutes = (startMs: number, endMs: number): number | undefined => {
      const diffMs = endMs - startMs;
      if (diffMs <= 0 || diffMs % 60_000 !== 0) return undefined;
      const minutes = diffMs / 60_000;
      return Number.isInteger(minutes) && minutes >= 5 && minutes <= 720 ? minutes : undefined;
    };

    // Плавающий DTSTART 18:30 + UTC DTEND 20:00Z: в UTC+10 это 690 минут
    // (18:30 локально = 08:30Z → 20:00Z), а не 90 минут псевдо-UTC разницы.
    const startLocalMs = localMs(2026, 12, 18, 18, 30, 0);
    const endZMs = Date.UTC(2026, 11, 18, 20, 0, 0);
    const expectedFloatingStart = expectedMinutes(startLocalMs, endZMs);
    const floatingStart = parseOne(['DTSTART:20261218T183000', 'DTEND:20261218T200000Z']);
    expect(floatingStart).toMatchObject({ date: '2026-12-18', time: '18:30' });
    expect(floatingStart.durationMin).toBe(expectedFloatingStart);

    // Неизвестный TZID читается как плавающее время — та же локальная привязка.
    const unknownTz = parseOne(['DTSTART;TZID=Mars/Olympus:20261218T183000', 'DTEND:20261218T200000Z']);
    expect(unknownTz).toMatchObject({ date: '2026-12-18', time: '18:30', durationMin: expectedFloatingStart });

    // Абсолютный UTC DTSTART + плавающий DTEND 10:00 (локальное время устройства).
    const startZMs = Date.UTC(2026, 11, 18, 2, 0, 0);
    const endLocalMs = localMs(2026, 12, 18, 10, 0, 0);
    const expectedFloatingEnd = expectedMinutes(startZMs, endLocalMs);
    const floatingEnd = parseOne(['DTSTART:20261218T020000Z', 'DTEND:20261218T100000']);
    expect(floatingEnd.durationMin).toBe(expectedFloatingEnd);

    // Секунды плавающего времени входят в локальное разрешение: 18:30:30 → 20:00Z
    // даёт нецелые минуты и отбрасывается.
    const startWithSecondsMs = localMs(2026, 12, 18, 18, 30, 30);
    const expectedWithSeconds = expectedMinutes(startWithSecondsMs, endZMs);
    const withSeconds = parseOne(['DTSTART:20261218T183030', 'DTEND:20261218T200000Z']);
    expect(withSeconds.durationMin).toBe(expectedWithSeconds);
  });

  it('DURATION приоритетнее DTEND; невалидный DURATION → фолбэк на DTEND', () => {
    const both = parseOne([
      'DTSTART:20261218T183000',
      'DURATION:PT45M',
      'DTEND:20261218T200000',
      'SUMMARY:Оба свойства',
    ]);
    expect(both.durationMin).toBe(45);

    for (const badDuration of ['PT900M', 'PT5M30S']) {
      const fallback = parseOne(['DTSTART:20261218T183000', `DURATION:${badDuration}`, 'DTEND:20261218T193000']);
      expect(fallback.durationMin, badDuration).toBe(60);
    }
  });
});

describe('planner-export W21: round-trip и слияние', () => {
  it('round-trip JSON: durationMin сохраняется; битые и all-day отбрасываются движком', () => {
    let s = emptyCoachPlanner();
    s = addTask(s, 'json45', { title: '45', date: '2026-12-20', time: '18:00', durationMin: 45 });
    s = addTask(s, 'json90', { title: '90', date: '2026-12-20', time: '19:00', durationMin: 90 });
    s = addTask(s, 'jsonAbsent', { title: 'Без', date: '2026-12-20', time: '10:00' });
    s = addTask(s, 'jsonDay', { title: 'День', date: '2026-12-21' });
    const exported = buildPlannerExportJson(s, STAMP);
    expect(exported).toContain('"durationMin": 45');
    const parsed = parsePlannerImport(exported);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const byId = Object.fromEntries(parsed.items.map((t) => [t.id, t]));
    expect(byId.json45.durationMin).toBe(45);
    expect(byId.json90.durationMin).toBe(90);
    expect('durationMin' in byId.jsonAbsent).toBe(false);
    expect('durationMin' in byId.jsonDay).toBe(false);

    const rawJson = JSON.stringify({
      version: 1,
      items: [
        { id: 'ok', title: 'Ок', date: '2026-12-20', time: '18:00', durationMin: 60 },
        { id: 'low', title: 'Мало', date: '2026-12-20', time: '18:00', durationMin: 4 },
        { id: 'high', title: 'Много', date: '2026-12-20', time: '18:00', durationMin: 721 },
        { id: 'frac', title: 'Дробь', date: '2026-12-20', time: '18:00', durationMin: 30.5 },
        { id: 'day', title: 'День', date: '2026-12-20', durationMin: 45 },
      ],
    });
    const norm = parsePlannerImport(rawJson);
    expect(norm.ok).toBe(true);
    if (!norm.ok) return;
    const normById = Object.fromEntries(norm.items.map((t) => [t.id, t]));
    expect(normById.ok.durationMin).toBe(60);
    for (const id of ['low', 'high', 'frac', 'day']) {
      expect(normById[id].durationMin, id).toBeUndefined();
      expect('durationMin' in normById[id], id).toBe(false);
    }
  });

  it('round-trip ICS: durationMin 5/45/90/720 сохраняется точно; без поля — PT30M → 30', () => {
    let s = emptyCoachPlanner();
    s = addTask(s, 'ics5', { title: '5', date: '2026-12-20', time: '18:00', durationMin: 5 });
    s = addTask(s, 'ics45', { title: '45', date: '2026-12-20', time: '18:00', durationMin: 45 });
    s = addTask(s, 'ics90', { title: '90', date: '2026-12-20', time: '18:00', durationMin: 90 });
    s = addTask(s, 'ics720', { title: '720', date: '2026-12-20', time: '18:00', durationMin: 720 });
    s = addTask(s, 'icsAbsent', { title: 'Без', date: '2026-12-20', time: '18:00' });
    s = addTask(s, 'icsDay', { title: 'День', date: '2026-12-21' });
    const raw = buildPlannerIcs(s, STAMP);
    expect(blockOf(raw, 'UID:planner-ics45@bodybuildhealth')).toContain('DURATION:PT45M');

    const res = parsePlannerIcs(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.skipped).toBe(0);
    const byId = Object.fromEntries(res.items.map((t) => [t.id, t]));
    expect(byId.ics5).toMatchObject({ time: '18:00', durationMin: 5 });
    expect(byId.ics45).toMatchObject({ time: '18:00', durationMin: 45 });
    expect(byId.ics90).toMatchObject({ time: '18:00', durationMin: 90 });
    expect(byId.ics720).toMatchObject({ time: '18:00', durationMin: 720 });
    // Свой файл без durationMin пишет исторический PT30M — он читается как 30.
    expect(byId.icsAbsent).toMatchObject({ time: '18:00', durationMin: 30 });
    expect('durationMin' in byId.icsDay).toBe(false);
  });

  it('mergePlannerImport: разная длительность — не дубликат; свой ICS без поля не плодит копию', () => {
    const current = addTask(emptyCoachPlanner(), 'cur', {
      title: 'Тренировка',
      date: '2026-12-20',
      time: '18:00',
      durationMin: 30,
    });
    const parsed45 = parsePlannerIcs(
      icsCalendar([
        vevent([
          'UID:planner-other@bodybuildhealth',
          'DTSTART:20261220T180000',
          'DURATION:PT45M',
          'SUMMARY:Тренировка',
        ]),
      ]),
    );
    expect(parsed45.ok).toBe(true);
    if (!parsed45.ok) return;
    const added = mergePlannerImport(current, parsed45.items);
    expect(added.added).toBe(1);
    expect(added.duplicates).toBe(0);
    expect(added.store.items.map((t) => t.durationMin).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([30, 45]);

    const parsed30 = parsePlannerIcs(
      icsCalendar([
        vevent([
          'UID:planner-other2@bodybuildhealth',
          'DTSTART:20261220T180000',
          'DURATION:PT30M',
          'SUMMARY:Тренировка',
        ]),
      ]),
    );
    expect(parsed30.ok).toBe(true);
    if (!parsed30.ok) return;
    const dup = mergePlannerImport(current, parsed30.items);
    expect(dup.added).toBe(0);
    expect(dup.duplicates).toBe(1);

    // Старая задача без durationMin экспортируется как PT30M; повторный импорт
    // своего ICS — дубликат (отсутствие поля эквивалентно дефолтным 30 минутам).
    const legacy = addTask(emptyCoachPlanner(), 'legacy', {
      title: 'Легаси',
      date: '2026-12-20',
      time: '09:00',
    });
    const reimport = parsePlannerIcs(buildPlannerIcs(legacy, STAMP));
    expect(reimport.ok).toBe(true);
    if (!reimport.ok) return;
    expect(reimport.items[0].durationMin).toBe(30);
    const idem = mergePlannerImport(legacy, reimport.items);
    expect(idem.added).toBe(0);
    expect(idem.duplicates).toBe(1);
    expect('durationMin' in idem.store.items[0]).toBe(false);

    // А задача с явной длительностью 45 — уже другое содержимое.
    const changedStore = addTask(emptyCoachPlanner(), 'legacy45', {
      title: 'Легаси',
      date: '2026-12-20',
      time: '09:00',
      durationMin: 45,
    });
    const changed = parsePlannerIcs(buildPlannerIcs(changedStore, STAMP));
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    const addChanged = mergePlannerImport(legacy, changed.items);
    expect(addChanged.added).toBe(1);
    expect(addChanged.duplicates).toBe(0);
  });
});
