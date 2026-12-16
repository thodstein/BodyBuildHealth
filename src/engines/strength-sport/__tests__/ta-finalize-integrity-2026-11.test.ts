/**
 * ta-finalize-integrity-2026-11.test.ts — целостность ТА/стронг-плана при финализации:
 * 1) faithful-циклы не режутся финализатором (sets/weights/workSets байт-в-байт);
 * 2) не-faithful финализация пересчитывает недельные totalSets/totalTonnage по workSets;
 * 3) пустой/невалидный workMax честно предупреждает о фиктивных 60/80/100;
 * 4) masters frequencyCap ограничивает частоту, а не живёт только в rationale;
 * 5) DOTS/Wilks/IPF GL не подаются для стронга/гибрида как «тотал»;
 * 6) calcRobi — custom-оценка, в отчёт не попадает;
 * 7) adjustAttemptsAfterMiss не опускает третью попытку ниже второй.
 */
import { describe, it, expect } from 'vitest';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan, buildStrengthSportReport, calcRobi } from '../strength-sport-finalize.engine';
import { adjustAttemptsAfterMiss } from '../strength-sport-attempts.engine';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
};

const CYCLE_INPUT = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 12,
  daysPerWeek: 4,
  workMax: WM,
  equipment: ['barbell', 'other'],
} as any;

function weeksSnapshot(plan: any) {
  return plan.weeksData.map((w: any) => ({
    week: w.week,
    totalSets: w.totalSets,
    totalTonnage: w.totalTonnage,
    sessions: w.sessions.map((s: any) => ({
      sessionTag: s.sessionTag,
      exercises: s.exercises.map((e: any) => ({
        id: e.id,
        sets: e.sets,
        weight: e.weight,
        reps: e.reps,
        rir: e.rir,
        workSets: (e.workSets || []).map((ws: any) => ({ ...ws })),
      })),
    })),
  }));
}

describe('faithful-финализация не меняет раскладку источника', () => {
  for (const [id, mode] of [
    ['ss-sm-base-12', 'strongman'],
    ['ss-ta-complete-12', 'weightlifting'],
  ] as const) {
    it(`${id}: sets/weights/workSets и недельные суммы равны исходным`, () => {
      const plan = buildSSCyclePlan(id, { ...CYCLE_INPUT, mode, weeks: 12, daysPerWeek: 4 } as any, {
        cycleMode: 'faithful',
      });
      const before = weeksSnapshot(plan);
      const totalSetsBefore = plan.weeksData.map((w) => w.totalSets);
      const totalTonnageBefore = plan.weeksData.map((w) => w.totalTonnage);

      const fin = finalizeStrengthSportPlan(plan);

      expect(weeksSnapshot(fin)).toEqual(before);
      expect(fin.weeksData.map((w) => w.totalSets)).toEqual(totalSetsBefore);
      expect(fin.weeksData.map((w) => w.totalTonnage)).toEqual(totalTonnageBefore);
    });
  }
});

describe('недельные агрегаты после мутаций финализатора', () => {
  it('totalSets/totalTonnage пересчитаны по фактическим workSets', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: WM,
    } as any);
    const wk = plan.weeksData[0];
    const ex = wk.sessions[0].exercises[0];
    const oldTonnage = wk.totalTonnage;
    // Имитируем внешнюю правку сетов: вес изменился, а week.totalTonnage — старый.
    ex.workSets = ex.workSets.map((ws, i) => (i === 0 ? { ...ws, weight: (ws.weight || 0) + 222.5 } : { ...ws }));

    const fin = finalizeStrengthSportPlan(plan);
    const w = fin.weeksData[0];
    let sets = 0;
    let tonnage = 0;
    for (const sess of w.sessions) {
      for (const e of sess.exercises) {
        sets += e.sets;
        for (const ws of e.workSets || []) {
          const weight = Number(ws.weight);
          const reps = Number(ws.reps);
          if (Number.isFinite(weight) && Number.isFinite(reps) && weight > 0 && reps > 0) tonnage += weight * reps;
        }
      }
    }
    expect(w.totalSets).toBe(sets);
    expect(w.totalTonnage).toBeCloseTo(tonnage, 5);
    expect(w.totalTonnage).not.toBeCloseTo(oldTonnage || 0, 5);
  });
});

describe('workMax: честность фиктивных баз', () => {
  it('пустой workMax — предупреждение про фиктивные 60/80/100', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: {},
    } as any);
    expect(
      plan.validation!.warnings.some((w) => w.includes('ПМ не заданы/некорректны') && w.includes('60/80/100')),
    ).toBe(true);
  });

  it('невалидный workMax (NaN/отрицательные) — тоже предупреждение', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: Number.NaN, backSquat: -10 } as any,
    } as any);
    expect(plan.validation!.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(true);
  });

  it('частичный workMax — предупреждение и список placeholder-семейств (не молчит)', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: 80, backSquat: 140 },
    } as any);
    expect(plan.validation!.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(true);
    expect(plan.usedPlaceholderWorkMax?.length).toBeGreaterThan(0);
  });

  it('полный workMax для используемых лифтов — без предупреждения', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: {
        snatch: 80,
        cleanJerk: 100,
        clean: 100,
        backSquat: 140,
        frontSquat: 120,
        deadlift: 160,
        overheadPress: 60,
        bench: 80,
      } as any,
    } as any);
    expect(plan.validation!.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(false);
    expect(plan.usedPlaceholderWorkMax).toBeUndefined();
  });
});

describe('masters frequencyCap реально ограничивает план', () => {
  it('55 лет, 6 дней — не больше 3 сессий/нед и честная подпись', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 6,
      workMax: WM,
      age: 55,
      sex: 'male',
    } as any);
    expect(plan.masters?.frequencyCap).toBe(3);
    expect(plan.weeksData[0].sessions.length).toBeLessThanOrEqual(3);
    const text = plan.rationale.join(' ');
    expect(text).toMatch(/Masters 55-59/);
    expect(text).toMatch(/частота в плане 3\/нед/);
    expect(text).not.toMatch(/частота ≤3\/нед/);
    expect(plan.validation!.warnings.some((w) => w.includes('ориентира 3/нед'))).toBe(false);
  });

  it('55 лет strongman 6 дней — cond_day не выводит за cap', () => {
    const plan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 6,
      workMax: { backSquat: 150, deadlift: 200, overheadPress: 80, yokeWalk: 220 },
      age: 55,
      sex: 'male',
    } as any);
    const maxSessions = Math.max(...plan.weeksData.map((w: any) => w.sessions.length));
    expect(plan.masters?.frequencyCap).toBe(3);
    expect(maxSessions).toBeLessThanOrEqual(3);
    expect(plan.validation!.warnings.some((w) => w.includes('ориентира 3/нед'))).toBe(false);
  });

  it('45 лет, 6 дней — cap 4 и без ложной причины frequencyPenalty', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 6,
      workMax: WM,
      age: 45,
      sex: 'male',
    } as any);
    expect(plan.masters?.frequencyCap).toBe(4);
    expect(plan.weeksData[0].sessions.length).toBeLessThanOrEqual(4);
    expect(plan.rationale.join(' ')).not.toMatch(/frequencyPenalty/);
  });
});

describe('PL-метрики не применяются к стронгу/гибриду', () => {
  it('strongman: DOTS/Wilks/IPF GL — не применимо', () => {
    const p = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { backSquat: 150, deadlift: 200, overheadPress: 80 },
      bodyweight: 100,
      sex: 'male',
    } as any);
    const report = buildStrengthSportReport(p);
    expect(report).toContain('DOTS/Wilks/IPF GL — не применимо');
    expect(report).not.toMatch(/DOTS \d/);
    expect(report).not.toMatch(/Wilks \d/);
  });

  it('hybrid: DOTS/Wilks/IPF GL — не применимо', () => {
    const p = buildStrengthSportPlan({
      mode: 'hybrid',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 150, deadlift: 180 },
      bodyweight: 90,
      sex: 'male',
    } as any);
    expect(buildStrengthSportReport(p)).toContain('DOTS/Wilks/IPF GL — не применимо');
  });

  it('weightlifting: Sinclair остаётся, Robi не подставляется', () => {
    const p = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: WM,
      bodyweight: 81,
      sex: 'male',
    } as any);
    const report = buildStrengthSportReport(p);
    expect(report).toContain('Sinclair');
    expect(report).not.toContain('Robi');
    expect(calcRobi(200, 81, 'male')).toBeGreaterThan(0);
  });
});

describe('adjustAttemptsAfterMiss: третья не ниже второй', () => {
  it('miss opener при близких попытках', () => {
    const adj = adjustAttemptsAfterMiss({ opener: 90, second: 91, third: 92 }, 1);
    expect(adj.second).toBe(91);
    expect(adj.third).toBeGreaterThan(adj.second);
  });

  it('miss opener при обычных попытках', () => {
    const adj = adjustAttemptsAfterMiss({ opener: 90, second: 97, third: 102 }, 1);
    expect(adj.second).toBe(95);
    expect(adj.third).toBe(101);
    expect(adj.third).toBeGreaterThan(adj.second);
  });

  it('miss second — третья выше второй', () => {
    const adj = adjustAttemptsAfterMiss({ opener: 90, second: 97, third: 98 }, 2);
    expect(adj.third).toBeGreaterThan(adj.second);
  });
});
