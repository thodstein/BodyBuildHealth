import { describe, expect, it } from 'vitest';
import {
  buildLoadHeatmap,
  buildLoadTrends,
  LOAD_TREND_WINDOWS,
  type HeatmapDay,
  type LoadHeatmapResult,
} from '../load-heatmap.engine';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';

const TODAY = '2026-03-15'; // воскресенье

function dayMap(r: LoadHeatmapResult): Map<string, HeatmapDay> {
  return new Map(r.days.map((d) => [d.date, d]));
}

function expectWeeksFlatten(r: LoadHeatmapResult): void {
  expect(r.weeks.flat().map((d) => d.date)).toEqual(r.days.map((d) => d.date));
  for (const week of r.weeks) {
    expect(week.length).toBeGreaterThan(0);
    expect(week.length).toBeLessThanOrEqual(7);
  }
}

describe('buildLoadHeatmap — пустые данные и окно', () => {
  it('пустой список: 182 дня, всё по нулям, недели разворачиваются в days', () => {
    const r = buildLoadHeatmap([], { today: TODAY });
    expect(r.days).toHaveLength(182);
    expect(r.days[0].date).toBe(shiftIsoDate(TODAY, -181));
    expect(r.days[181].date).toBe(TODAY);
    expect(r.days.every((d) => d.load === 0 && d.sessions === 0 && d.level === 0)).toBe(true);
    expect(r.maxLoad).toBe(0);
    expect(r.activeDays).toBe(0);
    expect(r.totalLoad).toBe(0);
    expect(r.streakDays).toBe(0);
    expectWeeksFlatten(r);
  });

  it('по умолчанию today — локальная сегодняшняя дата, дни последовательны', () => {
    const r = buildLoadHeatmap([]);
    expect(r.days).toHaveLength(182);
    expect(r.days[r.days.length - 1].date).toBe(localIsoDate());
    for (let i = 0; i < r.days.length; i++) {
      expect(r.days[i].date).toBe(shiftIsoDate(r.days[0].date, i));
    }
  });

  it('opts.days задаёт длину окна; days=1 → один день; некорректный days → дефолт 182', () => {
    const one = buildLoadHeatmap([{ date: TODAY, load: 100 }], { today: TODAY, days: 1 });
    expect(one.days).toHaveLength(1);
    expect(one.days[0]).toMatchObject({ date: TODAY, load: 100, sessions: 1, level: 4 });
    expect(one.maxLoad).toBe(100);
    expect(one.activeDays).toBe(1);
    expect(one.totalLoad).toBe(100);

    const week = buildLoadHeatmap([], { today: TODAY, days: 7 });
    expect(week.days).toHaveLength(7);
    expect(week.days[0].date).toBe('2026-03-09');
    expect(week.days[6].date).toBe(TODAY);

    const bad = buildLoadHeatmap([], { today: TODAY, days: Number.NaN });
    expect(bad.days).toHaveLength(182);

    const zero = buildLoadHeatmap([], { today: TODAY, days: 0 });
    expect(zero.days).toHaveLength(1);
  });
});

describe('buildLoadHeatmap — агрегация и sessionLoad', () => {
  it('агрегирует сессии одного дня; load отсутствует → sessionLoad(sRPE, durationMin); явный load приоритетнее', () => {
    const r = buildLoadHeatmap(
      [
        { date: '2026-03-15', load: 120 },
        { date: '2026-03-15', load: 80 },
        { date: '2026-03-14', sRPE: 8, durationMin: 45 }, // 360
        { date: '2026-03-14', load: 40, sRPE: 10, durationMin: 90 }, // явный load 40, не 900
        { date: '2026-03-13' }, // нет ни load, ни sRPE/длительности → не активность
      ],
      { today: TODAY, days: 7 },
    );

    const m = dayMap(r);
    expect(m.get('2026-03-15')).toMatchObject({ load: 200, sessions: 2, level: 2 }); // 200/400 = 50%
    expect(m.get('2026-03-14')).toMatchObject({ load: 400, sessions: 2, level: 4 });
    expect(m.get('2026-03-13')).toMatchObject({ load: 0, sessions: 0, level: 0 });
    expect(r.activeDays).toBe(2);
    expect(r.maxLoad).toBe(400);
    expect(r.totalLoad).toBe(600);
  });

  it('отрицательные load/sRPE/длительность клампятся в 0 и не считаются активностью', () => {
    const r = buildLoadHeatmap(
      [
        { date: TODAY, load: -100 },
        { date: '2026-03-14', sRPE: -5, durationMin: 60 },
        { date: '2026-03-13', sRPE: 8, durationMin: -30 },
      ],
      { today: TODAY, days: 7 },
    );
    expect(r.totalLoad).toBe(0);
    expect(r.maxLoad).toBe(0);
    expect(r.activeDays).toBe(0);
    expect(r.streakDays).toBe(0);
    expect(r.days.every((d) => d.load === 0 && d.level === 0 && d.sessions === 0)).toBe(true);
  });
});

describe('buildLoadHeatmap — уровни 0..4', () => {
  it('пороги 25/50/75% от максимума окна: ≤25→1, ≤50→2, ≤75→3, >75→4', () => {
    const loads = [0, 100, 101, 200, 201, 300, 301, 400]; // max = 400
    const sessions = loads.map((load, i) => ({
      date: shiftIsoDate(TODAY, i - (loads.length - 1)),
      load,
    }));
    const r = buildLoadHeatmap(sessions, { today: TODAY, days: 8 });
    expect(r.maxLoad).toBe(400);
    expect(r.days.map((d) => d.level)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
    expect(r.days[0]).toMatchObject({ load: 0, sessions: 0 });
    expect(r.days[7]).toMatchObject({ load: 400, sessions: 1 });
    expect(r.activeDays).toBe(7);
  });

  it('maxLoad <= 0 → все уровни 0', () => {
    const r = buildLoadHeatmap(
      [
        { date: TODAY, load: 0 },
        { date: '2026-03-14', load: -5 },
      ],
      { today: TODAY, days: 3 },
    );
    expect(r.maxLoad).toBe(0);
    expect(r.days.map((d) => d.level)).toEqual([0, 0, 0]);
  });
});

describe('buildLoadHeatmap — streakDays', () => {
  it('серия активных дней подряд, заканчивающаяся сегодня', () => {
    const active = (date: string) => ({ date, load: 100 });

    // сегодня и вчера активны, позавчера — нет → 2
    expect(buildLoadHeatmap([active('2026-03-15'), active('2026-03-14')], { today: TODAY, days: 7 }).streakDays).toBe(
      2,
    );

    // сегодня неактивно → 0, даже если вчера и позавчера активны
    expect(buildLoadHeatmap([active('2026-03-14'), active('2026-03-13')], { today: TODAY, days: 7 }).streakDays).toBe(
      0,
    );

    // только сегодня → 1
    expect(buildLoadHeatmap([active(TODAY)], { today: TODAY, days: 7 }).streakDays).toBe(1);

    // все 7 дней окна активны → 7
    const all = Array.from({ length: 7 }, (_, i) => active(shiftIsoDate(TODAY, i - 6)));
    expect(buildLoadHeatmap(all, { today: TODAY, days: 7 }).streakDays).toBe(7);

    // сессия вне окна не продлевает серию
    expect(
      buildLoadHeatmap([active(TODAY), active(shiftIsoDate(TODAY, -7))], { today: TODAY, days: 7 }).streakDays,
    ).toBe(1);
  });
});

describe('buildLoadHeatmap — валидация дат и недели', () => {
  it('невалидные, будущие и внеоконные даты игнорируются', () => {
    const r = buildLoadHeatmap(
      [
        { date: 'invalid', load: 500 },
        { date: '2026-02-31', load: 500 },
        { date: '2026-03-01', load: 500 }, // вне окна 7 дней (03-09..03-15)
        { date: '2026-03-16', load: 500 }, // будущее
        { date: '2026-03-15', load: 50 },
      ],
      { today: TODAY, days: 7 },
    );
    expect(r.days).toHaveLength(7);
    expect(r.days[0].date).toBe('2026-03-09');
    expect(r.days[6].date).toBe(TODAY);
    expect(r.totalLoad).toBe(50);
    expect(r.activeDays).toBe(1);
    expect(r.maxLoad).toBe(50);
    expect(r.days[6].level).toBe(4);
  });

  it('недели — календарные с понедельника; крайние недели могут быть неполными; flatten = days', () => {
    // 14 дней, заканчиваются в воскресенье: ровно две полные недели Пн–Вс.
    const twoWeeks = buildLoadHeatmap([], { today: TODAY, days: 14 });
    expect(twoWeeks.weeks.map((w) => w.length)).toEqual([7, 7]);
    expect(twoWeeks.weeks[0][0].date).toBe('2026-03-02'); // понедельник
    expect(twoWeeks.weeks[1][0].date).toBe('2026-03-09'); // понедельник
    expect(twoWeeks.weeks[0][6].date).toBe('2026-03-08'); // воскресенье
    expect(twoWeeks.weeks[1][6].date).toBe(TODAY);
    expectWeeksFlatten(twoWeeks);

    // 10 дней, заканчиваются в воскресенье: первая неделя неполная (Пт–Вс), вторая полная.
    const tenDays = buildLoadHeatmap([], { today: TODAY, days: 10 });
    expect(tenDays.weeks.map((w) => w.length)).toEqual([3, 7]);
    expect(tenDays.weeks[0][0].date).toBe('2026-03-06'); // пятница
    expect(tenDays.weeks[1][0].date).toBe('2026-03-09'); // понедельник
    expectWeeksFlatten(tenDays);
  });

  it('детерминирован и не мутирует вход', () => {
    const sessions = [
      { date: '2026-03-15', sRPE: 8, durationMin: 60 },
      { date: '2026-03-14', load: 250 },
    ];
    const snapshot = JSON.stringify(sessions);
    const a = buildLoadHeatmap(sessions, { today: TODAY, days: 14 });
    const b = buildLoadHeatmap(sessions, { today: TODAY, days: 14 });
    expect(b).toEqual(a);
    expect(JSON.stringify(sessions)).toBe(snapshot);
    expectWeeksFlatten(a);
  });
});

describe('buildLoadTrends — тренды 7/28/84 дня', () => {
  const at = (offset: number, load: number, sessions?: number) => {
    const row: { date: string; load: number; sessions?: number } = { date: shiftIsoDate(TODAY, offset), load };
    if (sessions !== undefined) row.sessions = sessions;
    return row;
  };

  it('суммы, сессии, активные дни и avgPerWeek по границам окон (включительно, без будущего и вне окна)', () => {
    const r = buildLoadTrends(
      [
        at(0, 100, 2), // сегодня
        at(-6, 50, 1), // первый день 7-дневного окна
        at(-7, 200, 1), // вне 7, внутри 28
        at(-27, 300, 3), // первый день 28-дневного окна
        at(-28, 400, 1), // вне 28, внутри 84
        at(-83, 500, 2), // первый день 84-дневного окна
        at(-84, 600, 1), // вне всех окон
        at(1, 700, 1), // будущее — игнорируется
      ],
      TODAY,
    );

    expect(r.windows.map((w) => w.days)).toEqual([7, 28, 84]);
    expect(r.windows[0]).toEqual({ days: 7, load: 150, sessions: 3, avgPerWeek: 150, activeDays: 2 });
    expect(r.windows[1]).toEqual({ days: 28, load: 650, sessions: 7, avgPerWeek: 162.5, activeDays: 4 });
    expect(r.windows[2]).toEqual({ days: 84, load: 1550, sessions: 10, avgPerWeek: 129.2, activeDays: 6 });
    expect(LOAD_TREND_WINDOWS).toEqual([7, 28, 84]);
  });

  it('пустой/мусорный вход и невалидная today — честные нули без NaN', () => {
    const garbage = [
      null,
      42,
      { date: 'bad', load: 100 },
      { date: '2026-02-31', load: 100 },
      { date: TODAY, load: Number.NaN },
      { date: TODAY, load: Number.POSITIVE_INFINITY },
      { date: TODAY, load: -50 },
      { date: TODAY },
    ];
    const cases = [
      buildLoadTrends([], TODAY),
      buildLoadTrends(null, TODAY),
      buildLoadTrends(undefined, TODAY),
      buildLoadTrends('garbage' as unknown as []),
      buildLoadTrends(garbage as never, TODAY),
      buildLoadTrends([{ date: TODAY, load: 100 }], 'not-a-date'),
      buildLoadTrends([{ date: TODAY, load: 100 }], ''),
    ];
    for (const r of cases) {
      expect(r.windows.map((w) => w.days)).toEqual([7, 28, 84]);
      for (const w of r.windows) {
        expect(w).toMatchObject({ load: 0, sessions: 0, avgPerWeek: 0, activeDays: 0 });
        for (const v of [w.load, w.sessions, w.avgPerWeek, w.activeDays]) {
          expect(Number.isFinite(v)).toBe(true);
        }
      }
    }
  });

  it('без sessions день с нагрузкой = 1 сессия; дубли дат — один активный день; нулевая нагрузка игнорируется', () => {
    const r = buildLoadTrends(
      [
        { date: TODAY, load: 60 },
        { date: TODAY, load: 40, sessions: 2 },
        { date: shiftIsoDate(TODAY, -1), load: 30 },
        { date: shiftIsoDate(TODAY, -2), load: 0, sessions: 5 },
        { date: shiftIsoDate(TODAY, -3), load: -10, sessions: 1 },
        { date: shiftIsoDate(TODAY, -4), load: 70, sessions: 0 },
      ],
      TODAY,
    );
    // today: 60 (1 сессия) + 40 (2) = 100/3; -1: 30/1; -4: 70 (sessions=0 → 1); итого 200 AU, 5 сессий, 3 активных дня.
    expect(r.windows[0]).toEqual({ days: 7, load: 200, sessions: 5, avgPerWeek: 200, activeDays: 3 });
  });

  it('принимает дни buildLoadHeatmap (HeatmapDay[]) и окна совпадают с ручным расчётом', () => {
    const heatmap = buildLoadHeatmap(
      [
        { date: TODAY, load: 120 },
        { date: shiftIsoDate(TODAY, -3), load: 80 },
        { date: shiftIsoDate(TODAY, -10), load: 500 },
        { date: shiftIsoDate(TODAY, -40), load: 900 },
        { date: shiftIsoDate(TODAY, -100), load: 400 }, // вне 84-дневного окна
      ],
      { today: TODAY, days: 182 },
    );
    const r = buildLoadTrends(heatmap.days, TODAY);
    const [w7, w28, w84] = r.windows;
    expect(w7).toMatchObject({ load: 200, sessions: 2, activeDays: 2, avgPerWeek: 200 });
    expect(w28).toMatchObject({ load: 700, sessions: 3, activeDays: 3, avgPerWeek: 175 });
    expect(w84).toMatchObject({ load: 1600, sessions: 4, activeDays: 4, avgPerWeek: 133.3 });
  });

  it('детерминирован и не мутирует вход', () => {
    const loads = [
      { date: TODAY, load: 100, sessions: 2 },
      { date: shiftIsoDate(TODAY, -10), load: 50 },
    ];
    const snapshot = JSON.stringify(loads);
    const a = buildLoadTrends(loads, TODAY);
    const b = buildLoadTrends(loads, TODAY);
    expect(b).toEqual(a);
    expect(JSON.stringify(loads)).toBe(snapshot);
  });
});
