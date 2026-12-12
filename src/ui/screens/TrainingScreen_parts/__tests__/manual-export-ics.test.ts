import { describe, it, expect, vi } from 'vitest';
import { buildProgramIcs } from '../ManualExport';
import { createBlank } from '../../../../engines/user-program/program-store';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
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
