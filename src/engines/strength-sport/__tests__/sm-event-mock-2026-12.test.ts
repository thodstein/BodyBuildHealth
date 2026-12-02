/**
 * sm-event-mock-2026-12.test.ts — mock-старт стронга = симуляция ИВЕНТОВ.
 * Проверяем границу: сильная mock-неделя стронга не «IWF 3+3» и не
 * «соревновательный контекст», а соревновательный день по ивентам:
 * - сводка plan.strongmanMock строится из ФАКТИЧЕСКИХ сетов mock-недели;
 * - сессии шаблона не заменяются и не добавляются;
 * - fallback-проекция «по ПМ» не подменяет фактические веса, если ивенты есть;
 * - ТА не получает strongmanMock, IWF mockMeet не сломан.
 */
import { describe, it, expect } from 'vitest';
import { SS_SM_PEAK_8 } from '../../../data/ss-cycles/ss-sm-peak-8';
import { SS_SM_PEAK_4 } from '../../../data/ss-cycles/ss-sm-peak-4';
import { SS_SM_START_12 } from '../../../data/ss-cycles/ss-sm-start-12';
import { SS_SM_CUBE_12 } from '../../../data/ss-cycles/ss-sm-cube-12';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthSportReport } from '../strength-sport-finalize.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { buildStrongmanMock, buildStrongmanMockFromWeek } from '../strength-sport-sm-mock.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { basePmFor } from '../strength-sport-pool.engine';
import type { StrengthSportWeek, StrengthSportWorkMax } from '../strength-sport.types';

const SM_WM: StrengthSportWorkMax = {
  logPress: 100,
  overheadPress: 70, // лог должен считаться от logPress, не от жима стоя
  deadlift: 250,
  axleDeadlift: 260,
  yokeWalk: 300,
  farmersWalk: 140,
  atlasStone: 150,
  circusDbPress: 60,
};

const inputFor = (mode: string, over: any = {}) =>
  ({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 4,
    workMax: SM_WM,
    equipment: ['barbell', 'other'], // спец-снаряды есть → без fallback-коэффов
    ...over,
  }) as any;

const mockEventIdsOfPull = (): string[] => SS_SM_PEAK_8.weeks[6].flatMap((d) => d.exercises.map((e) => e.id));

describe('buildStrongmanMock (fallback-проекция по ПМ)', () => {
  it('peak-8 mock-неделя: max с 3 попытками, лестница камней, переноски/медли, без ТА-движений', () => {
    const mock = buildStrongmanMock(SM_WM, mockEventIdsOfPull(), 'balanced')!;
    expect(mock).toBeTruthy();
    expect(mock.events.length).toBeLessThanOrEqual(6);

    // max-события идут первыми (приоритет max → камни → переноски → медли)
    const first = mock.events[0];
    expect(first.kind).toBe('max');

    const log = mock.events.find((e) => e.id === 'log_press')!;
    expect(log.kind).toBe('max');
    expect(log.pm).toBe(100); // logPress, а не overheadPress 70
    expect(log.attempts!.length).toBe(3);
    expect(log.attempts![0]).toBeLessThan(log.attempts![1]);
    expect(log.attempts![1]).toBeLessThan(log.attempts![2]);
    expect(log.attempts![2]).toBe(100); // третья = 100% ПМ лога при balanced

    const ladder = mock.events.find((e) => e.kind === 'ladder')!;
    expect(ladder).toBeTruthy();
    expect(ladder.id).toBe('atlas_stone_load');
    expect(ladder.ladder!.length).toBe(5);
    expect(ladder.ladder![4]).toBe(150); // 100% ПМ камня

    expect(mock.events.some((e) => e.kind === 'carry' || e.kind === 'medley')).toBe(true);
    expect(mock.events.map((e) => e.id)).not.toContain('snatch');
    expect(mock.events.map((e) => e.id)).not.toContain('clean_and_jerk');
    expect(mock.note).toMatch(/Проекция по ПМ/);
    expect(mock.week).toBeUndefined();
  });

  it('не больше 6 событий и только известные ивенты', () => {
    const ids = [...mockEventIdsOfPull(), 'snatch', 'clean_and_jerk', 'bogus_event'];
    const mock = buildStrongmanMock(SM_WM, ids)!;
    expect(mock.events.length).toBeLessThanOrEqual(6);
    for (const e of mock.events) {
      expect(['max', 'reps', 'carry', 'ladder', 'medley']).toContain(e.kind);
    }
    expect(mock.events.map((e) => e.id)).not.toContain('bogus_event');
  });
});

describe('buildStrongmanMockFromWeek (фактическая mock-неделя)', () => {
  it('max-попытки берутся из синглов недели, третью попытку не выдумывает', () => {
    const week = {
      week: 5,
      phase: 'peaking',
      sessions: [
        {
          day: 1,
          week: 5,
          sessionTag: 'overhead_day',
          character: 'тяж',
          exercises: [
            {
              id: 'log_press',
              name: 'Лог',
              group: 'strongman',
              pattern: 'vertical_push',
              role: 'primary',
              character: 'тяж',
              sets: 2,
              reps: '1',
              rir: 1,
              weight: 100,
              workSets: [
                { reps: 1, rir: 1, weight: 90, pct: 90 },
                { reps: 1, rir: 1, weight: 100, pct: 100 },
              ],
            },
          ],
        },
      ],
    } as unknown as StrengthSportWeek;
    const mock = buildStrongmanMockFromWeek(week, SM_WM, 'balanced')!;
    expect(mock.week).toBe(5);
    const log = mock.events.find((e) => e.id === 'log_press')!;
    expect(log.kind).toBe('max');
    expect(log.attempts).toEqual([90, 100]);
    expect(log.weight).toBe(100);
    expect(log.pct).toBe(100);
    expect(mock.note).toMatch(/фактические сеты недели/);
  });

  it('неделя без ивентов с весом → null (caller решает про проекцию)', () => {
    const week = {
      week: 1,
      phase: 'accumulation',
      sessions: [
        {
          day: 1,
          week: 1,
          sessionTag: 'squat_day',
          character: 'тяж',
          exercises: [
            {
              id: 'back_squat',
              name: 'Присед',
              group: 'legs',
              pattern: 'squat',
              role: 'primary',
              character: 'тяж',
              sets: 1,
              reps: '5',
              rir: 3,
              weight: 100,
              workSets: [{ reps: 5, rir: 3, weight: 100, pct: 70 }],
            },
          ],
        },
      ],
    } as unknown as StrengthSportWeek;
    expect(buildStrongmanMockFromWeek(week, SM_WM)).toBeNull();
  });
});

describe('интеграция: peak-8, mock-неделя 7', () => {
  const plan = buildSSCyclePlan('ss-sm-peak-8', inputFor('strongman', { weeks: 8, daysPerWeek: 4 }), {
    cycleMode: 'faithful',
  });

  it('сессии mock-недели не заменены (4 дня, все ивенты на месте, нет mock_meet)', () => {
    const week = plan.weeksData[6];
    expect(week.sessions.length).toBe(SS_SM_PEAK_8.weeks[6].length);
    expect(week.sessions.some((s) => s.sessionTag === 'mock_meet')).toBe(false);
    const ids = week.sessions.flatMap((s) => s.exercises.map((e) => e.id));
    for (const id of [
      'log_press',
      'deadlift_max',
      'circus_db_medley',
      'farmers_walk_heavy',
      'sandbag_load',
      'atlas_stone_load',
      'car_deadlift_18',
      'keg_over_bar',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('plan.strongmanMock — из фактических весов недели, mockMeet пуст', () => {
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.strongmanMock).toBeTruthy();
    const mock = plan.strongmanMock!;
    const week = plan.weeksData[6];
    const all = week.sessions.flatMap((s) => s.exercises);

    const log = mock.events.find((e) => e.id === 'log_press')!;
    expect(log.kind).toBe('max');
    expect(log.pm).toBe(100); // logPress
    expect(log.attempts!.length).toBe(3);
    expect(log.attempts).toEqual(all.find((e) => e.id === 'log_press')!.workSets.map((s) => s.weight));
    expect(log.attempts![0]).toBeLessThan(log.attempts![1]);
    expect(log.attempts![1]).toBeLessThan(log.attempts![2]);

    // у deadlift_max в неделе только 2 сингла — ровно 2 попытки
    const dl = mock.events.find((e) => e.id === 'deadlift_max')!;
    expect(dl.kind).toBe('max');
    expect(dl.attempts!.length).toBe(2);
    expect(dl.attempts).toEqual(all.find((e) => e.id === 'deadlift_max')!.workSets.map((s) => s.weight));

    // камни — лестница/серия из весов недели, переноски — из недели
    const stones = mock.events.find((e) => e.id === 'atlas_stone_load')!;
    expect(['ladder', 'max']).toContain(stones.kind);
    const carries = mock.events.filter((e) => e.kind === 'carry').map((e) => e.id);
    expect(carries.length).toBeGreaterThan(0);
    expect(mock.events.some((e) => e.kind === 'medley')).toBe(true);

    // фактическая сводка, а не проекция
    expect(mock.note).not.toMatch(/Проекция по ПМ/);
    expect(mock.note).toMatch(/не IWF 3\+3/);
    expect(mock.events.map((e) => e.id)).not.toContain('snatch');
    expect(mock.events.map((e) => e.id)).not.toContain('clean_and_jerk');
    expect(plan.rationale.join(' ')).toMatch(/Mock-неделя 7: симуляция ивентов/);
    expect(plan.rationale.join(' ')).toMatch(/не IWF 3\+3/);
  });

  it('отчёт: строка «Mock-старт (стронг)» с весами ивентов и пометкой «не IWF»', () => {
    const report = buildStrengthSportReport(plan);
    expect(report).toMatch(/Mock-старт \(стронг\):/);
    expect(report).toMatch(/сумма [\d.]+кг/);
    expect(report).toMatch(/симуляция ивентов по факту mock-недели/);
    expect(report).toMatch(/не IWF/);
  });

  it('finalize: план.strongmanMock пересобран из ФИНАЛЬНОЙ недели 7 (week 7), веса = фактические workSets', () => {
    const final = finalizeStrengthSportPlan(
      buildSSCyclePlan('ss-sm-peak-8', inputFor('strongman', { weeks: 8, daysPerWeek: 4 }), {
        cycleMode: 'faithful',
      }),
    );
    expect(final.strongmanMock?.week).toBe(7);
    const week = final.weeksData[6];
    expect(week.week).toBe(final.strongmanMock!.week);
    const all = week.sessions.flatMap((s) => s.exercises);
    for (const e of final.strongmanMock!.events) {
      if (e.kind === 'medley') continue; // последовательность ссылается на carry-события
      const ex = all.find((x) => x.id === e.id);
      expect(ex, e.id).toBeTruthy();
      if (e.kind === 'max') {
        const singles = [
          ...new Set(ex!.workSets.filter((s) => Number(s.reps) === 1 && Number(s.pct) >= 90).map((s) => s.weight)),
        ]
          .sort((a, b) => a - b)
          .slice(0, 3);
        expect(e.attempts, e.id).toEqual(singles);
      } else if (e.kind === 'ladder') {
        expect(e.ladder, e.id).toEqual([...new Set(ex!.workSets.map((s) => s.weight))]);
      } else {
        expect(e.weight, e.id).toBe(ex!.workSets[0].weight);
      }
    }
  });
});

describe('интеграция: peak-4, mock-неделя 3 (ивенты на повторы/время)', () => {
  const plan = buildSSCyclePlan('ss-sm-peak-4', inputFor('strongman', { weeks: 4, daysPerWeek: 4 }), {
    cycleMode: 'faithful',
  });

  it('reps/carry/ladder из фактических весов недели, сессии не тронуты', () => {
    const week = plan.weeksData[2];
    expect(week.sessions.length).toBe(SS_SM_PEAK_4.weeks[2].length);
    expect(week.sessions.some((s) => s.sessionTag === 'mock_meet')).toBe(false);

    const mock = plan.strongmanMock!;
    const all = week.sessions.flatMap((s) => s.exercises);

    const dl = mock.events.find((e) => e.id === 'deadlift')!;
    expect(dl.kind).toBe('reps');
    expect(dl.reps).toBe(8);
    expect(dl.weight).toBe(all.find((e) => e.id === 'deadlift')!.workSets[0].weight);
    expect(dl.pct).toBe(all.find((e) => e.id === 'deadlift')!.workSets[0].pct);

    const log = mock.events.find((e) => e.id === 'log_press')!;
    expect(log.kind).toBe('reps');
    expect(log.reps).toBe(6);
    expect(log.timeCapS).toBe(60);

    const carries = mock.events.filter((e) => e.kind === 'carry').map((e) => e.id);
    expect(carries).toContain('farmers_walk_heavy');
    expect(carries).toContain('yoke_walk');
    const farmers = mock.events.find((e) => e.id === 'farmers_walk_heavy')!;
    expect(farmers.weight).toBe(all.find((e) => e.id === 'farmers_walk_heavy')!.workSets[0].weight);
    expect(farmers.distanceM).toBe(20);
    expect(farmers.timeCapS).toBe(60);

    const stones = mock.events.find((e) => e.id === 'atlas_stone_load')!;
    expect(stones.kind).toBe('ladder');
    expect(stones.ladder).toEqual([all.find((e) => e.id === 'atlas_stone_load')!.workSets[0].weight]);
  });
});

describe('все стронг-циклы с mock-неделей: сводка есть, сессии не тронуты', () => {
  const cases: Array<{ id: string; tpl: typeof SS_SM_PEAK_8; mockWeek: number }> = [
    { id: 'ss-sm-start-12', tpl: SS_SM_START_12, mockWeek: 11 },
    { id: 'ss-sm-cube-12', tpl: SS_SM_CUBE_12, mockWeek: 11 },
    { id: 'ss-sm-peak-4', tpl: SS_SM_PEAK_4, mockWeek: 3 },
    { id: 'ss-sm-peak-8', tpl: SS_SM_PEAK_8, mockWeek: 7 },
  ];
  for (const c of cases) {
    it(`${c.id}: неделя ${c.mockWeek}`, () => {
      const plan = buildSSCyclePlan(c.tpl, inputFor('strongman', { weeks: c.tpl.meta.weeks, daysPerWeek: 4 }), {
        cycleMode: 'faithful',
      });
      expect(plan.strongmanMock).toBeTruthy();
      expect(plan.strongmanMock!.events.length).toBeGreaterThan(0);
      expect(plan.mockMeet ?? null).toBeNull();
      const week = plan.weeksData[c.mockWeek - 1];
      expect(week.sessions.length).toBe(c.tpl.weeks[c.mockWeek - 1].length);
      expect(week.sessions.some((s) => s.sessionTag === 'mock_meet')).toBe(false);
      expect(plan.strongmanMock!.events.map((e) => e.id)).not.toContain('snatch');
    });
  }
});

describe('ТА и гибрид не получают стронг-mock', () => {
  it('ss-ta-complete-12: strongmanMock пуст, mockMeet (IWF 3+3) на месте', () => {
    const plan = buildSSCyclePlan(
      'ss-ta-complete-12',
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 12,
        daysPerWeek: 5,
        workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
        equipment: ['barbell', 'other'],
      } as any,
      { cycleMode: 'faithful' },
    );
    expect(plan.strongmanMock ?? null).toBeNull();
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.snatch.length).toBe(3);
    expect(plan.mockMeet!.cleanJerk.length).toBe(3);
    expect(plan.rationale.join(' ')).toMatch(/Mock-неделя 11/);
    // финализатор не должен «подарить» ТА-плану стронг-mock
    const finalTa = finalizeStrengthSportPlan(plan);
    expect(finalTa.strongmanMock ?? null).toBeNull();
    expect(finalTa.mockMeet).toBeTruthy();
  });

  it('гибридный цикл: strongmanMock undefined (гибрид — не стронг-старт)', () => {
    const plan = buildSSCyclePlan('ss-hb-peak-6', inputFor('hybrid', { weeks: 6, daysPerWeek: 4 }), {
      cycleMode: 'faithful',
    });
    expect(plan.strongmanMock ?? null).toBeNull();
  });
});

describe('buildStrongmanMockFromWeek: заявки — уникальные веса', () => {
  it('3×1 @90% + 1 @92% → attempts [90%, 92%], топ-сет не теряется', () => {
    const week = {
      week: 11,
      phase: 'peaking',
      sessions: [
        {
          day: 1,
          sessionTag: 'deadlift_day',
          character: 'тяж',
          exercises: [
            {
              id: 'deadlift',
              name: 'Становая',
              group: 'back',
              pattern: 'hinge',
              role: 'primary',
              character: 'тяж',
              sets: 4,
              reps: '1',
              rir: 1,
              weight: 0,
              workSets: [
                { reps: 1, weight: 225, pct: 90, rir: 1 },
                { reps: 1, weight: 225, pct: 90, rir: 1 },
                { reps: 1, weight: 225, pct: 90, rir: 1 },
                { reps: 1, weight: 230, pct: 92, rir: 1 },
              ],
            },
          ],
        },
      ],
    } as unknown as StrengthSportWeek;

    const mock = buildStrongmanMockFromWeek(week, { deadlift: 250 }, 'balanced')!;
    const dl = mock.events.find((e) => e.id === 'deadlift')!;
    expect(dl.attempts).toEqual([225, 230]);
    expect(dl.pct).toBe(92);
  });
});

describe('refreshStrengthSportDerived: ручная правка сетов', () => {
  it('правка сета в mock-неделе стронга обновляет strongmanMock', () => {
    const plan = finalizeStrengthSportPlan(
      buildSSCyclePlan('ss-sm-peak-8', inputFor('strongman', { weeks: 8, daysPerWeek: 4 }), {
        cycleMode: 'faithful',
      }),
    );
    const log = plan.weeksData[6].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'log_press')!;
    log.workSets[0] = { ...log.workSets[0], weight: 123, pct: 95 };

    refreshStrengthSportDerived(plan);
    expect(plan.strongmanMock!.events.find((e) => e.id === 'log_press')!.attempts).toContain(123);
  });

  it('ТА: изменение workMax пересобирает wlMeetPlan', () => {
    const plan = finalizeStrengthSportPlan(
      buildSSCyclePlan(
        'ss-ta-complete-12',
        {
          mode: 'weightlifting',
          goal: 'strength',
          level: 'intermediate',
          weeks: 12,
          daysPerWeek: 5,
          workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
          equipment: ['barbell', 'other'],
        } as any,
        { cycleMode: 'faithful' },
      ),
    );
    const before = plan.wlMeetPlan!.total;
    plan.workMax.snatch = 90;
    refreshStrengthSportDerived(plan);
    expect(plan.wlMeetPlan!.total).toBeGreaterThan(before);
  });
});

describe('basePmFor: event-specific max', () => {
  it('log_press → logPress, axle_deadlift → axleDeadlift, deadlift_max → deadlift', () => {
    const wm = {
      logPress: 100,
      overheadPress: 70,
      deadlift: 200,
      axleDeadlift: 220,
      carDeadlift: 240,
    } as any;
    expect(basePmFor('log_press', wm)).toBe(100);
    expect(basePmFor('axle_deadlift', wm)).toBe(220);
    expect(basePmFor('car_deadlift_18', wm)).toBe(240);
    expect(basePmFor('deadlift_max', wm)).toBe(200);
    expect(basePmFor('deadlift', wm)).toBe(200);

    const wm2 = {
      deadlift: 200,
      axleDeadlift: 220,
      carDeadlift: 240,
      logPress: 100,
      overheadPress: 70,
      frontSquat: 100,
      backSquat: 150,
      cleanJerk: 120,
      frameCarry: 130,
      farmersWalk: 140,
      husafellCarry: 150,
      atlasStone: 160,
      sandbagLoad: 170,
      bench: 110,
    } as any;
    // front_squat_clean_grip — присед, а не взятие: свой frontSquat сильнее cleanJerk.
    expect(basePmFor('front_squat_clean_grip', wm2)).toBe(100);
    expect(basePmFor('front_squat', wm2)).toBe(100);
    // Каждый carry/stone читает СВОЙ максимум, а не соседний.
    expect(basePmFor('frame_carry', wm2)).toBe(130);
    expect(basePmFor('husafell_carry', wm2)).toBe(150);
    expect(basePmFor('sandbag_load', wm2)).toBe(170);
    expect(basePmFor('sandbag_shoulder', wm2)).toBe(170);
    expect(basePmFor('bench_bar', wm2)).toBe(110);
  });
});

describe('параметрический стронг-пик: проекция ивентов по ПМ', () => {
  it('buildStrengthSportPlan с датой старта даёт strongmanMock-проекцию, не IWF mockMeet', () => {
    const plan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 4,
      workMax: SM_WM,
      competitionDate: '2027-01-15',
      equipment: ['barbell', 'other'],
    } as any);

    expect(plan.strongmanMock).toBeTruthy();
    expect(plan.strongmanMock!.events.length).toBeGreaterThan(0);
    expect(plan.strongmanMock!.note).toMatch(/Проекция по ПМ/);
    // У параметрического плана нет mock-недели, поэтому week не выставляется.
    expect(plan.strongmanMock!.week).toBeUndefined();
    expect(plan.mockMeet ?? null).toBeNull();

    const ids = plan.strongmanMock!.events.map((e) => e.id);
    expect(ids.length).toBeLessThanOrEqual(6);
    expect(ids).not.toContain('snatch');
    expect(ids).not.toContain('clean_and_jerk');
    expect(plan.rationale.join(' ')).toMatch(/Mock-старт \(стронг\)/);

    const report = buildStrengthSportReport(plan);
    expect(report).toMatch(/проекция по ПМ/);
    expect(report).not.toMatch(/по факту mock-недели/);
  });
});
