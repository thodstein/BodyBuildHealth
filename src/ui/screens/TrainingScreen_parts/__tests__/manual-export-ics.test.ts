import { describe, it, expect, vi } from 'vitest';
import { buildProgramIcs } from '../ManualExport';
import { createBlank } from '../../../../engines/user-program/program-store';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import { expandCycleWeeks } from '../../../../engines/lms/lms-to-pl';
import { getStrengthLmsCycles } from '../manual-library-sources';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

/** Развернуть RFC5545-складывание (CRLF + пробел) обратно в логическую строку. */
const unfoldIcs = (ics: string) => ics.replace(/\r\n[ \t]/g, '');

/** Физические строки файла (как их видит календарь). */
const physicalLines = (ics: string) => ics.split('\r\n');

/** Блоки VEVENT с развёрнутым складыванием — свойства занимают по одной строке. */
const events = (ics: string) =>
  unfoldIcs(ics)
    .split('BEGIN:VEVENT')
    .slice(1)
    .map((chunk) => chunk.split('END:VEVENT')[0]);

const uidsOf = (ics: string) =>
  unfoldIcs(ics)
    .split('\r\n')
    .filter((line) => line.startsWith('UID:'))
    .map((line) => line.slice('UID:'.length));

const octets = (s: string) => new TextEncoder().encode(s).length;

/** DTSTART всех событий, восстановленные как локальные даты (как в тесте startHour). */
const startsOf = (ics: string) =>
  events(ics)
    .map((chunk) => chunk.split('\r\n').find((line) => line.startsWith('DTSTART:')))
    .filter((line): line is string => Boolean(line))
    .map((line) => {
      const m = /^DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(line)!;
      return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    });

const blankBb = (): UserProgram => {
  const program = createBlank('bb');
  program.meta.id = 'stable-program-id'; // без Date.now()/Math.random() в id — UID должен быть детерминированным
  return program;
};

describe('ManualExport ICS', () => {
  it('собирает по одному VEVENT на каждую сессию программы', () => {
    const program = blankBb();
    const sessions = program.bb!.weeks.reduce((n, w) => n + w.sessions.length, 0);
    expect(sessions).toBe(4); // createBlank('bb'): 1 неделя × 4 сессии по умолчанию
    const ics = buildProgramIcs(program);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics.split('BEGIN:VEVENT').length - 1).toBe(sessions);
  });

  it('описание содержит Фазу и настоящий перенос строки (один обратный слэш перед n)', () => {
    const program = blankBb();
    program.bb!.weeks[0].sessions[0].blocks.push({
      id: 'block-1',
      type: 'compound',
      exerciseName: 'Жим лёжа',
      muscle: 'chest',
      role: 'primary',
      sets: [
        { reps: 8, rir: 2, weight: 60 },
        { reps: 8, rir: 2, weight: 60 },
        { reps: 8, rir: 2, weight: 60 },
      ],
    });
    const ics = buildProgramIcs(program);
    const desc = events(ics)[0]
      .split('\r\n')
      .find((line) => line.startsWith('DESCRIPTION:'));
    expect(desc).toBeDefined();
    expect(desc).toContain('Фаза:');
    // реальный \n превращён escapeIcs в ICS-escape: обратный слэш + n (ровно один слэш)
    expect(desc).toContain('accumulation\\nУпражнения:');
    // двойного экранирования быть не должно
    expect(desc).not.toContain('\\\\n');
  });

  it('UID стабильны между повторными экспортами (обновление, а не дубликаты)', () => {
    const program = blankBb();
    const first = uidsOf(buildProgramIcs(program));
    const second = uidsOf(buildProgramIcs(program));
    expect(first.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
  });

  it('UID уникальны внутри одного экспорта', () => {
    const program = blankBb();
    const uids = uidsOf(buildProgramIcs(program));
    expect(uids.length).toBe(4);
    expect(new Set(uids).size).toBe(uids.length);
  });

  it('не оставляет физических строк длиннее 75 октетов UTF-8', () => {
    const program = blankBb();
    program.meta.title = 'Очень длинное название программы, которое точно не влезает в одну ICS-строку';
    program.bb!.weeks[0].sessions[0].blocks.push({
      id: 'block-long',
      type: 'compound',
      exerciseName: 'Тяга штанги в наклоне обратным хватом с паузой в нижней точке',
      muscle: 'back',
      role: 'primary',
      sets: Array.from({ length: 5 }, () => ({ reps: '8-10', rir: 2, weight: 82.5, tempo: '3-1-1-0', restSec: 120 })),
    });
    const ics = buildProgramIcs(program);
    const tooLong = physicalLines(ics).filter((line) => octets(line) > 75);
    expect(tooLong).toEqual([]);
    // складывание действительно произошло (есть продолжения, начинающиеся с пробела)
    expect(physicalLines(ics).some((line) => line.startsWith(' '))).toBe(true);
  });

  it('экранирует запятую и точку с запятой в X-WR-CALNAME', () => {
    const program = blankBb();
    program.meta.title = 'Тест, 1; 2';
    const ics = buildProgramIcs(program);
    const calname = physicalLines(ics).find((line) => line.startsWith('X-WR-CALNAME:'));
    expect(calname).toBe('X-WR-CALNAME:Тест\\, 1\\; 2');
  });

  it('ставит старт события на локальный startHour, а не на UTC-час', () => {
    const program = blankBb();
    const ics = buildProgramIcs(program, '2026-01-05', { startHour: 9 });
    const dtstart = events(ics)[0]
      .split('\r\n')
      .find((line) => line.startsWith('DTSTART:'))!
      .slice('DTSTART:'.length);
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(dtstart);
    expect(m).not.toBeNull();
    const local = new Date(Date.UTC(+m![1], +m![2] - 1, +m![3], +m![4], +m![5], +m![6]));
    expect(local.getHours()).toBe(9);
    // Дата тоже локальная: ISO-день без времени не должен съезжать на сутки назад.
    expect(local.getDate()).toBe(5);
  });

  it('выгружает весь LMS-цикл, а не пустой оверлей ПЛ-программы', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-cycle-program';
    program.pl!.sourceCycleId = 'cycle-01';
    // Стартер оставляет customWeeks — раньше именно они попадали в календарь (1 неделя, пусто).
    program.pl!.customWeeks = [
      { week: 1, phase: 'accumulation', deload: false, days: [{ name: 'Пусто', exercises: [] }] },
    ];
    const cycle = getCycleById('cycle-01');
    expect(cycle).toBeTruthy();

    const ics = buildProgramIcs(program);

    // События — на все недели цикла, а не одно пустое из стартера
    expect(events(ics).length).toBeGreaterThan(cycle!.meta.sessionsPerWeek);
    expect(ics).toContain(`Нед ${cycle!.meta.weeks} ·`);
  });

  it('LMS-цикл без своего schedule ставит дни по канону (Пн·Ср·Пт), а не подряд', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-cycle-canon';
    program.pl!.sourceCycleId = 'cycle-01';
    program.pl!.schedule = [];
    program.pl!.customWeeks = [];

    const starts = startsOf(buildProgramIcs(program, '2026-01-05'));
    expect(starts.length).toBeGreaterThanOrEqual(3);
    // 2026-01-05 — понедельник; первые 3 дня недели цикла по канону: Пн 5, Ср 7, Пт 9.
    expect(starts.slice(0, 3).map((d) => d.getDate())).toEqual([5, 7, 9]);
  });

  it('выгружает программу единоборств (ветка combat, без BB-оверлея)', () => {
    const program = createBlank('bb');
    program.meta.id = 'combat-program';
    program.meta.direction = 'combat';
    const weeks = program.bb!.weeks;
    program.combat = {
      direction: 'combat',
      weeks,
      volumeBudget: {},
      progression: program.bb!.progression,
      constraints: program.bb!.constraints,
      microcycleTemplate: program.bb!.microcycleTemplate,
    };
    // Убираем BB-тело: иначе ICS уходит в ветку bb и combat-ветка не исполняется
    // (тест был ложно-зелёным — проходил даже без неё).
    delete (program as { bb?: unknown }).bb;
    weeks[0].sessions[0].blocks = [
      {
        id: 'cb1',
        type: 'compound',
        exerciseName: 'Бой с тенью',
        muscle: 'core',
        role: 'primary',
        sets: [{ reps: 3, rir: 2 }],
      },
    ];

    const ics = buildProgramIcs(program);

    // Разворачиваем CRLF+пробел: имя упражнения может попасть на границу складывания.
    expect(unfoldIcs(ics)).toContain('Бой с тенью');
  });

  it('экспорт в среду не ставит события в прошлое: старт — ближайший понедельник', () => {
    // 2026-01-07 — среда; ближайший понедельник — 2026-01-12.
    const ics = buildProgramIcs(blankBb(), '2026-01-07');
    const starts = startsOf(ics);
    expect(starts.length).toBeGreaterThan(0);
    const notBefore = new Date(2026, 0, 7, 0, 0, 0).getTime();
    expect(Math.min(...starts.map((d) => d.getTime()))).toBeGreaterThanOrEqual(notBefore);
    expect(starts[0].getDate()).toBe(12);
    expect(starts[0].getHours()).toBe(9);
  });

  it('по умолчанию (среда) тоже берёт ближайший понедельник, а не прошлый', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 0, 7, 12, 0, 0));
      const starts = startsOf(buildProgramIcs(blankBb()));
      expect(starts.length).toBeGreaterThan(0);
      expect(Math.min(...starts.map((d) => d.getTime()))).toBeGreaterThanOrEqual(
        new Date(2026, 0, 7, 0, 0, 0).getTime(),
      );
      expect(starts[0].getDate()).toBe(12);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hybrid: PL-половина из plRef.sourceCycleId попадает в календарь', () => {
    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-program';
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    program.hybrid!.bbWeeks = [];
    const cycle = getCycleById('cycle-01');
    expect(cycle).toBeTruthy();

    const ics = buildProgramIcs(program);

    // Недели LMS-цикла развёрнуты, а не потеряны вместе с пустой BB-половиной.
    expect(events(ics).length).toBeGreaterThan(cycle!.meta.sessionsPerWeek);
    expect(unfoldIcs(ics)).toContain('Присед');
    expect(uidsOf(ics).every((uid) => uid.includes('-pl-w'))).toBe(true);
  });

  it('hybrid без PL-ссылки экспортирует BB-часть (прежнее поведение)', () => {
    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-bb-only';
    program.hybrid!.plRef = { sourceCycleId: '', sessionIndices: [] };
    const bb = createBlank('bb');
    bb.bb!.weeks[0].sessions[0].blocks = [
      {
        id: 'hb1',
        type: 'compound',
        exerciseName: 'Тяга штанги в наклоне',
        muscle: 'back',
        role: 'primary',
        sets: [{ reps: 8, rir: 2 }],
      },
    ];
    program.hybrid!.bbWeeks = bb.bb!.weeks;

    const ics = buildProgramIcs(program);

    expect(unfoldIcs(ics)).toContain('Тяга штанги в наклоне');
    expect(uidsOf(ics).every((uid) => uid.includes('-bb-w'))).toBe(true);
  });

  it('custom-ПЛ: RIR не выдумывается — без RIR в ICS нет «RIR», с RIR — есть', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-custom-rir';
    program.pl!.sourceCycleId = null;
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День A',
            exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 1 }] }],
          },
        ],
      },
    ];
    program.pl!.schedule = [{ sessionIdx: 0, dayOfWeek: 0 }];

    const noRir = unfoldIcs(buildProgramIcs(program, '2026-01-05'));
    expect(noRir).toContain('Присед');
    expect(noRir).not.toContain('RIR');

    program.pl!.customWeeks[0].days[0].exercises[0].sets[0].rir = 2;
    const withRir = unfoldIcs(buildProgramIcs(program, '2026-01-05'));
    expect(withRir).toContain('RIR2');
  });

  it('custom-ПЛ: fallback дня во 2-й неделе берётся по сквозному sessionIdx плоского schedule', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-custom-flat-schedule';
    program.pl!.sourceCycleId = null;
    const mkDay = (name: string) => ({
      name,
      exercises: [{ name: 'Присед', lift: 'squat' as const, sets: [{ pct: 0.75, reps: 5, sets: 1, rir: 2 }] }],
    });
    program.pl!.customWeeks = [
      { week: 1, phase: 'accumulation', deload: false, days: [mkDay('A'), mkDay('B'), mkDay('C')] },
      { week: 2, phase: 'accumulation', deload: false, days: [mkDay('D'), mkDay('E'), mkDay('F')] },
    ];
    program.pl!.schedule = [
      { sessionIdx: 0, dayOfWeek: 0 },
      { sessionIdx: 1, dayOfWeek: 2 },
      { sessionIdx: 2, dayOfWeek: 4 },
      { sessionIdx: 3, dayOfWeek: 1 },
      { sessionIdx: 4, dayOfWeek: 3 },
      { sessionIdx: 5, dayOfWeek: 5 },
    ];
    const starts = startsOf(buildProgramIcs(program, '2026-01-05'));
    // Нед 1: Пн/Ср/Пт (5,7,9), нед 2: Вт/Чт/Сб (13,15,17) — второй неделе не достаются дни первой.
    expect(starts.map((d) => d.getDate())).toEqual([5, 7, 9, 13, 15, 17]);
  });

  it('BB: сессии без dayOfWeek ставятся по канону тренировочных дней (Пн/Ср/Пт), а не подряд', () => {
    const program = createBlank('bb');
    program.meta.id = 'bb-no-dow-canon';
    program.bb!.weeks = [program.bb!.weeks[0]];
    program.bb!.weeks[0].sessions = [0, 1, 2].map((i) => ({
      id: 's' + i,
      name: 'День ' + (i + 1),
      focus: '',
      blocks: [],
    }));
    const starts = startsOf(buildProgramIcs(program, '2026-01-05'));
    // 2026-01-05 — понедельник; сиды канона 0,2,4 → 5,7,9.
    expect(starts.map((d) => d.getDate())).toEqual([5, 7, 9]);
  });

  it('custom-ПЛ: дни без своего dayOfWeek ставятся по расписанию schedule (Пн/Ср/Пт), а не подряд', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-custom-schedule';
    expect(program.pl!.sourceCycleId).toBeNull();
    const starts = startsOf(buildProgramIcs(program, '2026-01-05'));
    expect(starts.length).toBe(3);
    // 2026-01-05 — понедельник; schedule = 0,2,4 → Пн/Ср/Пт.
    expect(starts.map((d) => d.getDate())).toEqual([5, 7, 9]);
    // Явный день у дня недели главнее расписания.
    program.pl!.customWeeks![0].days[1].dayOfWeek = 3;
    const explicit = startsOf(buildProgramIcs(program, '2026-01-05'));
    expect(explicit.map((d) => d.getDate())).toEqual([5, 8, 9]);
  });

  it('hybrid: bbWeeks уже с тяжёлыми ПЛ-днями (plInBbWeeks) — цикл не разворачивается повторно', () => {
    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-embedded';
    const bb = createBlank('bb');
    const week = bb.bb!.weeks[0];
    week.sessions = [week.sessions[0]];
    week.sessions[0].focus = 'squat';
    program.hybrid!.bbWeeks = [week];
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0] };
    program.hybrid!.plInBbWeeks = true;

    const ics = buildProgramIcs(program);

    expect(events(ics).length).toBe(1);
    expect(uidsOf(ics).every((uid) => uid.includes('-bb-w'))).toBe(true);
    expect(uidsOf(ics).some((uid) => uid.includes('-pl-w'))).toBe(false);
  });

  it('hybrid: старый сохранённый (без флага) с focus-лифтом тоже не дублирует цикл', () => {
    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-legacy-embedded';
    const bb = createBlank('bb');
    const week = bb.bb!.weeks[0];
    week.sessions = [week.sessions[0]];
    week.sessions[0].focus = 'bench';
    program.hybrid!.bbWeeks = [week];
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1] };

    const ics = buildProgramIcs(program);

    expect(uidsOf(ics).some((uid) => uid.includes('-pl-w'))).toBe(false);
    expect(events(ics).length).toBe(1);
  });

  it('hybrid: bbWeeks — только ББ-дни → ПЛ-цикл ставится на свободные дни недели', () => {
    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-separate';
    program.hybrid!.weeksOverride = 1;
    program.hybrid!.plInBbWeeks = false;
    const bb = createBlank('bb');
    const bbWeek = bb.bb!.weeks[0];
    const day = bbWeek.sessions[0];
    day.dayOfWeek = 0;
    day.focus = 'Грудь';
    program.hybrid!.bbWeeks = [{ ...bbWeek, sessions: [day] }];
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    const cycle = getCycleById('cycle-01')!;
    const plDays = cycle.meta.sessionsPerWeek;

    const ics = buildProgramIcs(program, '2026-01-05');

    expect(events(ics).length).toBe(1 + plDays);
    const starts = startsOf(ics);
    // ББ-день — понедельник 5 января; ПЛ-дни — на свободные дни (не 5-е) и без наложений.
    expect(starts[0].getDate()).toBe(5);
    const plDates = starts.slice(1).map((d) => d.getDate());
    expect(plDates).not.toContain(5);
    expect(new Set(plDates).size).toBe(plDays);
  });

  it('hybrid: свободные дни ПЛ считаются по-недельно (ББ-дни недели 2 не сдвигают ПЛ недели 1)', () => {
    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-separate-per-week';
    program.hybrid!.weeksOverride = 2;
    program.hybrid!.plInBbWeeks = false;
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    const cycle = getCycleById('cycle-01')!;
    const mkDay = (id: string, dow: number) => ({
      id,
      name: `ББ ${dow}`,
      focus: 'chest',
      dayOfWeek: dow,
      blocks: [
        {
          id: `${id}_b`,
          type: 'compound' as const,
          exerciseName: 'Жим штанги лёжа',
          muscle: 'chest',
          role: 'primary' as const,
          sets: [{ reps: 8, rir: 2, weight: 100 }],
        },
      ],
    });
    program.hybrid!.bbWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [mkDay('w1d0', 0)],
      },
      {
        week: 2,
        phase: 'accumulation',
        deload: false,
        sessions: [1, 2, 3, 4, 5, 6].map((dow) => mkDay(`w2d${dow}`, dow)),
      },
    ];

    const ics = buildProgramIcs(program, '2026-01-05');
    const dateOf = (chunk: string): Date => {
      const line = chunk.split('\r\n').find((l) => l.startsWith('DTSTART:'))!;
      const m = /^DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(line)!;
      return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    };
    const plEvents = events(ics).filter((chunk) => chunk.includes('-pl-w'));
    const plW1 = plEvents.filter((chunk) => chunk.includes('-pl-w1-')).map((chunk) => dateOf(chunk).getDate());
    const plW2 = plEvents.filter((chunk) => chunk.includes('-pl-w2-')).map((chunk) => dateOf(chunk).getDate());
    expect(plW1).toHaveLength(cycle.meta.sessionsPerWeek);
    expect(plW2).toHaveLength(cycle.meta.sessionsPerWeek);
    // Нед 1: ББ на дне 0 (5 января), ПЛ — на свободных днях, не на 0.
    expect(plW1.every((date) => date >= 6 && date <= 11)).toBe(true);
    // Нед 2: ББ на днях 1..6 (13..18 января), ПЛ — на свободном дне 0 (12 января).
    expect(plW2.every((date) => date === 12)).toBe(true);

    const bbDates = events(ics)
      .filter((chunk) => chunk.includes('-bb-w'))
      .map((chunk) => dateOf(chunk).getDate());
    expect(bbDates).toContain(5);
    expect(bbDates).toEqual(expect.arrayContaining([13, 14, 15, 16, 17, 18]));
    expect([...plW1, ...plW2].some((date) => bbDates.includes(date))).toBe(false);
  });

  it('гибрид: недели сверх длины цикла повторяют цикл по кругу, а не последнюю/делод-неделю', () => {
    const cycle = getStrengthLmsCycles().find((c) => {
      const len = expandCycleWeeks(c).length || c.meta.weeks;
      return len === 4 && c.meta.sessionsPerWeek >= 2;
    });
    expect(cycle, 'нужен 4-недельный силовой цикл').toBeTruthy();
    const cycleLen = expandCycleWeeks(cycle!).length || cycle!.meta.weeks;
    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-cycle-wrap';
    program.hybrid!.bbWeeks = [];
    program.hybrid!.weeksOverride = 12;
    program.hybrid!.plRef = { sourceCycleId: cycle!.meta.id, sessionIndices: [0, 1] };

    const ics = buildProgramIcs(program, '2026-01-05');
    const evs = events(ics);
    const descOf = (week: number) => {
      const chunk = evs.find((e) => e.includes(`-pl-w${week}-d0@`)) ?? '';
      return chunk.split('\r\n').find((l) => l.startsWith('DESCRIPTION:')) ?? '';
    };
    expect(evs.length).toBe(12 * cycle!.meta.sessionsPerWeek);
    expect(descOf(1)).toBeTruthy();
    // Неделя 5 = неделя 1 цикла (при длине 4), а не клон последней/делод-недели.
    expect(descOf(1 + cycleLen)).toBe(descOf(1));
    expect(descOf(1 + 2 * cycleLen)).toBe(descOf(1));
    expect(descOf(2 + cycleLen)).toBe(descOf(2));
  });

  it('PL LMS: делод-неделя цикла помечается фазой deload в ICS (а не общим period)', () => {
    const cycle = getStrengthLmsCycles().find((c) => (c.meta.deloadWeeks?.length ?? 0) > 0);
    expect(cycle, 'нужен силовой цикл с deloadWeeks').toBeTruthy();
    const deloadWeek = cycle!.meta.deloadWeeks![0];
    expect(deloadWeek).toBeLessThanOrEqual(cycle!.meta.weeks);
    const program = createBlank('pl');
    program.meta.id = 'pl-deload-phase';
    program.pl!.sourceCycleId = cycle!.meta.id;

    const ics = buildProgramIcs(program, '2026-01-05');
    const evs = events(ics);
    const chunk = evs.find((e) => e.includes(`-w${deloadWeek}-d0@`)) ?? '';
    expect(chunk).toBeTruthy();
    const desc = chunk.split('\r\n').find((l) => l.startsWith('DESCRIPTION:')) ?? '';
    expect(desc).toContain('Фаза: deload');
  });

  it('PL с отсутствующим sourceCycleId и customWeeks: ICS берёт customWeeks, а не пустоту', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-stale-cycle';
    program.pl!.sourceCycleId = 'no-such-cycle';
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День A',
            exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
          },
        ],
      },
    ];

    const ics = buildProgramIcs(program, '2026-01-05');

    expect(events(ics).length).toBe(1);
    expect(unfoldIcs(ics)).toContain('Присед');
  });

  it('не оставляет сырой CR внутри свойств', () => {
    const program = blankBb();
    program.meta.title = 'Строка\r\nс переносом';
    const ics = buildProgramIcs(program);
    const calname = unfoldIcs(ics)
      .split('\r\n')
      .find((line) => line.startsWith('X-WR-CALNAME:'))!;
    expect(calname).toContain('\\n');
    expect(calname.includes('\r')).toBe(false);
  });
});
