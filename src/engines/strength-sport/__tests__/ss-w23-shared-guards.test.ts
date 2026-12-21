/**
 * ss-w23-shared-guards.test.ts — TP-C-04 / P1-6 (W9A): общие чистые гарды
 * builder ↔ cycle-to-plan: VBT-пороги/потеря скорости, тренд дневника, порядок
 * методик, weak-point множитель, недельный бюджет, обёртка дат-тейпера.
 * Parity: функции перенесены 1:1, builder/cycle используют один модуль.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SS_LEVEL_BASE_SETS,
  ssLevelBaseSets,
  ssLabMrvMultiplier,
  computeSsWeeklyBudget,
  vbtThresholdsFor,
  vbtHistLossPctFor,
  trendForLift,
  orderByMethodSS,
  collectRawWeakPoints,
  weakMultForExercise,
  resolveWeekDateTaper,
} from '../strength-sport-shared-guards.engine';
import { resolveSessionDateTaper } from '../strength-sport-taper.engine';
import { volumeMultForExercise } from '../strength-sport-specialization';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import type { StrengthSportExercise, StrengthSportInput } from '../strength-sport.types';

const WM = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 80,
  yokeWalk: 220,
  farmersWalk: 140,
  atlasStone: 120,
  tire: 300,
};

const WL_INPUT: StrengthSportInput = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
  workMax: { ...WM },
  equipment: ['barbell', 'other'],
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const root = resolve(__dirname, '..', '..', '..', '..');

describe('TP-C-04: VBT-пороги и потеря скорости (общий гард)', () => {
  it('пороги по типу лифта: TA power 10/20, pull 15/25, carry 15/25, generic 20/30', () => {
    expect(vbtThresholdsFor('snatch')).toEqual({ low: 10, high: 20, isTA: true });
    expect(vbtThresholdsFor('clean_and_jerk')).toEqual({ low: 10, high: 20, isTA: true });
    expect(vbtThresholdsFor('snatch_pull')).toEqual({ low: 15, high: 25, isTA: true });
    expect(vbtThresholdsFor('back_squat')).toEqual({ low: 15, high: 25, isTA: false });
    expect(vbtThresholdsFor('yoke_walk')).toEqual({ low: 15, high: 25, isTA: false });
    expect(vbtThresholdsFor('farmers_walk_heavy')).toEqual({ low: 15, high: 25, isTA: false });
    expect(vbtThresholdsFor('back_squat')).toEqual(vbtThresholdsFor('back_squat'));
    expect(vbtThresholdsFor('log_press')).toEqual({ low: 20, high: 30, isTA: false });
  });

  it('потеря скорости по истории: 0 без данных, алиасы clean/squat, расчёт процента', () => {
    expect(vbtHistLossPctFor('snatch', undefined)).toBe(0);
    expect(vbtHistLossPctFor('snatch', { snatch: [1.5] })).toBe(0);
    expect(vbtHistLossPctFor('snatch', { snatch: [1.5, 1.5, 1.2] })).toBeCloseTo(20, 5);
    expect(vbtHistLossPctFor('back_squat', { squat: [0.8, 0.72, 0.6] })).toBeCloseTo(25, 5);
    expect(vbtHistLossPctFor('clean_and_jerk', { clean: [1.4, 1.4, 1.26] })).toBeCloseTo(10, 5);
    expect(vbtHistLossPctFor('snatch', { snatch: [0, 0] })).toBe(0);
  });
});

describe('TP-C-04: тренд, порядок методик, weak-point и сбор weak points', () => {
  it('trendForLift: exact id и алиасы snatch/clean/squat/deadlift', () => {
    const trends = [
      { lift: 'snatch', changePct: -7 },
      { lift: 'squat', changePct: 3 },
      { lift: 'deadlift', changePct: 1 },
    ];
    expect(trendForLift('snatch', trends)?.changePct).toBe(-7);
    expect(trendForLift('back_squat', trends)?.changePct).toBe(3);
    expect(trendForLift('deadlift', trends)?.changePct).toBe(1);
    expect(trendForLift('log_press', trends)).toBeNull();
    expect(trendForLift('snatch', [])).toBeNull();
    expect(trendForLift('snatch', null)).toBeNull();
  });

  it('orderByMethodSS: pre_exhaust → accessory первыми, post_exhaust → primary первыми, default не меняет', () => {
    const exs = [
      { id: 'a', role: 'primary' },
      { id: 'b', role: 'accessory' },
      { id: 'c', role: 'primary' },
    ] as StrengthSportExercise[];
    expect(orderByMethodSS(exs, 'pre_exhaust').map((e) => e.id)).toEqual(['b', 'a', 'c']);
    expect(orderByMethodSS(exs, 'post_exhaust').map((e) => e.id)).toEqual(['a', 'c', 'b']);
    expect(orderByMethodSS(exs, 'compound_first').map((e) => e.id)).toEqual(['a', 'b', 'c']);
    expect(orderByMethodSS(exs, undefined)).toBe(exs);
    expect(exs.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('collectRawWeakPoints собирает weakPoints/smWeakPoints/weakPointsSM', () => {
    const input = {
      ...WL_INPUT,
      weakPoints: ['snatch'],
      smWeakPoints: ['yoke_walk'],
      weakPointsSM: ['log_dip'],
    } as any;
    expect(collectRawWeakPoints(input)).toEqual(['snatch', 'yoke_walk', 'log_dip']);
    expect(collectRawWeakPoints(WL_INPUT)).toEqual([]);
  });

  it('weakMultForExercise: 1.15 для целевых лифтов/ивентов, 1 для остальных', () => {
    expect(weakMultForExercise('snatch', ['snatch'])).toBe(1.15);
    expect(weakMultForExercise('back_squat', ['squat'])).toBe(1.15);
    expect(weakMultForExercise('log_press', ['log_dip'])).toBe(1.15);
    expect(weakMultForExercise('yoke_walk', ['yoke_walk'])).toBe(1.15);
    expect(weakMultForExercise('farmers_walk_heavy', ['grip_support'])).toBe(1.15);
    expect(weakMultForExercise('atlas_stone_load', ['stone_lap'])).toBe(1.15);
    expect(weakMultForExercise('snatch', ['squat'])).toBe(1);
    expect(weakMultForExercise('snatch', [])).toBe(1);
    // регистронезависимость (как раньше: rawWeak → lowercase)
    expect(weakMultForExercise('snatch', ['SNATCH'])).toBe(1.15);
  });
});

describe('TP-C-04: недельный бюджет (level × lab × nutrition × recovery, ПЭД = 1)', () => {
  it('база по уровню: beginner 60 / intermediate 85 / advanced 110 / enhanced 110', () => {
    expect(SS_LEVEL_BASE_SETS).toMatchObject({ beginner: 60, intermediate: 85, advanced: 110, enhanced: 110 });
    expect(ssLevelBaseSets('beginner')).toBe(60);
    expect(ssLevelBaseSets('enhanced')).toBe(110);
    expect(ssLevelBaseSets('')).toBe(85);
    expect(ssLevelBaseSets('unknown')).toBe(85);
    expect(ssLevelBaseSets(undefined)).toBe(85);
  });

  it('labMrvMultiplier: только конечное положительное число, иначе 1', () => {
    expect(ssLabMrvMultiplier(1.2)).toBe(1.2);
    expect(ssLabMrvMultiplier(0)).toBe(1);
    expect(ssLabMrvMultiplier(-1)).toBe(1);
    expect(ssLabMrvMultiplier(NaN)).toBe(1);
    expect(ssLabMrvMultiplier(Infinity)).toBe(1);
    expect(ssLabMrvMultiplier('1.3')).toBe(1);
    expect(ssLabMrvMultiplier(undefined)).toBe(1);
  });

  it('бюджет: ПЭД-контекст не меняет объём (mrvMult = 1.00), enhanced = advanced', () => {
    const base = computeSsWeeklyBudget({ level: 'intermediate' });
    expect(base).toBe(85);
    expect(
      computeSsWeeklyBudget({
        level: 'intermediate',
        peds: ['testosterone', 'trenbolone'],
        pedDoses: { testosterone: 500 },
        courseIntensity: 'high',
        isWeightCut: true,
      }),
    ).toBe(base);
    expect(computeSsWeeklyBudget({ level: 'advanced' })).toBe(computeSsWeeklyBudget({ level: 'enhanced' }));
    expect(computeSsWeeklyBudget({ level: 'advanced' })).toBe(110);
  });

  it('бюджет: lab/nutrition/recovery множители и округление', () => {
    expect(computeSsWeeklyBudget({ level: 'intermediate', labMrvMultiplier: 1.2 })).toBe(Math.round(85 * 1.2));
    expect(computeSsWeeklyBudget({ level: 'intermediate', labMrvMultiplier: NaN })).toBe(85);
    expect(computeSsWeeklyBudget({ level: 'intermediate', calorieSurplus: 400 })).toBe(Math.round(85 * 1.1));
    expect(computeSsWeeklyBudget({ level: 'intermediate', proteinPerKg: 2.1 })).toBe(Math.round(85 * 1.1));
    expect(computeSsWeeklyBudget({ level: 'intermediate', recoveryMult: 0.9 })).toBe(Math.round(85 * 0.9));
    expect(computeSsWeeklyBudget({ level: 'intermediate', recovery: { sleepHours: 5 } })).toBe(Math.round(85 * 0.85));
    expect(computeSsWeeklyBudget({ level: 'intermediate', recoveryMult: 1.1, recovery: { sleepHours: 5 } })).toBe(
      Math.round(85 * 1.1),
    );
    expect(computeSsWeeklyBudget({ level: 'beginner', labMrvMultiplier: 1.1, recoveryMult: 1.05 })).toBe(
      Math.round(60 * 1.1 * 1.05),
    );
  });
});

describe('TP-C-04: обёртка дат-тейпера', () => {
  it('resolveWeekDateTaper: null без дат/на делоде, паритет с resolveSessionDateTaper', () => {
    expect(
      resolveWeekDateTaper({
        id: 'snatch',
        w: 1,
        phase: 'accumulation',
        ssMode: 'weightlifting',
        compDate: undefined,
        startDate: '2026-02-23',
      }),
    ).toBeNull();
    expect(
      resolveWeekDateTaper({
        id: 'snatch',
        w: 1,
        phase: 'deload',
        ssMode: 'weightlifting',
        compDate: '2026-03-01',
        startDate: '2026-02-23',
        sessionDate: '2026-02-28',
      }),
    ).toBeNull();

    const technique = resolveWeekDateTaper({
      id: 'snatch',
      w: 1,
      phase: 'accumulation',
      ssMode: 'weightlifting',
      compDate: '2026-03-01',
      startDate: '2026-02-23',
      sessionDate: '2026-02-28',
    });
    const direct = resolveSessionDateTaper({
      daysOut: 1,
      id: 'snatch',
      mode: 'weightlifting',
      sex: 'male',
      phaseDeload: false,
    });
    expect(technique).not.toBeNull();
    expect(technique?.kind).toBe('technique');
    expect(technique?.daysOut).toBe(1);
    expect(technique?.setsMult).toBe(direct.volumeMult ?? 1);
    expect(technique?.weightMult).toBe(direct.weightMult);
    expect(technique?.rir).toBe(direct.rir ?? -1);

    const cessation = resolveWeekDateTaper({
      id: 'snatch',
      w: 1,
      phase: 'accumulation',
      ssMode: 'weightlifting',
      compDate: '2026-03-10',
      startDate: '2026-03-02',
      sessionDate: '2026-03-07',
    });
    expect(cessation?.kind).toBe('cessation');
    expect(cessation?.daysOut).toBe(3);

    const winwood = resolveWeekDateTaper({
      id: 'log_press',
      w: 1,
      phase: 'accumulation',
      ssMode: 'strongman',
      compDate: '2026-03-20',
      startDate: '2026-03-02',
      sessionDate: '2026-03-15',
    });
    expect(winwood?.kind).toBe('winwood');
    expect(winwood?.daysOut).toBe(5);
  });
});

describe('TP-C-04: parity builder ↔ cycle-to-plan и source-guard', () => {
  it('builder детерминирован и использует общий weak-point гард (snatch weak → больше сетов)', () => {
    const base = buildStrengthSportPlan(clone(WL_INPUT));
    const base2 = buildStrengthSportPlan(clone(WL_INPUT));
    expect(clone(base.weeksData)).toEqual(clone(base2.weeksData));
    expect(base.id).toBe(base2.id);

    const weak = buildStrengthSportPlan(clone({ ...WL_INPUT, weakPoints: ['snatch'] }));
    const sumSets = (plan: typeof base, id: string) =>
      plan.weeksData
        .flatMap((w) => w.sessions)
        .flatMap((s) => s.exercises)
        .filter((e) => e.id === id)
        .reduce((acc, e) => acc + (e.sets || 0), 0);
    expect(sumSets(weak, 'snatch')).toBeGreaterThanOrEqual(sumSets(base, 'snatch'));
    expect(weak.weeksData.length).toBe(base.weeksData.length);
  });

  it('cycle-to-plan (adapt) детерминирован и учитывает velocityHistory по общим порогам', () => {
    const input = clone({ ...WL_INPUT, weeks: 2 });
    const faithful = buildSSCyclePlan('ss-ta-general-8', clone(input), { cycleMode: 'faithful' });
    const adapt1 = buildSSCyclePlan('ss-ta-general-8', clone(input), { cycleMode: 'adapt' });
    const adapt2 = buildSSCyclePlan('ss-ta-general-8', clone(input), { cycleMode: 'adapt' });
    expect(clone(adapt1.weeksData)).toEqual(clone(adapt2.weeksData));
    expect(adapt1.id).toBe(adapt2.id);
    expect(faithful.weeksData.length).toBe(adapt1.weeksData.length);

    const withVbt = clone({
      ...WL_INPUT,
      weeks: 2,
      velocityLossPct: 12,
      velocityHistory: { snatch: [1.5, 1.5, 1.2] },
    });
    const adaptVbt = buildSSCyclePlan('ss-ta-general-8', withVbt, { cycleMode: 'adapt' });
    expect(adaptVbt.weeksData.length).toBe(adapt1.weeksData.length);
    expect(adaptVbt.id).not.toBe(adapt1.id);
  });

  it('source-guard: builder/cycle импортируют общий модуль и не держат локальных дублей', () => {
    const builder = readFileSync(resolve(root, 'src/engines/strength-sport/strength-sport-builder.engine.ts'), 'utf-8');
    const cycle = readFileSync(
      resolve(root, 'src/engines/strength-sport/strength-sport-ss-cycle-to-plan.engine.ts'),
      'utf-8',
    );
    const shared = readFileSync(
      resolve(root, 'src/engines/strength-sport/strength-sport-shared-guards.engine.ts'),
      'utf-8',
    );
    for (const src of [builder, cycle]) {
      expect(src).toMatch(/from '\.\/strength-sport-shared-guards\.engine'/);
      expect(src).not.toMatch(/function\s+weakMultFor\s*\(/);
      expect(src).not.toMatch(/function\s+vbtThresholds\s*\(/);
      expect(src).not.toMatch(/function\s+ssWeeklyBudget\s*\(/);
      expect(src).not.toMatch(/function\s+histLossFor\s*\(/);
      expect(src).not.toMatch(/function\s+trendFor\s*\(/);
      expect(src).not.toMatch(/function\s+dateTaperForWeek\s*\(/);
    }
    expect(builder).not.toMatch(/function\s+orderByMethod\s*\(/);
    expect(cycle).not.toMatch(/function\s+orderByMethodSS\s*\(/);
    expect(cycle).not.toMatch(/function\s+collectRawWeak\s*\(/);
    expect(cycle).not.toMatch(/function\s+weakMultFor\s*\(/);
    // общий модуль чистый: без DOM/storage/времени/random
    expect(shared).not.toMatch(/localStorage|sessionStorage|document\.|window\.|Date\.now|Math\.random/);
    expect(shared).not.toMatch(
      /from '\.\/strength-sport-builder\.engine'|from '\.\/strength-sport-ss-cycle-to-plan\.engine'/,
    );
  });

  it('specialization: комментарий совпадает с фактической константой ×0.92', () => {
    const src = readFileSync(resolve(root, 'src/engines/strength-sport/strength-sport-specialization.ts'), 'utf-8');
    expect(src).toContain('остальные ×0.92');
    expect(src).not.toContain('остальные ×0.9 (');
    expect(volumeMultForExercise('back_squat', 'snatch')).toBe(0.92);
    expect(volumeMultForExercise('snatch', 'snatch')).toBe(1.25);
  });
});
