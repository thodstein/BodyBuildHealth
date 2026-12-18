/**
 * ta-plan-intensity-2026-12.test.ts — профиль интенсивности плана ТА/стронга (волна 10).
 * Проверяет экспорт bandForPct, сборку профиля по workSets[].pct (зоны аналитики журнала,
 * ср./max % ПМ по неделям), детерминизм, отсутствие мутаций, ручной расчёт и честный текст.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import {
  bandForPct,
  plannedPctForLogEntry,
  sessionLogAnalytics,
  type SessionAnalyticsBandId,
  type SSessionSetLog,
} from '../strength-sport-session-runner.engine';
import {
  buildPlanIntensity,
  buildPlanIntensityFact,
  formatPlanIntensityFactText,
  formatPlanIntensityText,
  type PlanIntensityWeek,
} from '../strength-sport-plan-intensity.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const ALL_BANDS: SessionAnalyticsBandId[] = ['<70', '70-80', '80-90', '>=90', 'unknown'];

const BUILDER_INPUT = {
  mode: 'weightlifting' as const,
  goal: 'strength' as const,
  level: 'intermediate' as const,
  weeks: 3,
  daysPerWeek: 2,
  sex: 'male' as const,
  bodyweight: 80,
  workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 120, deadlift: 180, overheadPress: 70 },
  startDate: '2026-03-01',
  competitionDate: '2026-04-15',
};

function manualWeeks(plan: StrengthSportPlan): PlanIntensityWeek[] {
  return plan.weeksData.map((wk) => {
    let sets = 0;
    let setsWithPct = 0;
    let sum = 0;
    let max: number | null = null;
    const byBand: Record<SessionAnalyticsBandId, number> = {
      '<70': 0,
      '70-80': 0,
      '80-90': 0,
      '>=90': 0,
      unknown: 0,
    };
    for (const s of wk.sessions || []) {
      for (const e of s.exercises || []) {
        for (const ws of e.workSets || []) {
          sets += 1;
          const pct = Number(ws?.pct);
          if (Number.isFinite(pct) && pct > 0) {
            setsWithPct += 1;
            sum += pct;
            max = max == null ? pct : Math.max(max, pct);
            if (pct < 70) byBand['<70'] += 1;
            else if (pct < 80) byBand['70-80'] += 1;
            else if (pct < 90) byBand['80-90'] += 1;
            else byBand['>=90'] += 1;
          } else {
            byBand.unknown += 1;
          }
        }
      }
    }
    return {
      week: Number(wk.week),
      phase: String(wk.phase ?? ''),
      deload: !!wk.deload,
      taper: !!(wk as any).taper,
      sets,
      setsWithPct,
      avgPct: setsWithPct > 0 ? Math.round((sum / setsWithPct) * 10) / 10 : null,
      maxPct: max,
      byBand,
    };
  });
}

function manualPlan(workSets: Array<{ pct?: number }>, weekOver: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'plan-intensity-manual',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: workSets.length,
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: workSets.map((ws) => ({ reps: 3, rir: 2, weight: 80, ...ws })),
              },
            ],
          },
        ],
        ...weekOver,
      } as any,
    ],
  };
}

describe('bandForPct: экспорт из аналитики журнала', () => {
  it('возвращает все 5 зон; null/NaN/0/отрицательные → unknown', () => {
    expect(bandForPct(null)).toBe('unknown');
    expect(bandForPct(NaN)).toBe('unknown');
    expect(bandForPct(Infinity)).toBe('unknown');
    expect(bandForPct(0)).toBe('unknown');
    expect(bandForPct(-5)).toBe('unknown');
    expect(bandForPct(69.9)).toBe('<70');
    expect(bandForPct(70)).toBe('70-80');
    expect(bandForPct(79.9)).toBe('70-80');
    expect(bandForPct(80)).toBe('80-90');
    expect(bandForPct(89.9)).toBe('80-90');
    expect(bandForPct(90)).toBe('>=90');
    expect(bandForPct(105)).toBe('>=90');
    const bands = new Set([69, 75, 85, 95, null as any].map((x) => bandForPct(x == null ? null : x)));
    expect(Array.from(bands).sort()).toEqual([...ALL_BANDS].sort());
  });
});

describe('buildPlanIntensity: null и ручной план', () => {
  it('null/undefined/не объект → null', () => {
    expect(buildPlanIntensity(null)).toBeNull();
    expect(buildPlanIntensity(undefined)).toBeNull();
    expect(buildPlanIntensity('not-a-plan' as any)).toBeNull();
  });

  it('workSets pct 65/75/85/95 + один без pct → byBand, avg/max, sets честно', () => {
    const plan = manualPlan([{ pct: 65 }, { pct: 75 }, { pct: 85 }, { pct: 95 }, {}]);
    const before = JSON.stringify(plan);
    const report = buildPlanIntensity(plan)!;
    expect(report).toBeTruthy();
    expect(JSON.stringify(plan)).toBe(before);

    expect(report.weeks).toHaveLength(1);
    const w = report.weeks[0];
    expect(w.week).toBe(1);
    expect(w.phase).toBe('accumulation');
    expect(w.deload).toBe(false);
    expect(w.taper).toBe(false);
    expect(w.sets).toBe(5);
    expect(w.setsWithPct).toBe(4);
    expect(w.avgPct).toBe(80);
    expect(w.maxPct).toBe(95);
    expect(w.byBand).toEqual({ '<70': 1, '70-80': 1, '80-90': 1, '>=90': 1, unknown: 1 });

    expect(report.totals.sets).toBe(5);
    expect(report.totals.setsWithPct).toBe(4);
    expect(report.totals.avgPct).toBe(80);
    expect(report.totals.maxPct).toBe(95);
    expect(report.totals.byBand).toEqual(w.byBand);
    expect(Object.keys(report.totals.byBand).sort()).toEqual([...ALL_BANDS].sort());
    expect(report.note).toContain('workSets[].pct');
    expect(report.note).toContain('Ориентир методики, не норматив.');
  });

  it('deload/taper, пустые/невалидные pct и битые массивы безопасны', () => {
    const plan = manualPlan(
      [{ pct: 0 }, { pct: -10 }, { pct: Number.NaN }, { pct: Number.POSITIVE_INFINITY }, { pct: 'abc' as any }],
      { deload: true, taper: true },
    );
    const report = buildPlanIntensity(plan)!;
    const w = report.weeks[0];
    expect(w.deload).toBe(true);
    expect(w.taper).toBe(true);
    expect(w.sets).toBe(5);
    expect(w.setsWithPct).toBe(0);
    expect(w.avgPct).toBeNull();
    expect(w.maxPct).toBeNull();
    expect(w.byBand).toEqual({ '<70': 0, '70-80': 0, '80-90': 0, '>=90': 0, unknown: 5 });
    expect(report.totals.avgPct).toBeNull();
    expect(report.totals.maxPct).toBeNull();
    expect(report.totals.byBand.unknown).toBe(5);

    const broken = {
      id: 'broken',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'p',
      workMax: {},
      rationale: [],
      weeksData: [
        null,
        { week: 2, phase: 'deload', sessions: null },
        { week: 3, phase: undefined, sessions: [{ exercises: null }, { exercises: [{ workSets: null }, null] }] },
      ],
    } as any;
    const brokenReport = buildPlanIntensity(broken)!;
    expect(brokenReport.weeks).toHaveLength(2);
    expect(brokenReport.weeks[0]).toMatchObject({
      week: 2,
      phase: 'deload',
      sets: 0,
      setsWithPct: 0,
      avgPct: null,
      maxPct: null,
    });
    expect(brokenReport.weeks[1]).toMatchObject({ week: 3, phase: '', sets: 0, avgPct: null, maxPct: null });
    expect(brokenReport.totals.sets).toBe(0);
    expect(brokenReport.totals.setsWithPct).toBe(0);
    for (const b of ALL_BANDS) expect(brokenReport.totals.byBand[b]).toBe(0);
  });
});

describe('buildPlanIntensity: план из buildStrengthSportPlan', () => {
  it('недели/sets/setsWithPct/byBand/avgPct/maxPct совпадают с ручным расчётом, вход не мутирован', () => {
    const plan = buildStrengthSportPlan(BUILDER_INPUT as any);
    const before = JSON.stringify(plan);
    const report = buildPlanIntensity(plan);
    expect(report).not.toBeNull();
    expect(JSON.stringify(plan)).toBe(before);

    const expectedWeeks = manualWeeks(plan);
    expect(report!.weeks.length).toBe(plan.weeksData.length);
    expect(report!.weeks.length).toBe(expectedWeeks.length);
    expect(report!.weeks.map((w) => w.week)).toEqual(plan.weeksData.map((w) => Number(w.week)));
    expect(report!.totals.sets).toBeGreaterThan(0);
    expect(report!.totals.setsWithPct).toBeGreaterThan(0);

    let totalSets = 0;
    let totalWithPct = 0;
    let totalSum = 0;
    let totalMax: number | null = null;
    const totalBands: Record<SessionAnalyticsBandId, number> = {
      '<70': 0,
      '70-80': 0,
      '80-90': 0,
      '>=90': 0,
      unknown: 0,
    };

    for (let i = 0; i < expectedWeeks.length; i++) {
      const actual = report!.weeks[i];
      const exp = expectedWeeks[i];
      expect(actual.week).toBe(exp.week);
      expect(actual.phase).toBe(exp.phase);
      expect(actual.deload).toBe(exp.deload);
      expect(actual.taper).toBe(exp.taper);
      expect(actual.sets).toBe(exp.sets);
      expect(actual.setsWithPct).toBe(exp.setsWithPct);
      expect(actual.avgPct).toBe(exp.avgPct);
      expect(actual.maxPct).toBe(exp.maxPct);
      expect(actual.byBand).toEqual(exp.byBand);
      const bandSum = ALL_BANDS.reduce((acc, b) => acc + actual.byBand[b], 0);
      expect(bandSum).toBe(actual.sets);
      expect(Object.keys(actual.byBand).sort()).toEqual([...ALL_BANDS].sort());

      totalSets += exp.sets;
      totalWithPct += exp.setsWithPct;
      for (const b of ALL_BANDS) totalBands[b] += exp.byBand[b];
      // ручной пересчёт суммы валидных pct без округления недельных средних
      for (const s of plan.weeksData[i].sessions || []) {
        for (const e of s.exercises || []) {
          for (const ws of e.workSets || []) {
            const pct = Number(ws?.pct);
            if (Number.isFinite(pct) && pct > 0) {
              totalSum += pct;
              totalMax = totalMax == null ? pct : Math.max(totalMax, pct);
            }
          }
        }
      }
    }

    expect(report!.totals.sets).toBe(totalSets);
    expect(report!.totals.setsWithPct).toBe(totalWithPct);
    expect(report!.totals.avgPct).toBe(totalWithPct > 0 ? Math.round((totalSum / totalWithPct) * 10) / 10 : null);
    expect(report!.totals.maxPct).toBe(totalMax);
    expect(report!.totals.byBand).toEqual(totalBands);
    expect(ALL_BANDS.reduce((acc, b) => acc + report!.totals.byBand[b], 0)).toBe(report!.totals.sets);
  });

  it('детерминизм: повторный вызов и новая сборка того же плана дают одинаковый отчёт', () => {
    const plan = buildStrengthSportPlan(BUILDER_INPUT as any);
    const r1 = buildPlanIntensity(plan);
    const r2 = buildPlanIntensity(plan);
    expect(r1).toEqual(r2);
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));

    const planAgain = buildStrengthSportPlan(BUILDER_INPUT as any);
    const r3 = buildPlanIntensity(planAgain);
    expect(r3).toEqual(r1);
    for (const w of r1!.weeks) {
      expect(ALL_BANDS.reduce((acc, b) => acc + w.byBand[b], 0)).toBe(w.sets);
    }
  });
});

describe('formatPlanIntensityText: честный текст без PMID/http', () => {
  it('null → честное пустое сообщение', () => {
    const text = formatPlanIntensityText(null);
    expect(text).toBe('Профиль интенсивности недоступен — нет плана.');
    expect(formatPlanIntensityText(undefined)).toBe(text);
  });

  it('с отчётом: заголовок, недели, итог, note, зоны; нет PMID/http/doi.org', () => {
    const plan = manualPlan([{ pct: 65 }, { pct: 75 }, { pct: 85 }, { pct: 95 }, {}]);
    const report = buildPlanIntensity(plan)!;
    const text = formatPlanIntensityText(report);
    expect(text).toContain('Профиль интенсивности плана');
    expect(text).toContain('Нед 1 (accumulation): 5 сетов · ср. % 80 · max 95%');
    expect(text).toContain('Итого: 5 сетов (с pct 4)');
    expect(text).toContain('<70 1');
    expect(text).toContain('70–80 1');
    expect(text).toContain('80–90 1');
    expect(text).toContain('≥90 1');
    expect(text).toContain('unknown 1');
    expect(text).toContain(report.note);
    expect(text).not.toMatch(/PMID/i);
    expect(text).not.toMatch(/https?:\/\//i);
    expect(text).not.toMatch(/doi\.org/i);

    const unknownOnly = buildPlanIntensity(manualPlan([{}, {}], { deload: true, taper: true }))!;
    const unknownText = formatPlanIntensityText(unknownOnly);
    expect(unknownText).toContain('Нед 1 (accumulation, разгрузка, тапер)');
    expect(unknownText).toContain('ср. % нет данных');
    expect(unknownText).toContain('max —');
    expect(unknownText).toContain('unknown 2');
    expect(JSON.stringify(unknownOnly)).not.toMatch(/PMID/i);
    expect(JSON.stringify(unknownOnly)).not.toMatch(/https?:\/\//i);
    expect(JSON.stringify(unknownOnly)).not.toMatch(/doi\.org/i);
  });
});

function factPlan(): StrengthSportPlan {
  const mkWeek = (week: number, phase: string, pcts: Array<{ pct?: number }>) => ({
    week,
    phase,
    deload: false,
    taper: false,
    sessions: [
      {
        day: 1,
        week,
        sessionTag: 'snatch_day',
        character: 'тяж',
        exercises: [
          {
            id: 'snatch',
            name: 'Рывок',
            group: 'olympic',
            pattern: 'snatch',
            role: 'primary',
            character: 'тяж',
            sets: pcts.length,
            reps: '3',
            rir: 2,
            weight: 80,
            workSets: pcts.map((ws) => ({ reps: 3, rir: 2, weight: 80, ...ws })),
          },
        ],
      },
    ],
  });
  return {
    id: 'plan-intensity-fact',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    weeksData: [
      mkWeek(1, 'accumulation', [{ pct: 65 }, { pct: 75 }, { pct: 85 }, { pct: 95 }]),
      mkWeek(2, 'intensification', [{ pct: 60 }, { pct: 80 }]),
    ],
  } as any;
}

function factLog(over: Partial<SSessionSetLog> = {}): Partial<SSessionSetLog> {
  return {
    id: 'log',
    planId: 'plan-intensity-fact',
    date: '2026-03-02',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: 1772400000000,
    ...over,
  };
}

function factLogs(): Array<Partial<SSessionSetLog>> {
  return [
    factLog({ id: 'w1-s0', week: 1, setIndex: 0, made: true }), // 65 → <70, made
    factLog({ id: 'w1-s1', week: 1, setIndex: 1, made: false }), // 75 → 70-80, miss
    factLog({ id: 'w1-s2', week: 1, setIndex: 2, made: true }), // 85 → 80-90, made
    factLog({ id: 'w1-s3', week: 1, setIndex: 3, made: true }), // 95 → >=90, made
    factLog({ id: 'w2-s1', week: 2, setIndex: 1, made: false }), // 80 → 80-90, miss
    factLog({ id: 'w2-ghost', week: 2, exerciseId: 'ghost', setIndex: 0, made: true }), // unknown, made
    factLog({ id: 'w2-s9', week: 2, setIndex: 9, made: false }), // unknown, miss
    factLog({ id: 'w5-out', week: 5, setIndex: 0, made: true }), // вне плана: только в totals, unknown
    factLog({ id: 'foreign', planId: 'other-plan', week: 1, setIndex: 0, made: true }), // чужой planId
  ];
}

describe('plannedPctForLogEntry: экспорт из session-runner', () => {
  it('возвращает плановый pct сета и null для чужого упражнения/сета', () => {
    const plan = factPlan();
    expect(plannedPctForLogEntry(plan, factLog({ setIndex: 0 }) as SSessionSetLog)).toBe(65);
    expect(plannedPctForLogEntry(plan, factLog({ week: 2, setIndex: 1 }) as SSessionSetLog)).toBe(80);
    expect(plannedPctForLogEntry(plan, factLog({ exerciseId: 'ghost' }) as SSessionSetLog)).toBeNull();
    expect(plannedPctForLogEntry(plan, factLog({ setIndex: 9 }) as SSessionSetLog)).toBeNull();
  });
});

describe('buildPlanIntensityFact: факт по журналу', () => {
  it('null/undefined/не объект → null', () => {
    expect(buildPlanIntensityFact(null, [])).toBeNull();
    expect(buildPlanIntensityFact(undefined, [])).toBeNull();
    expect(buildPlanIntensityFact('not-a-plan' as any, [])).toBeNull();
  });

  it('пустой журнал → hasLogs=false, нули, все 5 зон, недели плана с нулями', () => {
    const plan = factPlan();
    const fact = buildPlanIntensityFact(plan, [])!;
    expect(fact).not.toBeNull();
    expect(fact.hasLogs).toBe(false);
    expect(fact.attempts).toBe(0);
    expect(fact.made).toBe(0);
    expect(fact.makePct).toBeNull();
    expect(Object.keys(fact.byBand).sort()).toEqual([...ALL_BANDS].sort());
    for (const b of ALL_BANDS) expect(fact.byBand[b]).toEqual({ attempts: 0, made: 0, makePct: null });
    expect(fact.weeks).toHaveLength(plan.weeksData.length);
    expect(fact.weeks.map((w) => w.week)).toEqual([1, 2]);
    for (const w of fact.weeks) {
      expect(w.attempts).toBe(0);
      expect(w.made).toBe(0);
      expect(w.makePct).toBeNull();
      for (const b of ALL_BANDS) expect(w.byBand[b]).toEqual({ attempts: 0, made: 0, makePct: null });
    }
    expect(fact.note).toContain('workSets[setIndex].pct');
    expect(fact.note).toContain('эвристика приложения, не норматив.');
    expect(JSON.stringify(fact)).not.toMatch(/PMID/i);
    expect(JSON.stringify(fact)).not.toMatch(/https?:\/\//i);
    expect(JSON.stringify(fact)).not.toMatch(/doi\.org/i);

    expect(buildPlanIntensityFact(plan, null)!.hasLogs).toBe(false);
    expect(buildPlanIntensityFact(plan, undefined)!.hasLogs).toBe(false);
  });

  it('логи по pct 65/75/85/95 + чужие/битые/вне плана: зоны, недели, totals = sessionLogAnalytics', () => {
    const plan = factPlan();
    const logs = factLogs();
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);

    const fact = buildPlanIntensityFact(plan, logs)!;
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    expect(fact.hasLogs).toBe(true);
    expect(fact.attempts).toBe(8);
    expect(fact.made).toBe(5);
    expect(fact.makePct).toBe(62.5);

    expect(fact.byBand).toEqual({
      '<70': { attempts: 1, made: 1, makePct: 100 },
      '70-80': { attempts: 1, made: 0, makePct: 0 },
      '80-90': { attempts: 2, made: 1, makePct: 50 },
      '>=90': { attempts: 1, made: 1, makePct: 100 },
      unknown: { attempts: 3, made: 2, makePct: 66.7 },
    });
    expect(Object.keys(fact.byBand).sort()).toEqual([...ALL_BANDS].sort());

    // totals по зонам совпадают с аналитикой журнала для того же плана/логов
    const analytics = sessionLogAnalytics(plan, logs as SSessionSetLog[]);
    expect(analytics.totalSets).toBe(fact.attempts);
    expect(analytics.madeSets).toBe(fact.made);
    expect(analytics.makePct).toBe(fact.makePct);
    for (const b of ALL_BANDS) {
      const row = analytics.byBand.find((x) => x.band === b)!;
      expect(fact.byBand[b]).toEqual({ attempts: row.attempts, made: row.made, makePct: row.makePct });
    }

    expect(fact.weeks).toHaveLength(2);
    expect(fact.weeks[0]).toEqual({
      week: 1,
      attempts: 4,
      made: 3,
      makePct: 75,
      byBand: {
        '<70': { attempts: 1, made: 1, makePct: 100 },
        '70-80': { attempts: 1, made: 0, makePct: 0 },
        '80-90': { attempts: 1, made: 1, makePct: 100 },
        '>=90': { attempts: 1, made: 1, makePct: 100 },
        unknown: { attempts: 0, made: 0, makePct: null },
      },
    });
    expect(fact.weeks[1]).toEqual({
      week: 2,
      attempts: 3,
      made: 1,
      makePct: 33.3,
      byBand: {
        '<70': { attempts: 0, made: 0, makePct: null },
        '70-80': { attempts: 0, made: 0, makePct: null },
        '80-90': { attempts: 1, made: 0, makePct: 0 },
        '>=90': { attempts: 0, made: 0, makePct: null },
        unknown: { attempts: 2, made: 1, makePct: 50 },
      },
    });
    // запись недели 5 вошла в totals (unknown 2/3), но не в недельные строки
    expect(fact.byBand.unknown.attempts).toBe(3);
    expect(fact.weeks.reduce((acc, w) => acc + w.attempts, 0)).toBe(7);
  });

  it('дробная неделя (1.5) нормализуется как в findWeek; пустой plan.id — как в sessionLogAnalytics', () => {
    const plan = factPlan();
    const frac = buildPlanIntensityFact(plan, [factLog({ id: 'frac', week: 1.5, setIndex: 0, made: true })])!;
    expect(frac.attempts).toBe(1);
    expect(frac.weeks[0].attempts).toBe(1);
    expect(frac.weeks[0].byBand['<70'].attempts).toBe(1);
    expect(frac.weeks[1].attempts).toBe(0);
    expect(frac.weeks.reduce((a, w) => a + w.attempts, 0)).toBe(frac.attempts);

    // Пустой plan.id: sessionLogAnalytics не фильтрует по planId — факт повторяет это поведение.
    const noIdPlan = { ...plan, id: '' } as StrengthSportPlan;
    const logsNoId = [
      factLog({ id: 'n1', planId: 'foreign-a', week: 1, setIndex: 0, made: true }),
      factLog({ id: 'n2', planId: 'foreign-b', week: 2, setIndex: 1, made: false }),
    ];
    const factNoId = buildPlanIntensityFact(noIdPlan, logsNoId)!;
    const analyticsNoId = sessionLogAnalytics(noIdPlan, logsNoId as SSessionSetLog[]);
    expect(factNoId.attempts).toBe(analyticsNoId.totalSets);
    expect(factNoId.made).toBe(analyticsNoId.madeSets);
    for (const b of ALL_BANDS) {
      const row = analyticsNoId.byBand.find((x) => x.band === b)!;
      expect(factNoId.byBand[b]).toEqual({ attempts: row.attempts, made: row.made, makePct: row.makePct });
    }
  });

  it('дубль слота с разными id/ts/невалидной нагрузкой не завышает факт и согласован с sessionLogAnalytics', () => {
    const plan = factPlan();
    const logs = [
      // неделя 1, сет 0 (pct 65): валидный слот
      factLog({ id: 'w1-s0-valid', week: 1, setIndex: 0, made: true, ts: 2000, date: '2026-03-02' }),
      // тот же слот: другой id/дата, бо́льший ts, но невалидная нагрузка → проигрывает валидному
      factLog({
        id: 'w1-s0-invalid-late',
        week: 1,
        setIndex: 0,
        made: false,
        actualWeightKg: Number.NaN,
        ts: 9000,
        date: '2026-03-03',
      }),
      // тот же слот: валидный дубль с меньшим ts (позже в массиве) → канон оставляет первый
      factLog({
        id: 'w1-s0-valid-lower-ts',
        week: 1,
        setIndex: 0,
        made: false,
        ts: 1000,
        date: '2026-03-04',
      }),
      // неделя 2, сет 1 (pct 80): валидный слот и его сырой дубль с бо́льшим ts (побеждает дубль)
      factLog({ id: 'w2-s1-valid', week: 2, setIndex: 1, made: false, ts: 3000, date: '2026-03-09' }),
      factLog({ id: 'w2-s1-dup', week: 2, setIndex: 1, made: true, ts: 4000, date: '2026-03-10' }),
      // чужой план — шум
      factLog({ id: 'foreign', planId: 'other-plan', week: 1, setIndex: 0, made: true, ts: 9000 }),
    ];
    const before = JSON.stringify(logs);
    const fact = buildPlanIntensityFact(plan, logs)!;
    expect(JSON.stringify(logs)).toBe(before);

    // Канонически 2 записи: w1-s0-valid (65, made) и w2-s1-dup (80, made), а не 5 сырых.
    expect(fact.hasLogs).toBe(true);
    expect(fact.attempts).toBe(2);
    expect(fact.made).toBe(2);
    expect(fact.makePct).toBe(100);
    expect(fact.weeks[0]).toMatchObject({ week: 1, attempts: 1, made: 1, makePct: 100 });
    expect(fact.weeks[1]).toMatchObject({ week: 2, attempts: 1, made: 1, makePct: 100 });
    expect(fact.byBand['<70']).toEqual({ attempts: 1, made: 1, makePct: 100 });
    expect(fact.byBand['80-90']).toEqual({ attempts: 1, made: 1, makePct: 100 });
    expect(fact.byBand['70-80']).toEqual({ attempts: 0, made: 0, makePct: null });
    expect(fact.byBand['>=90']).toEqual({ attempts: 0, made: 0, makePct: null });
    expect(fact.byBand.unknown).toEqual({ attempts: 0, made: 0, makePct: null });

    const analytics = sessionLogAnalytics(plan, logs as SSessionSetLog[]);
    expect(analytics.totalSets).toBe(fact.attempts);
    expect(analytics.madeSets).toBe(fact.made);
    expect(analytics.makePct).toBe(fact.makePct);
    for (const b of ALL_BANDS) {
      const row = analytics.byBand.find((x) => x.band === b)!;
      expect(fact.byBand[b]).toEqual({ attempts: row.attempts, made: row.made, makePct: row.makePct });
    }
  });
});

describe('formatPlanIntensityFactText: честный текст без PMID/http', () => {
  it('null → честное пустое сообщение', () => {
    const text = formatPlanIntensityFactText(null);
    expect(text).toBe('Факт по журналу недоступен — нет плана.');
    expect(formatPlanIntensityFactText(undefined)).toBe(text);
  });

  it('пустой журнал: нет записей в журнале и по неделям; note; нет PMID/http/doi.org', () => {
    const plan = factPlan();
    const fact = buildPlanIntensityFact(plan, [])!;
    const text = formatPlanIntensityFactText(fact);
    expect(text).toContain('Факт по журналу: нет записей в журнале');
    expect(text).toContain('Нед 1: нет записей');
    expect(text).toContain('Нед 2: нет записей');
    expect(text).toContain(fact.note);
    expect(text).not.toMatch(/PMID/i);
    expect(text).not.toMatch(/https?:\/\//i);
    expect(text).not.toMatch(/doi\.org/i);
  });

  it('с логами: итог, зоны, недели, note; нет PMID/http/doi.org', () => {
    const plan = factPlan();
    const fact = buildPlanIntensityFact(plan, factLogs())!;
    const text = formatPlanIntensityFactText(fact);
    expect(text).toContain(
      'Факт по журналу: 5/8 сетов · make 62.5% · <70 1/1 · 70–80 0/1 · 80–90 1/2 · ≥90 1/1 · unknown 2/3',
    );
    expect(text).toContain('Нед 1: 3/4 · make 75% · <70 1/1 · 70–80 0/1 · 80–90 1/1 · ≥90 1/1');
    expect(text).toContain('Нед 2: 1/3 · make 33.3% · 80–90 0/1 · unknown 1/2');
    expect(text).toContain(fact.note);
    expect(text).not.toMatch(/PMID/i);
    expect(text).not.toMatch(/https?:\/\//i);
    expect(text).not.toMatch(/doi\.org/i);
    expect(JSON.stringify(fact)).not.toMatch(/PMID/i);
    expect(JSON.stringify(fact)).not.toMatch(/https?:\/\//i);
    expect(JSON.stringify(fact)).not.toMatch(/doi\.org/i);
  });
});
