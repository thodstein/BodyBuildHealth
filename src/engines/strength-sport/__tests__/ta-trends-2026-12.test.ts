import { describe, it, expect } from 'vitest';
import {
  TRENDS_NOTE,
  TAPER_VOLATILITY_HEURISTIC_PCT,
  buildRecoveryTrends,
  buildRecoveryTrendsFromStorage,
  buildTrendsText,
  loadTrendsInputs,
  weeklyLoadVolatility,
} from '../strength-sport-trends.engine';
import type { StrengthSportWeek } from '../strength-sport.types';

describe('P1-12: тренды восстановления/сна/SRSS (advisory)', () => {
  it('агрегирует сон/чек-ин/HRV/sRPE и даёт дисклеймер «не автоправка»', () => {
    const r = buildRecoveryTrends({
      sleep: [
        { date: '2026-12-01', hours: 7 },
        { date: '2026-12-02', hours: 6.5 },
        { date: '2026-12-03', hours: 8 },
        { date: '2026-12-04', hours: 7.5 },
      ],
      checkins: [
        { date: '2026-12-01', eventFatigue: 4, grip: 4, back: 4, sleep: 4, appetite: 4 },
        { date: '2026-12-08', eventFatigue: 2, grip: 2, back: 2, sleep: 2, appetite: 2 },
      ],
      hrv: [55, 57, 53, 56, 58, 54, 56, 55],
      srpe: Array.from({ length: 10 }, (_, i) => ({
        date: `2026-12-${String(i + 1).padStart(2, '0')}`,
        load: 300 + i * 30,
      })),
    });
    expect(r.sleep.avgHours).toBeCloseTo(7.3, 1);
    expect(r.sleep.deltaHours).not.toBeNull();
    expect(r.checkins.points.length).toBe(2);
    expect(r.checkins.avgScore).toBeCloseTo(3, 1);
    expect(r.checkins.suggestDeloadCount).toBe(1);
    expect(r.hrv.mean).not.toBeNull();
    expect(r.hrv.zone).toBeTruthy();
    expect(r.srpe.acwr).not.toBeNull();
    expect(r.note).toBe(TRENDS_NOTE);
    expect(r.note).toContain('не меняются');
  });

  it('пустые данные → null-поля, без падений', () => {
    const r = buildRecoveryTrends({});
    expect(r.sleep.avgHours).toBeNull();
    expect(r.checkins.avgScore).toBeNull();
    expect(r.hrv.mean).toBeNull();
    expect(r.srpe.acwr).toBeNull();
    expect(r.warnings).toEqual([]);
    expect(buildTrendsText(r)).toContain('нет данных');
  });

  it('высокая sRPE-нагрузка → warning зоны ACWR (эвристика)', () => {
    const rising = Array.from({ length: 28 }, (_, i) => ({
      date: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
      load: 100 + i * 40,
    }));
    const r = buildRecoveryTrends({ srpe: rising });
    expect(r.srpe.acwr).not.toBeNull();
    if (r.srpe.acwr!.zone === 'dangerous' || r.srpe.acwr!.zone === 'caution') {
      expect(r.warnings.some((w) => w.includes('sRPE'))).toBe(true);
    }
  });

  it('реальный he_srpe_sessions: sRPE × durationMin → load; ACWR не null при ≥7 днях', () => {
    const srpe = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      sRPE: 8,
      durationMin: 45,
    }));
    const r = buildRecoveryTrends({ srpe });
    expect(r.srpe.points).toHaveLength(10);
    expect(r.srpe.points[0]).toMatchObject({ date: '2026-12-01', load: 360 });
    expect(r.srpe.points.every((p) => p.load === 360)).toBe(true);
    expect(r.srpe.acwr).not.toBeNull();
    expect(Number.isFinite(r.srpe.acwr!.ratio)).toBe(true);

    // RPE-алиасы + duration; load имеет приоритет над sRPE × durationMin.
    const r2 = buildRecoveryTrends({
      srpe: [
        { date: '2026-12-01', load: 500, sRPE: 8, durationMin: 45 },
        { date: '2026-12-02', rpe: 7, duration: 60 },
        { date: '2026-12-03', RPE: 6, durationMin: 30 },
      ],
    });
    expect(r2.srpe.points.map((p) => p.load)).toEqual([500, 420, 180]);

    // Один только sRPE/rpe без длительности — не нагрузка (пропуск).
    const r3 = buildRecoveryTrends({
      srpe: [
        { date: '2026-12-01', sRPE: 8 },
        { date: '2026-12-02', rpe: 7 },
        { date: '2026-12-03', RPE: 9, durationMin: 0 },
      ],
    });
    expect(r3.srpe.points).toEqual([]);
    expect(r3.srpe.acwr).toBeNull();
  });

  it('сортировка до slice: последние по дате записи даже при обратном порядке входа', () => {
    const sleep = Array.from({ length: 16 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      hours: i < 14 ? 5 : 9,
    })).reverse();
    const checkins = Array.from({ length: 15 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      eventFatigue: i < 13 ? 5 : 1,
      grip: i < 13 ? 5 : 1,
      back: i < 13 ? 5 : 1,
      sleep: i < 13 ? 5 : 1,
      appetite: i < 13 ? 5 : 1,
    })).reverse();
    const srpe = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      load: 100 + i * 10,
    })).reverse();

    const r = buildRecoveryTrends({ sleep, checkins, srpe });

    expect(r.sleep.points).toHaveLength(14);
    expect(r.sleep.points[0].date).toBe('2026-12-03');
    expect(r.sleep.points[13].date).toBe('2026-12-16');
    expect(r.sleep.avgHours).toBeCloseTo(5.6, 1);

    expect(r.checkins.points).toHaveLength(12);
    expect(r.checkins.points[0].date).toBe('2026-12-04');
    expect(r.checkins.points[11].date).toBe('2026-12-15');
    expect(r.checkins.points[11].score).toBeCloseTo(1, 5);
    expect(r.checkins.suggestDeloadCount).toBe(2);

    expect(r.srpe.points).toHaveLength(28);
    expect(r.srpe.points[0].date).toBe('2026-11-03');
    expect(r.srpe.points[27].date).toBe('2026-11-30');
    expect(r.srpe.points[0].load).toBe(120);
    expect(r.srpe.points[27].load).toBe(390);
  });

  it('календарные пропуски: дневные суммы с нулями в окне maxDate-27..maxDate, ≥7 дней → ACWR', () => {
    const srpe = [
      { date: '2026-12-01', sRPE: 6, durationMin: 60 },
      { date: '2026-12-03', sRPE: 7, durationMin: 60 },
      { date: '2026-12-05', sRPE: 8, durationMin: 45 },
      { date: '2026-12-08', sRPE: 6, durationMin: 50 },
      { date: '2026-12-10', sRPE: 7, durationMin: 55 },
      { date: '2026-12-12', sRPE: 8, durationMin: 40 },
      { date: '2026-12-15', sRPE: 6, durationMin: 60 },
    ];
    const r = buildRecoveryTrends({ srpe });
    expect(r.srpe.points).toHaveLength(7);
    expect(r.srpe.acwr).not.toBeNull();
    expect(r.srpe.acwr!.ratio).toBeGreaterThan(0);
    // <7 валидных дневных точек — ACWR не считается
    expect(buildRecoveryTrends({ srpe: srpe.slice(0, 6) }).srpe.acwr).toBeNull();
  });

  it('без валидных дат — fallback на последовательность load последних 28 записей', () => {
    const srpe = Array.from({ length: 10 }, (_, i) => ({ load: 200 + i * 20 }));
    const r = buildRecoveryTrends({ srpe });
    expect(r.srpe.points).toHaveLength(10);
    expect(r.srpe.points.map((p) => p.date)).toEqual(Array(10).fill(null));
    expect(r.srpe.acwr).not.toBeNull();
  });

  it('storage: читает he_sleep_diary/he_ss_checkin_v1/he_hrv_log/he_srpe_sessions и собирает отчёт', () => {
    const store: Record<string, string> = {
      he_sleep_diary: JSON.stringify([
        { date: '2026-12-01', hours: 7 },
        { date: '2026-12-02', hours: 7.5 },
      ]),
      he_ss_checkin_v1: JSON.stringify([
        { date: '2026-12-01', eventFatigue: 3, grip: 3, back: 3, sleep: 3, appetite: 3 },
      ]),
      he_hrv_log: JSON.stringify(
        [55, 57, 54, 56, 58, 53, 55, 56].map((hrvMs, i) => ({
          date: `2026-12-${String(i + 1).padStart(2, '0')}`,
          hrvMs,
        })),
      ),
      he_srpe_sessions: JSON.stringify([{ date: '2026-12-01', load: 300 }]),
    };
    const orig = (global as any).localStorage;
    (global as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => delete store[k],
    };
    try {
      const inp = loadTrendsInputs();
      expect(inp.sleep.length).toBe(2);
      expect(inp.checkins.length).toBe(1);
      const r = buildRecoveryTrendsFromStorage();
      expect(r.sleep.avgHours).toBeCloseTo(7.3, 1);
      expect(r.hrv.mean).not.toBeNull();
    } finally {
      (global as any).localStorage = orig;
    }
  });
});

describe('P1-12: волатильность объёма до тейпера (эвристика)', () => {
  const mkWeek = (week: number, tonnage: number, extra: Partial<StrengthSportWeek> = {}): StrengthSportWeek =>
    ({
      week,
      phase: 'accumulation',
      sessions: [],
      totalTonnage: tonnage,
      totalSets: 20,
      ...extra,
    }) as unknown as StrengthSportWeek;

  it('резкий перепад ≥35% в рабочих неделях → warning с номерами недель', () => {
    const weeks = [mkWeek(1, 10000), mkWeek(2, 11000), mkWeek(3, 17000), mkWeek(4, 9000, { taper: true })];
    const v = weeklyLoadVolatility(weeks);
    expect(v.high).toBe(true);
    expect(v.maxJumpPct).toBeGreaterThanOrEqual(TAPER_VOLATILITY_HEURISTIC_PCT);
    expect(v.fromWeek).toBe(2);
    expect(v.toWeek).toBe(3);
    expect(v.warning).toContain('эвристика');
    expect(v.warning).toContain('21 д');
  });

  it('ровные недели → high=false, warning=null', () => {
    const weeks = [mkWeek(1, 10000), mkWeek(2, 10500), mkWeek(3, 10100), mkWeek(4, 8000, { taper: true })];
    const v = weeklyLoadVolatility(weeks);
    expect(v.high).toBe(false);
    expect(v.warning).toBeNull();
  });

  it('мало недель/пусто → безопасный null', () => {
    expect(weeklyLoadVolatility([]).high).toBe(false);
    expect(weeklyLoadVolatility([mkWeek(1, 10000), mkWeek(2, 20000)]).warning).toBeNull();
    expect(weeklyLoadVolatility(undefined).maxJumpPct).toBeNull();
  });
});
