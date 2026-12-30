import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { isIsoDate } from '../../../core/local-date';
import type { UserProgram } from '../../user-program/user-program.types';
import {
  buildPlanCompliance,
  isoWeekNumber,
  parsePlanRuntimeSource,
  parseWorkoutSessionsRaw,
  pickComplianceProgram,
  programPlannedSessionsByWeek,
  readPlanComplianceInputs,
} from '../plan-compliance.engine';

/* ── Фикстуры ──────────────────────────────────────────────────────────── */

let seq = 0;
function bbBlock(): any {
  seq += 1;
  return {
    id: `b${seq}`,
    type: 'compound',
    exerciseName: 'Жим лёжа',
    muscle: 'chest',
    role: 'primary',
    sets: [{ reps: 8, rir: 2 }],
  };
}

function bbSession(id: string, blocks: any[]): any {
  return { id, name: id, focus: 'Upper', blocks };
}

function bbProgram(
  id: string,
  weeksSpec: Array<{ week: number; sessions: number; emptySessions?: number }>,
): UserProgram {
  return {
    meta: {
      id,
      title: `BB ${id}`,
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 2,
      weeks: weeksSpec.length,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
      weeks: weeksSpec.map((spec) => ({
        week: spec.week,
        phase: 'accumulation',
        deload: false,
        sessions: [
          ...Array.from({ length: spec.sessions }, (_, i) => bbSession(`${id}-w${spec.week}-s${i}`, [bbBlock()])),
          ...Array.from({ length: spec.emptySessions ?? 0 }, (_, i) => bbSession(`${id}-w${spec.week}-e${i}`, [])),
        ],
      })),
    },
  } as unknown as UserProgram;
}

function plProgram(id: string, weeksSpec: Array<{ week: number; days: number; emptyDays?: number }>): UserProgram {
  return {
    meta: {
      id,
      title: `PL ${id}`,
      author: 'test',
      goal: 'powerlifting',
      level: 'intermediate',
      daysPerWeek: 3,
      weeks: weeksSpec.length,
      direction: 'pl',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: weeksSpec.map((spec) => ({
        week: spec.week,
        phase: 'accumulation',
        deload: false,
        days: [
          ...Array.from({ length: spec.days }, (_, i) => ({
            name: `День ${i + 1}`,
            exercises: [
              { name: 'Присед', lift: 'squat', muscle: 'quads', sets: [{ pct: 0.75, reps: 5, sets: 4, rir: 2 }] },
            ],
          })),
          ...Array.from({ length: spec.emptyDays ?? 0 }, (_, i) => ({ name: `Пусто ${i}`, exercises: [] })),
        ],
      })),
    },
  } as unknown as UserProgram;
}

function hybridProgram(id: string, weeksSpec: Array<{ week: number; sessions: number }>): UserProgram {
  return {
    meta: {
      id,
      title: `Hybrid ${id}`,
      author: 'test',
      goal: 'strength',
      level: 'intermediate',
      daysPerWeek: 2,
      weeks: weeksSpec.length,
      direction: 'hybrid',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    hybrid: {
      direction: 'hybrid',
      plRef: { sourceCycleId: '', sessionIndices: [] },
      bbWeeks: weeksSpec.map((spec) => ({
        week: spec.week,
        phase: 'accumulation',
        deload: false,
        sessions: Array.from({ length: spec.sessions }, (_, i) => bbSession(`${id}-w${spec.week}-s${i}`, [bbBlock()])),
      })),
      notes: '',
    },
  } as unknown as UserProgram;
}

const src = (programId: string, week: number, startDate: string) =>
  JSON.stringify({ programId, week, startDate, enabled: true, token: null });

const runtime = (days: number, week: number, startDate?: string) =>
  JSON.stringify({
    days: [...Array.from({ length: days }, () => ({ exercises: [{}] })), { exercises: [] }],
    week,
    ...(startDate ? { startDate } : {}),
    track: 'bb',
  });

/* ── BB / PL / hybrid ──────────────────────────────────────────────────── */

describe('buildPlanCompliance — план из программы по неделям', () => {
  it('BB: 2 недели (2/3 сессии), sidecar недели 2 → якорь от startDate−7, уникальные даты, >100% и округление', () => {
    const program = bbProgram('p-bb', [
      { week: 1, sessions: 2, emptySessions: 1 },
      { week: 2, sessions: 3 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-bb', 2, '2026-01-12'),
      sessions: [
        { date: '2026-01-05' },
        { date: '2026-01-05' }, // дубль даты — одна сессия
        { date: '2026-01-07' },
        { date: '2026-01-09' },
        { date: '2026-01-12' },
        { date: '2026-01-14' },
      ],
      today: '2026-01-16',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 3, adherencePct: 150, finished: true, inProgress: false },
      { week: 2, planned: 3, done: 2, adherencePct: 67, finished: false, inProgress: true },
    ]);
  });

  it('PL: customWeeks[].days[].exercises (пустые дни не считаются)', () => {
    const program = plProgram('p-pl', [
      { week: 1, days: 2, emptyDays: 1 },
      { week: 2, days: 3 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-pl', 1, '2026-02-02'),
      sessions: [{ date: '2026-02-02' }, { date: '2026-02-09' }, { date: '2026-02-10' }, { date: '2026-02-11' }],
      today: '2026-02-13',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 1, adherencePct: 50, finished: true, inProgress: false },
      { week: 2, planned: 3, done: 3, adherencePct: 100, finished: false, inProgress: true },
    ]);
  });

  it('hybrid: bbWeeks[].sessions[].blocks', () => {
    const program = hybridProgram('p-hyb', [
      { week: 1, sessions: 1 },
      { week: 2, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-hyb', 1, '2026-03-02'),
      sessions: [{ date: '2026-03-02' }, { date: '2026-03-09' }],
      today: '2026-03-10',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 1, done: 1, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true },
    ]);
  });

  it('programPlannedSessionsByWeek: BB/PL/hybrid считают только непустые сессии/дни', () => {
    expect(
      programPlannedSessionsByWeek(
        bbProgram('x', [
          { week: 1, sessions: 2, emptySessions: 2 },
          { week: 2, sessions: 3 },
        ]),
      ),
    ).toEqual([
      { week: 1, planned: 2 },
      { week: 2, planned: 3 },
    ]);
    expect(
      programPlannedSessionsByWeek(
        plProgram('y', [
          { week: 1, days: 1, emptyDays: 2 },
          { week: 2, days: 3 },
        ]),
      ),
    ).toEqual([
      { week: 1, planned: 1 },
      { week: 2, planned: 3 },
    ]);
    expect(
      programPlannedSessionsByWeek(
        hybridProgram('z', [
          { week: 1, sessions: 2 },
          { week: 2, sessions: 1 },
        ]),
      ),
    ).toEqual([
      { week: 1, planned: 2 },
      { week: 2, planned: 1 },
    ]);
    expect(programPlannedSessionsByWeek(null)).toEqual([]);
  });

  it('единственная программа без sidecar матчится сама; несовпавший programId в sidecar → runtime-фолбэк', () => {
    const program = bbProgram('p-only', [{ week: 1, sessions: 2 }]);
    const weeks = buildPlanCompliance({
      program,
      sessions: [{ date: '2026-01-05', weekNumber: 1 }],
      today: '2026-01-05',
    });
    expect(weeks).toEqual([{ week: 1, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true }]);

    const fallback = buildPlanCompliance({
      program,
      runtimeRaw: runtime(2, 1, '2026-01-05'),
      runtimeSrcRaw: src('p-other', 1, '2026-01-05'),
      sessions: [{ date: '2026-01-05' }],
      today: '2026-01-08',
    });
    expect(fallback).toEqual([{ week: 1, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true }]);
  });
});

/* ── Runtime-only и пустые данные ──────────────────────────────────────── */

describe('buildPlanCompliance — runtime-план и честные пустые состояния', () => {
  it('runtime-only без программы: одна текущая неделя, planned = дни с упражнениями', () => {
    const weeks = buildPlanCompliance({
      runtimeRaw: runtime(2, 2, '2026-01-12'),
      sessions: [{ date: '2026-01-12' }],
      today: '2026-01-14',
    });
    expect(weeks).toEqual([{ week: 2, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true }]);
  });

  it('runtime-only без startDate: окно = ISO-неделя сегодня', () => {
    const weeks = buildPlanCompliance({
      runtimeRaw: runtime(3, 1),
      sessions: [{ date: '2026-01-12' }, { date: '2026-01-13' }],
      today: '2026-01-14',
    });
    expect(weeks).toEqual([{ week: 1, planned: 3, done: 2, adherencePct: 67, finished: false, inProgress: true }]);
  });

  it('runtime-only с будущим startDate и без факта → [] (будущая неделя не рисуется)', () => {
    expect(
      buildPlanCompliance({
        runtimeRaw: runtime(2, 1, '2026-02-02'),
        sessions: [],
        today: '2026-01-14',
      }),
    ).toEqual([]);
  });

  it('плана нет → []', () => {
    expect(buildPlanCompliance({ sessions: [{ date: '2026-01-05' }], today: '2026-01-10' })).toEqual([]);
    expect(
      buildPlanCompliance({ runtimeRaw: JSON.stringify({ days: [] }), sessions: [], today: '2026-01-10' }),
    ).toEqual([]);
  });

  it('битый/отсутствующий JSON → [] без исключений', () => {
    expect(
      buildPlanCompliance({
        runtimeRaw: '{broken',
        runtimeSrcRaw: '[bad',
        sessions: [{ date: '2026-01-05' }],
        today: '2026-01-10',
      }),
    ).toEqual([]);
    expect(
      buildPlanCompliance({
        program: null,
        runtimeRaw: 'null',
        runtimeSrcRaw: '123',
        sessions: null as any,
        today: 'not-a-date',
      }),
    ).toEqual([]);
    expect(
      buildPlanCompliance({
        runtimeSrcRaw: JSON.stringify({ programId: 'ghost', week: 1, startDate: '2026-01-05' }),
        sessions: [{ date: '2026-01-05' }],
        today: '2026-01-10',
      }),
    ).toEqual([]);
    // битый лог не ломает расчёт по программе: даты просто не находятся
    const program = bbProgram('p-broken-log', [{ week: 1, sessions: 1 }]);
    expect(
      buildPlanCompliance({
        program,
        runtimeRaw: '{broken',
        runtimeSrcRaw: '{broken',
        sessions: [{ date: 'not-a-date' }, { date: '' }] as any,
        today: '2026-01-05',
      }),
    ).toEqual([{ week: 1, planned: 1, done: 0, adherencePct: 0, finished: false, inProgress: true }]);
  });
});

/* ── weekNumber, будущие недели, лимиты ────────────────────────────────── */

describe('buildPlanCompliance — weekNumber, будущие недели, лимиты', () => {
  it('без якоря считает по weekNumber (плановая шкала): уникальные даты, проценты округляются', () => {
    const program = bbProgram('p-wn', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 3 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      sessions: [
        { date: '2026-01-05', weekNumber: 1 },
        { date: '2026-01-05', weekNumber: 1 },
        { date: '2026-01-06', weekNumber: 1 },
        { date: '2026-01-13', weekNumber: 2 },
      ],
      today: '2026-01-14',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 2, adherencePct: 100, finished: false, inProgress: true },
      { week: 2, planned: 3, done: 1, adherencePct: 33, finished: false, inProgress: false },
    ]);
  });

  it('без якоря будущие недели без факта пропускаются (weekNumber-режим)', () => {
    const program = bbProgram('p-wn3', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
      { week: 3, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      sessions: [{ date: '2026-01-12', weekNumber: 1 }],
      today: '2026-01-14',
    });
    expect(weeks).toEqual([{ week: 1, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true }]);
  });

  it('с якорем будущие недели без факта пропускаются', () => {
    const program = bbProgram('p-fx', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
      { week: 3, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-fx', 1, '2026-01-05'),
      sessions: [{ date: '2026-01-05' }],
      today: '2026-01-08',
    });
    expect(weeks).toEqual([{ week: 1, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true }]);
  });

  it('недели с planned=0 и done=0 игнорируются', () => {
    const program = bbProgram('p-empty', [
      { week: 1, sessions: 0 },
      { week: 2, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-empty', 1, '2026-01-05'),
      sessions: [{ date: '2026-01-12' }, { date: '2026-01-13' }],
      today: '2026-01-20',
    });
    expect(weeks).toEqual([{ week: 2, planned: 2, done: 2, adherencePct: 100, finished: true, inProgress: false }]);
  });

  it('maxWeeks: окно вокруг текущей недели; при неизвестной — последние maxWeeks недель', () => {
    const four = bbProgram('p-max', [
      { week: 1, sessions: 1 },
      { week: 2, sessions: 1 },
      { week: 3, sessions: 1 },
      { week: 4, sessions: 1 },
    ]);
    const limited = buildPlanCompliance({
      program: four,
      runtimeSrcRaw: src('p-max', 1, '2026-01-05'),
      sessions: [{ date: '2026-01-05' }, { date: '2026-01-12' }, { date: '2026-01-19' }, { date: '2026-01-26' }],
      today: '2026-02-10',
      maxWeeks: 2,
    });
    // today = неделя 6 программы (завершённой) → активная = последняя неделя 4 → окно [3, 4]
    expect(limited.map((w) => w.week)).toEqual([3, 4]);
    expect(limited).toHaveLength(2);
    expect(limited.every((w) => w.finished)).toBe(true);

    const ten = bbProgram(
      'p-10',
      Array.from({ length: 10 }, (_, i) => ({ week: i + 1, sessions: 1 })),
    );
    const defaultCap = buildPlanCompliance({
      program: ten,
      runtimeSrcRaw: src('p-10', 1, '2026-01-05'),
      sessions: [],
      today: '2026-03-15',
    });
    expect(defaultCap).toHaveLength(8);
    // today = неделя 10 → окно 3..10, а не первые 1..8
    expect(defaultCap.map((w) => w.week)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('12 недель: при текущей неделе 10 видны недели 3..10 (неделя 10 есть, недели 1 нет)', () => {
    const program = bbProgram(
      'p-12',
      Array.from({ length: 12 }, (_, i) => ({ week: i + 1, sessions: 1 })),
    );
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-12', 1, '2026-01-05'),
      sessions: [{ date: '2026-03-09' }],
      today: '2026-03-11', // среда недели 10 (старт 2026-03-09)
    });
    expect(weeks.map((w) => w.week)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(weeks.some((w) => w.week === 10)).toBe(true);
    expect(weeks.some((w) => w.week === 1)).toBe(false);
    const week10 = weeks.find((w) => w.week === 10)!;
    expect(week10).toMatchObject({ done: 1, adherencePct: 100, finished: false, inProgress: true });
    expect(weeks.find((w) => w.week === 9)?.finished).toBe(true);
  });

  it('maxWeeks без якоря и без week в runtime: берутся последние maxWeeks недель', () => {
    const program = bbProgram(
      'p-12-unknown',
      Array.from({ length: 12 }, (_, i) => ({ week: i + 1, sessions: 1 })),
    );
    const weeks = buildPlanCompliance({
      program,
      sessions: Array.from({ length: 8 }, (_, i) => ({
        date: `2026-01-${String(5 + i).padStart(2, '0')}`,
        weekNumber: 5 + i, // плановая шкала: ни одна дата не ISO-неделя своего номера
      })),
      today: '2026-01-10',
    });
    expect(weeks.map((w) => w.week)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(weeks.every((w) => w.done === 1 && w.adherencePct === 100)).toBe(true);
  });

  it('maxWeeks: без якоря, но с week из runtimeSrc — окно вокруг опубликованной недели', () => {
    const program = bbProgram(
      'p-12-src',
      Array.from({ length: 12 }, (_, i) => ({ week: i + 1, sessions: 1 })),
    );
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: JSON.stringify({ programId: 'p-12-src', week: 10, startDate: null }),
      sessions: [3, 4, 5, 6, 7, 8, 9, 10].map((weekNumber, i) => ({
        date: `2026-01-${String(5 + i).padStart(2, '0')}`,
        weekNumber,
      })),
      today: '2026-01-21',
    });
    expect(weeks.map((w) => w.week)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    // недели до опубликованной (10) — завершены, 10-я — идёт
    expect(weeks.slice(0, 7).every((w) => w.finished && !w.inProgress)).toBe(true);
    expect(weeks[7]).toMatchObject({ week: 10, finished: false, inProgress: true });
  });
});

/* ── finished / inProgress: текущая неделя не провал ───────────────────── */

describe('buildPlanCompliance — finished и inProgress', () => {
  it('текущая неделя (Monday 0/N или mid-week 1/4) — не finished, а inProgress', () => {
    const program = bbProgram('p-prog', [
      { week: 1, sessions: 4 },
      { week: 2, sessions: 4 },
    ]);
    // Понедельник текущей недели: в неделе 2 ещё 0 тренировок из 4
    const mondayZero = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-prog', 2, '2026-01-12'),
      sessions: [{ date: '2026-01-05' }, { date: '2026-01-06' }, { date: '2026-01-07' }, { date: '2026-01-08' }],
      today: '2026-01-12',
    });
    expect(mondayZero).toEqual([
      { week: 1, planned: 4, done: 4, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 4, done: 0, adherencePct: 0, finished: false, inProgress: true },
    ]);

    // Середина недели: 1 из 4 (25%) — неделя ещё идёт
    const midWeek = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-prog', 2, '2026-01-12'),
      sessions: [
        { date: '2026-01-05' },
        { date: '2026-01-06' },
        { date: '2026-01-07' },
        { date: '2026-01-08' },
        { date: '2026-01-13' },
      ],
      today: '2026-01-14',
    });
    expect(midWeek[1]).toMatchObject({ week: 2, done: 1, adherencePct: 25, finished: false, inProgress: true });
  });

  it('weekNumber без якоря: finished только для недель меньше текущей опубликованной', () => {
    const program = bbProgram('p-wn-fin', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
      { week: 3, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: JSON.stringify({ programId: 'p-wn-fin', week: 3, startDate: null }),
      sessions: [
        { date: '2026-01-05', weekNumber: 1 },
        { date: '2026-01-12', weekNumber: 2 },
        { date: '2026-01-19', weekNumber: 3 },
      ],
      today: '2026-01-21',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 1, adherencePct: 50, finished: true, inProgress: false },
      { week: 2, planned: 2, done: 1, adherencePct: 50, finished: true, inProgress: false },
      { week: 3, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true },
    ]);
  });

  it('runtime-only: завершённая неделя с якорем в прошлом — finished, текущая — inProgress', () => {
    const finished = buildPlanCompliance({
      runtimeRaw: runtime(2, 1, '2026-01-12'),
      sessions: [{ date: '2026-01-12' }],
      today: '2026-01-20',
    });
    expect(finished).toEqual([{ week: 1, planned: 2, done: 1, adherencePct: 50, finished: true, inProgress: false }]);
    const current = buildPlanCompliance({
      runtimeRaw: runtime(2, 1, '2026-01-12'),
      sessions: [{ date: '2026-01-12' }],
      today: '2026-01-14',
    });
    expect(current[0]).toMatchObject({ finished: false, inProgress: true });
  });
});

/* ── weekNumber: две шкалы (плановая неделя vs ISO-неделя CSV) ─────────── */

describe('buildPlanCompliance — ISO-шкала weekNumber (CSV-импорт)', () => {
  it('все weekNumber = ISO-неделе даты → счёт по ISO-неделям относительно today', () => {
    const program = bbProgram('p-iso', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      // без startDate: опубликована неделя 2 → она соответствует текущей ISO-неделе
      runtimeSrcRaw: JSON.stringify({ programId: 'p-iso', week: 2, startDate: null }),
      sessions: [
        { date: '2026-01-12', weekNumber: 3 }, // пн ISO-нед. 3
        { date: '2026-01-13', weekNumber: 3 },
        { date: '2026-01-19', weekNumber: 4 }, // пн ISO-нед. 4 = текущая
      ],
      today: '2026-01-21',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 2, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true },
    ]);
  });

  it('одиночное случайное совпадение plan-недели с ISO-неделей даты не переводит лог в ISO', () => {
    const program = bbProgram('p-coinc', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: JSON.stringify({ programId: 'p-coinc', week: 2, startDate: null }),
      sessions: [
        { date: '2026-01-01', weekNumber: 1 }, // plan 1 = ISO 1 — случайное совпадение
        { date: '2026-01-12', weekNumber: 2 }, // plan 2 ≠ ISO 3 — противоречие
      ],
      today: '2026-01-21',
    });
    // шкала = plan: неделя 2 считается по weekNumber (2026-01-12), а не по ISO-окну
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 1, adherencePct: 50, finished: true, inProgress: false },
      { week: 2, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true },
    ]);
  });

  it('смешанный лог (ISO-совпадения + плановый тег) → любое противоречие ISO даёт плановую шкалу', () => {
    const program = bbProgram('p-mix', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: JSON.stringify({ programId: 'p-mix', week: 2, startDate: null }),
      sessions: [
        { date: '2026-01-12', weekNumber: 3 }, // ISO-нед. 3 — совпадение
        { date: '2026-01-19', weekNumber: 1 }, // плановый weekNumber 1 при ISO-нед. 4 — противоречие
        { date: '2026-01-20', weekNumber: 4 }, // ISO-нед. 4 — совпадение
      ],
      today: '2026-01-21',
    });
    // шкала = plan: считаем по weekNumber, а не по датам (ISO-метки 3 и 4 плану не подходят)
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 1, adherencePct: 50, finished: true, inProgress: false },
      { week: 2, planned: 2, done: 0, adherencePct: 0, finished: false, inProgress: true },
    ]);
  });

  it('с якорем startDate CSV-сессии (ISO weekNumber) считаются по датам, а не по weekNumber', () => {
    const program = bbProgram('p-csv', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      runtimeSrcRaw: src('p-csv', 1, '2026-01-05'),
      sessions: [
        { date: '2026-01-05', weekNumber: 2 }, // ISO-нед. 2, но неделя плана 1
        { date: '2026-01-06', weekNumber: 2 },
        { date: '2026-01-12', weekNumber: 3 }, // ISO-нед. 3 → неделя плана 2
      ],
      today: '2026-01-20',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 2, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 2, done: 1, adherencePct: 50, finished: true, inProgress: false },
    ]);
  });
});

/* ── План-шкала weekNumber без якоря ───────────────────────────────────── */

describe('plan-compliance — план-шкала weekNumber (без якоря)', () => {
  it('runtime-only + план-шкала: done = сессии с weekNumber опубликованной недели, а не окно дат вокруг today', () => {
    const weeks = buildPlanCompliance({
      runtimeRaw: runtime(2, 2), // опубликована неделя 2, startDate нет
      sessions: [
        { date: '2026-01-05', weekNumber: 2 }, // вне ISO-окна today, но план-неделя 2
        { date: '2026-01-05', weekNumber: 2 }, // дубль даты — одна сессия
        { date: '2026-01-06', weekNumber: 2 },
        { date: '2026-01-20', weekNumber: 1 }, // в ISO-окне today, но другая неделя плана (и ISO 4 ≠ 1)
      ],
      today: '2026-01-21', // ISO-окно 2026-01-19..2026-01-25
    });
    expect(weeks).toEqual([{ week: 2, planned: 2, done: 2, adherencePct: 100, finished: false, inProgress: true }]);
  });

  it('runtime-only + план-шкала без today (пусто/мусор): done всё равно по weekNumber, статус неизвестен', () => {
    const base = {
      runtimeRaw: runtime(2, 3),
      sessions: [
        { date: '2026-01-12', weekNumber: 3 }, // ISO-нед. 3 — совпадение
        { date: '2026-01-19', weekNumber: 3 }, // ISO-нед. 4 ≠ 3 → план-шкала
        { date: '2026-01-19', weekNumber: 3 }, // дубль даты
        { date: '2026-01-20', weekNumber: 4 }, // другая неделя плана
      ],
    };
    const expected = [{ week: 3, planned: 2, done: 2, adherencePct: 100, finished: false, inProgress: false }];
    expect(buildPlanCompliance({ ...base, today: '' })).toEqual(expected);
    expect(buildPlanCompliance({ ...base, today: 'not-a-date' })).toEqual(expected);
  });

  it('программа без startDate + план-шкала: счёт по weekNumber, а не по относительным окнам дат; статус по номеру недели', () => {
    const program = bbProgram('p-plan-rel', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 3 },
      { week: 3, sessions: 2 },
    ]);
    const weeks = buildPlanCompliance({
      program,
      // sidecar задаёт только опубликованную неделю, startDate нет → реального якоря нет
      runtimeSrcRaw: JSON.stringify({ programId: 'p-plan-rel', week: 2, startDate: null }),
      sessions: [
        { date: '2026-01-20', weekNumber: 1 }, // дата в окне недели 2, но план-неделя 1
        { date: '2026-01-21', weekNumber: 1 }, // ISO-нед. 4 ≠ 1 → план-шкала
        { date: '2026-01-12', weekNumber: 2 }, // дата в окне недели 1, но план-неделя 2
        { date: '2026-01-12', weekNumber: 2 }, // дубль даты
      ],
      today: '2026-01-21',
    });
    expect(weeks).toEqual([
      { week: 1, planned: 2, done: 2, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 3, done: 1, adherencePct: 33, finished: false, inProgress: true },
    ]);
  });

  it('программа без startDate без today: план-шкала считает по weekNumber; без меток weekNumber — ветка неизвестного статуса', () => {
    const program = bbProgram('p-plan-notoday', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
      { week: 3, sessions: 0 }, // planned=0, done=0 → отбрасывается
      { week: 4, sessions: 0 }, // planned=0, но done>0 → остаётся
      { week: 5, sessions: 1 }, // planned>0, done=0 → остаётся (today нет — будущие не прячутся)
    ]);
    const runtimeSrcRaw = JSON.stringify({ programId: 'p-plan-notoday', week: 2, startDate: null });
    const expected = [
      { week: 1, planned: 2, done: 2, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 2, done: 1, adherencePct: 50, finished: false, inProgress: true },
      { week: 4, planned: 0, done: 1, adherencePct: 0, finished: false, inProgress: false },
      { week: 5, planned: 1, done: 0, adherencePct: 0, finished: false, inProgress: false },
    ];
    const sessions = [
      { date: '2026-01-12', weekNumber: 1 }, // ISO-нед. 3 ≠ 1 → план-шкала
      { date: '2026-01-13', weekNumber: 1 },
      { date: '2026-01-19', weekNumber: 2 },
      { date: '2026-02-02', weekNumber: 4 },
    ];
    expect(buildPlanCompliance({ program, runtimeSrcRaw, sessions, today: '' })).toEqual(expected);
    expect(buildPlanCompliance({ program, runtimeSrcRaw, sessions, today: 'garbage' })).toEqual(expected);

    // Без размеченных weekNumber шкала = 'none' и без today даты не к чему привязать:
    // fall-through (386-388) → done=0, статус {false,false}, в списке только недели с planned>0
    const unlabeled = buildPlanCompliance({
      program,
      runtimeSrcRaw,
      sessions: [{ date: '2026-01-12' }, { date: '2026-01-19' }],
      today: '',
    });
    expect(unlabeled).toEqual([
      { week: 1, planned: 2, done: 0, adherencePct: 0, finished: false, inProgress: false },
      { week: 2, planned: 2, done: 0, adherencePct: 0, finished: false, inProgress: false },
      { week: 5, planned: 1, done: 0, adherencePct: 0, finished: false, inProgress: false },
    ]);
  });
});

/* ── Хелперы ───────────────────────────────────────────────────────────── */

describe('plan-compliance.engine — хелперы', () => {
  it('isoWeekNumber: ISO-неделя года (граница года 2021-01-01 → 53), битая дата → 0', () => {
    expect(isoWeekNumber('2026-01-05')).toBe(2);
    expect(isoWeekNumber('2026-01-01')).toBe(1);
    expect(isoWeekNumber('2021-01-01')).toBe(53);
    expect(isoWeekNumber('2021-01-04')).toBe(1);
    expect(isoWeekNumber('bad')).toBe(0);
  });

  it('parsePlanRuntimeSource: валидный/битый/частичный JSON', () => {
    expect(parsePlanRuntimeSource('{"programId":"p1","week":2,"startDate":"2026-01-12","enabled":true}')).toEqual({
      programId: 'p1',
      week: 2,
      startDate: '2026-01-12',
    });
    expect(parsePlanRuntimeSource('{"programId":"p1","week":0,"startDate":"bad"}')).toEqual({
      programId: 'p1',
      week: null,
      startDate: null,
    });
    expect(parsePlanRuntimeSource('{}')).toBeNull();
    expect(parsePlanRuntimeSource('{broken')).toBeNull();
    expect(parsePlanRuntimeSource(null)).toBeNull();
  });

  it('parseWorkoutSessionsRaw: оставляет только валидные даты и числовой weekNumber', () => {
    expect(
      parseWorkoutSessionsRaw(
        JSON.stringify([
          { date: '2026-01-05', weekNumber: 2 },
          { date: '2026-01-06' },
          { date: 'bad' },
          { weekNumber: 3 },
          null,
        ]),
      ),
    ).toEqual([{ date: '2026-01-05', weekNumber: 2 }, { date: '2026-01-06' }]);
    expect(parseWorkoutSessionsRaw('{broken')).toEqual([]);
    expect(parseWorkoutSessionsRaw(null)).toEqual([]);
  });

  it('pickComplianceProgram: programId из sidecar → программа; без sidecar — только единственная', () => {
    const a = bbProgram('a', [{ week: 1, sessions: 1 }]);
    const b = bbProgram('b', [{ week: 1, sessions: 1 }]);
    expect(pickComplianceProgram([a, b], null)).toBeNull();
    expect(pickComplianceProgram([a, b], src('b', 1, '2026-01-05'))?.meta.id).toBe('b');
    expect(pickComplianceProgram([a], null)?.meta.id).toBe('a');
    expect(pickComplianceProgram([a], src('other', 1, '2026-01-05'))).toBeNull();
    expect(pickComplianceProgram([], null)).toBeNull();
    expect(pickComplianceProgram(null, '{bad')).toBeNull();
  });

  it('readPlanComplianceInputs: читает программы/runtime/sidecar/сессии и сегодня; битый лог → []', () => {
    localStorage.clear();
    try {
      localStorage.setItem('he_user_programs', JSON.stringify([bbProgram('p-ui', [{ week: 1, sessions: 2 }])]));
      localStorage.setItem('he_pl_runtime', '{"days":[]}');
      localStorage.setItem('he_pl_runtime_src', '{"programId":"p-ui","week":1,"startDate":"2026-01-05"}');
      localStorage.setItem(
        'he_workout_log_v2',
        JSON.stringify([{ date: '2026-01-05', weekNumber: 1 }, { date: 'bad' }, { weekNumber: 2 }]),
      );
      const inputs = readPlanComplianceInputs();
      expect(inputs.programs.map((p) => p.meta.id)).toEqual(['p-ui']);
      expect(inputs.runtimeRaw).toBe('{"days":[]}');
      expect(inputs.runtimeSrcRaw).toContain('p-ui');
      expect(inputs.sessions).toEqual([{ date: '2026-01-05', weekNumber: 1 }]);
      expect(isIsoDate(inputs.today)).toBe(true);

      localStorage.setItem('he_workout_log_v2', '{broken');
      expect(readPlanComplianceInputs().sessions).toEqual([]);
    } finally {
      localStorage.clear();
    }
  });
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
