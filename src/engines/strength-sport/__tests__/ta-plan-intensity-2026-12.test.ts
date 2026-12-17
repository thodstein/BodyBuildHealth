/**
 * ta-plan-intensity-2026-12.test.ts — профиль интенсивности плана ТА/стронга (волна 10).
 * Проверяет экспорт bandForPct, сборку профиля по workSets[].pct (зоны аналитики журнала,
 * ср./max % ПМ по неделям), детерминизм, отсутствие мутаций, ручной расчёт и честный текст.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { bandForPct, type SessionAnalyticsBandId } from '../strength-sport-session-runner.engine';
import {
  buildPlanIntensity,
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
