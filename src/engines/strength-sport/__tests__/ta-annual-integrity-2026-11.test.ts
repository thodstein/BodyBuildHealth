/**
 * ta-annual-integrity-2026-11.test.ts — целостность годового/сезонного плана ТА/стронга:
 * 1) блоки года проходят finalize так же, как автономный план (faithful не режется);
 * 2) тейпер года реально снижает объём/вес, а не только ставит флаг;
 * 3) competitionDate не вешается на последний блок, если дата вне его хвоста;
 * 4) даты сессий блоков сохраняются после finalize/тейпера;
 * 5) saveAnnualSS возвращает результат записи (квота не глотается).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildAnnualFromSSCycles } from '../strength-sport-ss-annual.engine';
import { buildAnnualWithTaper, saveAnnualSS, loadAnnualSS, validateAnnualSSPhases } from '../strength-sport-annual';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { recommendSeasonPlan } from '../strength-sport-season-planner.engine';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  clean: 100,
  jerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  yokeWalk: 220,
  farmersWalk: 150,
  atlasStone: 110,
} as any;

const baseInput = (over: any = {}) =>
  ({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 20,
    daysPerWeek: 5,
    workMax: WM,
    equipment: ['barbell', 'other'],
    ...over,
  }) as any;

function weeksSnapshot(plan: any) {
  return plan.weeksData.map((w: any) => ({
    week: w.week,
    totalSets: w.totalSets,
    totalTonnage: w.totalTonnage,
    taper: !!w.taper,
    deload: !!w.deload,
    sessions: w.sessions.map((s: any) => ({
      sessionTag: s.sessionTag,
      date: s.date,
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

function maxWeightOfWeek(wk: any): number {
  return Math.max(
    0,
    ...wk.sessions.flatMap((s: any) =>
      s.exercises.flatMap((e: any) => (e.workSets || []).map((ws: any) => Number(ws.weight) || 0)),
    ),
  );
}

describe('год ТА: блоки проходят finalize', () => {
  it('faithful: weeksData блока года = автономный finalize (sets/weights/workSets/даты)', () => {
    const input = baseInput({ weeks: 8, startDate: '2026-01-05' });
    const standalone = finalizeStrengthSportPlan(
      structuredClone(buildSSCyclePlan('ss-ta-general-8', input, { cycleMode: 'faithful' })),
      { faithfulCycle: true } as any,
    );
    const annual = buildAnnualFromSSCycles(['ss-ta-general-8'], input, {
      cycleMode: 'faithful',
      progressBetweenBlocks: false,
    });
    const block = annual.blocks[0].plan!;
    expect(weeksSnapshot(block)).toEqual(weeksSnapshot(standalone));
    // finalize действительно отработал: валидация/аудит пересобраны.
    expect(block.validation).toBeTruthy();
    expect(block.volumeAudit).toBeTruthy();
  });

  it('год из двух блоков: у обоих блоков есть финализированная validation', () => {
    const annual = buildAnnualFromSSCycles(
      ['ss-ta-general-8', 'ss-ta-strength-8'],
      baseInput({ startDate: '2026-01-05' }),
      {
        cycleMode: 'faithful',
      },
    );
    expect(annual.blocks).toHaveLength(2);
    for (const b of annual.blocks) expect(b.plan?.validation).toBeTruthy();
  });
});

describe('год ТА: тейпер реально режет, а не только флаг', () => {
  it('WL_TAPER: объём и вес последней недели ниже, источник не мутирован', () => {
    const p1 = buildSSCyclePlan('ss-ta-general-8', baseInput({ weeks: 8, startDate: '2026-01-05' }), {
      cycleMode: 'faithful',
    });
    const p2 = buildSSCyclePlan('ss-ta-strength-8', baseInput({ weeks: 8, startDate: '2026-03-02' }), {
      cycleMode: 'faithful',
    });
    const lastIdx = p2.weeksData.length - 1;
    const beforeSets = p2.weeksData[lastIdx].totalSets || 0;
    const beforeMax = maxWeightOfWeek(p2.weeksData[lastIdx]);

    const annual = buildAnnualWithTaper([p1, p2], { competitionDate: '2026-04-27', taperWeeks: 1 });
    const last = annual.blocks[1];
    expect(last.competitionDate).toBe('2026-04-27');
    expect(last.taperWeeks).toBe(1);

    const tw = last.plan!.weeksData[lastIdx];
    expect(tw.taper).toBe(true);
    expect(tw.deload).toBe(false);
    expect(tw.totalSets || 0).toBeLessThan(beforeSets);
    expect(maxWeightOfWeek(tw)).toBeLessThan(beforeMax);
    // пересчёт сумм по факту workSets
    const setsByFact = tw.sessions.reduce(
      (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + (e.workSets || []).length, 0),
      0,
    );
    expect(tw.totalSets).toBe(setsByFact);
    expect(validateAnnualSSPhases(annual).filter((w) => w.includes('taper')).length).toBe(0);

    // исходный план из истории не мутирован
    expect(p2.weeksData[lastIdx].taper).toBeFalsy();
    expect(p2.weeksData[lastIdx].totalSets).toBe(beforeSets);
    expect(maxWeightOfWeek(p2.weeksData[lastIdx])).toBe(beforeMax);
  });

  it('не дублирует дат-тейпер: неделя с дата-тейпером только помечается', () => {
    const p1 = buildSSCyclePlan('ss-ta-general-8', baseInput({ weeks: 8, startDate: '2026-01-05' }), {
      cycleMode: 'faithful',
    });
    const p2 = buildSSCyclePlan(
      'ss-ta-strength-8',
      baseInput({ weeks: 8, startDate: '2026-03-02', competitionDate: '2026-04-27' }),
      { cycleMode: 'faithful' },
    );
    const lastIdx = p2.weeksData.length - 1;
    const dateTaperBefore = p2.weeksData[lastIdx].totalSets || 0;
    const annual = buildAnnualWithTaper([p1, p2], { competitionDate: '2026-04-27', taperWeeks: 1 });
    const tw = annual.blocks[1].plan!.weeksData[lastIdx];
    expect(tw.taper).toBe(true);
    // Объём уже ужат дат-тейпером — второй слой не применяется.
    expect(tw.totalSets).toBe(dateTaperBefore);
  });
});

describe('год ТА: competitionDate не вешается на чужой хвост', () => {
  it('8+12 нед, старт 2026-01-05, соревнование 2026-03-02 (нед 9) — без тейпера нед 20', () => {
    const annual = buildAnnualFromSSCycles(
      ['ss-ta-general-8', 'ss-ta-strength-8'],
      baseInput({ startDate: '2026-01-05', competitionDate: '2026-03-02' }),
      { cycleMode: 'faithful' },
    );
    const last = annual.blocks[annual.blocks.length - 1];
    expect(last.competitionDate).toBeUndefined();
    expect(last.taperWeeks).toBeUndefined();
    expect(last.plan!.weeksData[last.plan!.weeksData.length - 1].taper).toBe(false);
    expect(annual.warnings?.join(' ')).toMatch(/вне хвоста/);
    expect(last.plan!.validation?.warnings.join(' ')).toMatch(/вне хвоста/);
  });

  it('дата в хвосте последнего блока — competitionDate и тейпер ставятся', () => {
    const annual = buildAnnualFromSSCycles(
      ['ss-ta-general-8', 'ss-ta-strength-8'],
      baseInput({ startDate: '2026-01-05', competitionDate: '2026-04-27' }),
      { cycleMode: 'faithful' },
    );
    const last = annual.blocks[annual.blocks.length - 1];
    expect(last.competitionDate).toBe('2026-04-27');
    expect(last.taperWeeks).toBeGreaterThanOrEqual(1);
  });
});

describe('год ТА: даты сессий после finalize/тейпера', () => {
  it('второй блок стартует 2026-03-02, даты сессий не теряются', () => {
    const annual = buildAnnualFromSSCycles(
      ['ss-ta-general-8', 'ss-ta-strength-8'],
      baseInput({ startDate: '2026-01-05', competitionDate: '2026-04-27' }),
      { cycleMode: 'faithful' },
    );
    const second = annual.blocks[1].plan!;
    expect(second.inputSnapshot?.startDate).toBe('2026-03-02');
    expect(second.weeksData[0].sessions[0].date).toBe('2026-03-02');
    const lastWeek = second.weeksData[second.weeksData.length - 1];
    expect(lastWeek.taper).toBe(true);
    for (const sess of lastWeek.sessions) expect(sess.date).toBeTruthy();
    expect(annual.blocks[1].competitionDate).toBe('2026-04-27');
  });
});

describe('сезон: дата в прошлом не строит сезон', () => {
  it('weeksUntilDate <= 0 → blocks: [], totalWeeks 0, честный warning', () => {
    const p = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      daysPerWeek: 5,
      weeks: 12,
      goal: 'peaking',
      competitionDate: '2026-01-05',
      startDate: '2026-03-01',
    } as any);
    expect(p.blocks).toEqual([]);
    expect(p.totalWeeks).toBe(0);
    expect(p.requestedWeeks).toBe(0);
    expect(p.warnings.join(' ')).toMatch(/прошла/);
  });

  it('дата в будущем — сезон строится как раньше', () => {
    const p = recommendSeasonPlan({
      mode: 'weightlifting',
      level: 'intermediate',
      daysPerWeek: 5,
      weeks: 12,
      goal: 'peaking',
      competitionDate: '2026-06-01',
      startDate: '2026-03-01',
    } as any);
    expect(p.blocks.length).toBeGreaterThan(0);
    expect(p.totalWeeks).toBeGreaterThan(0);
  });
});

describe('saveAnnualSS: честный результат записи', () => {
  let store: any = {};
  let orig: any;
  beforeEach(() => {
    orig = (globalThis as any).localStorage;
    store = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => delete store[k],
    } as any;
  });
  afterEach(() => {
    (globalThis as any).localStorage = orig;
  });

  it('успешная запись → true и updatedAt в сохранённой копии', () => {
    const annual = buildAnnualFromSSCycles(['ss-ta-general-8'], baseInput({ weeks: 8 }), {
      cycleMode: 'faithful',
      progressBetweenBlocks: false,
    });
    expect(saveAnnualSS(annual)).toBe(true);
    const loaded = loadAnnualSS()!;
    expect(loaded.blocks).toHaveLength(1);
    expect(loaded.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('квота → false (раньше void молча глотал ошибку)', () => {
    const annual = buildAnnualFromSSCycles(['ss-ta-general-8'], baseInput({ weeks: 8 }), {
      cycleMode: 'faithful',
      progressBetweenBlocks: false,
    });
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: () => {
        const e: any = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      },
      removeItem: (k: string) => delete store[k],
    } as any;
    expect(saveAnnualSS(annual)).toBe(false);
  });
});
