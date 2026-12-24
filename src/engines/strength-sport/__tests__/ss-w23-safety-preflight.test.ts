/**
 * ss-w23-safety-preflight.test.ts — W1B (P0): TP-A-02/TP-A-03/TP-B-03.
 *
 * Покрывает:
 *  - preflight гейтов профиля в buildSSCyclePlan (fail-closed, faithful не обходит safety);
 *  - адаптацию шаблона (замены, rationale «🛡 Адаптация шаблона», warnings, immutability);
 *  - ошибки блокировки (шаблон/год) с понятным русским текстом;
 *  - checkinScore ≤2 → делод в движке (builder и faithful-цикл) при autoDeload=false;
 *  - readinessSafety: stop/redFlags → warning, checked:false → честное предупреждение, не передано → тишина;
 *  - мелкие PED/safety-хвосты (onCourse-лимиты, enhanced-бюджет инъекций, прогноз без ПЭД).
 */
import { describe, expect, it } from 'vitest';
import { getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import type { SSCycleTemplate } from '../../../data/ss-cycles/ss-types';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { injectTAWeakPoints } from '../strength-sport-ta-injection.engine';
import { buildAnnualFromSSCycles } from '../strength-sport-ss-annual.engine';
import { buildSeasonPlan, recommendSeasonPlan } from '../strength-sport-season-planner.engine';
import { collectTemplateExerciseIds } from '../strength-sport-program-gates.engine';
import { sessionLimitsFor } from '../strength-sport-limits';
import { computeBudgetSMFallback } from '../strength-sport-sm-injection.engine';
import { forecastPeak } from '../strength-sport-ta-forecast.engine';
import { ssRecoveryMultWithHrv } from '../strength-sport-shared-guards.engine';
import { handleStrengthSportWorkerRequest } from '../strength-sport-build-worker-handler';
import type { StrengthSportPlan } from '../strength-sport.types';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 80,
  yokeWalk: 220,
  farmersWalk: 150,
  atlasStone: 110,
} as any;

const baseCycle = (over: any = {}) =>
  ({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 5,
    workMax: WM,
    startDate: '2027-01-04',
    ...over,
  }) as any;

const baseBuilder = (over: any = {}) =>
  ({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 3,
    workMax: WM,
    ...over,
  }) as any;

function allIds(plan: StrengthSportPlan): string[] {
  return plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
}

function mustCycle(id: string): SSCycleTemplate {
  const t = getSSCycleById(id);
  if (!t) throw new Error(`Нет цикла ${id}`);
  return t;
}

describe('W1B preflight: чистый профиль и исключения (TP-A-03)', () => {
  it('(a) чистый профиль: faithful ss-ta-general-8 без 🛡-адаптаций и новых warnings', () => {
    const plan = buildSSCyclePlan('ss-ta-general-8', baseCycle(), { cycleMode: 'faithful' });
    const rtext = plan.rationale.join('\n');
    expect(rtext).not.toContain('🛡');
    expect(rtext).not.toContain('Адаптация шаблона');
    const wtext = (plan.validation?.warnings || []).join('\n');
    expect(wtext).not.toMatch(/🛡|Адаптация шаблона|не проверялись|Красный флаг\/стоп/);
    expect(plan.weeksData).toHaveLength(8);
    // Чистый профиль не должен добавлять /делод по чек-ину/.
    expect(rtext).not.toMatch(/Чек-ин/);
  });

  it('(b) excludedExercises: план собирается с заменой, excluded отсутствует, шаблон не мутирован', () => {
    const tpl = mustCycle('ss-ta-general-8');
    const before = JSON.stringify(tpl);
    const plan = buildSSCyclePlan(tpl, baseCycle({ excludedExercises: ['back_squat'] }), { cycleMode: 'faithful' });
    expect(JSON.stringify(tpl)).toBe(before);
    const ids = allIds(plan);
    expect(ids).not.toContain('back_squat');
    expect(collectTemplateExerciseIds(tpl)).toContain('back_squat');

    const adaptationLine = plan.rationale.find((r) => r.includes('🛡 Адаптация шаблона: back_squat →'));
    expect(adaptationLine).toBeTruthy();
    const m = adaptationLine!.match(/back_squat → ([a-z0-9_]+) \(exclusion_swap:/);
    expect(m).toBeTruthy();
    expect(m![1]).not.toBe('back_squat');
    expect(ids).toContain(m![1]);
    expect(plan.validation!.warnings.join(' ')).toMatch(/Адаптация шаблона под профиль/);
  });
});

describe('W1B preflight: травмы и подвижность', () => {
  it('(c) hard knee {exclude:true}: адаптация/замена без противопоказанных (либо понятный throw); soft — не блок', () => {
    const kneeHard = baseCycle({ injuries: [{ location: 'knee', exclude: true }] });
    const tpl = mustCycle('ss-ta-general-8');
    const before = JSON.stringify(tpl);
    let plan: StrengthSportPlan | null = null;
    let err: Error | null = null;
    try {
      plan = buildSSCyclePlan(tpl, kneeHard, { cycleMode: 'faithful' });
    } catch (e) {
      err = e as Error;
    }
    if (plan) {
      const ids = allIds(plan);
      for (const bad of ['back_squat', 'front_squat', 'overhead_squat_v2']) expect(ids).not.toContain(bad);
      expect(plan.rationale.join(' ')).toMatch(/safety_swap/);
      expect(JSON.stringify(tpl)).toBe(before);
    } else {
      expect(err?.message || '').toMatch(/несовместим с профилем/);
      expect(err?.message || '').toMatch(/травм|замена/i);
    }

    // Мягкая травма: не блокирует, работает существующий gentle-режим.
    const clean = buildSSCyclePlan('ss-ta-general-8', baseCycle(), { cycleMode: 'faithful' });
    const soft = buildSSCyclePlan('ss-ta-general-8', baseCycle({ injuries: [{ location: 'knee' }] }), {
      cycleMode: 'faithful',
    });
    expect(soft.weeksData).toHaveLength(8);
    expect(soft.rationale.join(' ')).not.toMatch(/🛡 Адаптация шаблона/);
    expect(soft.validation!.warnings.join(' ')).toMatch(/Щадящий режим/);
    const wClean = clean.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'back_squat')!
      .workSets[0].weight;
    const wSoft = soft.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'back_squat')!.workSets[0]
      .weight;
    expect(wSoft).toBeLessThan(wClean);
  });

  it('(d) mobilityRestrictions [shoulder]: адаптация/блок без сырого противопоказанного шаблона', () => {
    const tpl = mustCycle('ss-ta-general-8');
    const before = JSON.stringify(tpl);
    let plan: StrengthSportPlan | null = null;
    let err: Error | null = null;
    try {
      plan = buildSSCyclePlan(tpl, baseCycle({ mobilityRestrictions: ['shoulder'] }), { cycleMode: 'faithful' });
    } catch (e) {
      err = e as Error;
    }
    if (plan) {
      const ids = allIds(plan);
      expect(ids).not.toContain('snatch');
      expect(ids).not.toContain('push_press');
      expect(ids).not.toContain('overhead_squat_v2');
      expect(plan.rationale.join(' ')).toMatch(/mobility_swap/);
      expect(plan.validation!.warnings.join(' ')).toMatch(/Адаптация шаблона под профиль/);
      expect(JSON.stringify(tpl)).toBe(before);
    } else {
      expect(err?.message || '').toMatch(/несовместим с профилем/);
    }
  });

  it('(e) faithful не обходит safety: тот же excluded адаптирован/заблокирован в обоих режимах', () => {
    const tpl = mustCycle('ss-ta-general-8');
    const input = baseCycle({ excludedExercises: ['back_squat'] });
    for (const mode of ['faithful', 'adapt'] as const) {
      const plan = buildSSCyclePlan(tpl, input, { cycleMode: mode });
      expect(allIds(plan)).not.toContain('back_squat');
      expect(plan.rationale.join(' ')).toMatch(/🛡 Адаптация шаблона/);
    }
    // Гейт уровня/блокер тоже не обходится faithful.
    const advancedOnly = mustCycle('ss-ta-russian-12');
    expect(() => buildSSCyclePlan(advancedOnly, baseCycle({ level: 'beginner' }), { cycleMode: 'faithful' })).toThrow(
      /несовместим с профилем/,
    );
  });
});

describe('W1B preflight: год/сезон (потребители buildSSCyclePlan)', () => {
  it('(f) buildAnnualFromSSCycles: замена возможна → не падает, адаптация в rationale; blocked → понятная ошибка', () => {
    const ann = buildAnnualFromSSCycles(['ss-ta-general-8'], baseCycle({ excludedExercises: ['back_squat'] }), {
      cycleMode: 'faithful',
      annualOverlay: null,
      annualOverlaySM: null,
    });
    expect(ann.blocks).toHaveLength(1);
    const blockPlan = ann.blocks[0].plan!;
    expect(allIds(blockPlan)).not.toContain('back_squat');
    expect(blockPlan.rationale.join(' ')).toMatch(/🛡 Адаптация шаблона: back_squat →/);

    let err: Error | null = null;
    try {
      buildAnnualFromSSCycles(
        ['ss-ta-bulgarian'],
        baseCycle({ level: 'advanced', daysPerWeek: 6, cycleConsent: false }),
        { cycleMode: 'faithful', annualOverlay: null, annualOverlaySM: null },
      );
    } catch (e) {
      err = e as Error;
    }
    expect(err).toBeTruthy();
    expect(err!.message).toMatch(/^Год: блок ss-ta-bulgarian/);
    expect(err!.message).toMatch(/несовместим с профилем/);
    expect(err!.message).toMatch(/daily-max/i);
  });

  it('(f2) сезон (buildSeasonPlan): excluded-профиль адаптируется в блоках, не падает', () => {
    const season = recommendSeasonPlan({ mode: 'weightlifting', level: 'intermediate', daysPerWeek: 4, weeks: 20 });
    const annual = buildSeasonPlan(
      season,
      baseCycle({ daysPerWeek: 4, weeks: 20, excludedExercises: ['back_squat'] }),
      { cycleMode: 'faithful', progressBetweenBlocks: false },
    );
    expect(annual.blocks.length).toBe(season.blocks.length);
    expect(annual.blocks.some((b) => allIds(b.plan!).includes('back_squat'))).toBe(false);
    expect(annual.blocks.some((b) => (b.plan?.rationale || []).some((r) => r.includes('🛡 Адаптация шаблона')))).toBe(
      true,
    );
  });
});

describe('W1B readiness: checkinScore ≤2 → делод в движке (TP-B-03)', () => {
  it('(g) builder: checkinScore 2 → безопасный делод нед 1 независимо от autoDeload ', () => {
    for (const autoDeload of [false, true]) {
      const low = buildStrengthSportPlan(baseBuilder({ autoDeload, checkinScore: 2 }));
      const ctrl = buildStrengthSportPlan(baseBuilder({ autoDeload, checkinScore: 4 }));
      const w1low = low.weeksData.find((w) => w.week === 1)!;
      const w1ctrl = ctrl.weeksData.find((w) => w.week === 1)!;
      expect(w1low.deload, `autoDeload=${autoDeload}`).toBe(true);
      expect(w1ctrl.deload, `autoDeload=${autoDeload}`).toBeFalsy();
      expect(w1low.totalSets || 0).toBeLessThan(w1ctrl.totalSets || 0);
      expect(low.rationale.join(' ')).toMatch(/📋 Чек-ин 2\/5 → делод \(движок\)/);
      expect(ctrl.rationale.join(' ')).not.toMatch(/📋 Чек-ин/);
    }
    // короткий план (weeks<4): авто-делодов нет, но чек-ин ≤2 всё равно даёт делод нед 1
    const short = buildStrengthSportPlan(baseBuilder({ weeks: 4, checkinScore: 2 }));
    expect(short.weeksData[0].deload).toBe(true);
    expect(short.rationale.join(' ')).toMatch(/нед 1/);
  });

  it('(h) faithful-цикл: checkinScore 2 + autoDeload=false → безопасный делод нед 1 и rationale', () => {
    const tpl = mustCycle('ss-ta-general-8');
    const before = JSON.stringify(tpl);
    const low = buildSSCyclePlan(tpl, baseCycle({ autoDeload: false, checkinScore: 2 }), { cycleMode: 'faithful' });
    const ctrl = buildSSCyclePlan(tpl, baseCycle({ autoDeload: false, checkinScore: 4 }), { cycleMode: 'faithful' });
    expect(JSON.stringify(tpl)).toBe(before);
    const w1low = low.weeksData[0];
    const w1ctrl = ctrl.weeksData[0];
    expect(w1low.deload).toBe(true);
    expect(w1ctrl.deload).toBeFalsy();
    expect(w1low.totalSets || 0).toBeLessThan(w1ctrl.totalSets || 0);

    const exLow = w1low.sessions[0].exercises[0];
    const exCtrl = w1ctrl.sessions[0].exercises[0];
    expect(exLow.workSets[0].weight).toBeLessThan(exCtrl.workSets[0].weight);
    expect(exLow.workSets.every((ws) => ws.rir === 4)).toBe(true);
    for (const wk of low.weeksData) {
      for (const s of wk.sessions) {
        for (const e of s.exercises) expect(e.sets, `${wk.week}/${e.id}`).toBe(e.workSets.length);
      }
    }
    const sumSets = w1low.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
    expect(w1low.totalSets).toBe(sumSets);
    expect(low.rationale.join(' ')).toMatch(/📋 Чек-ин 2\/5 → делод \(движок\)/);
    expect(low.rationale.join(' ')).toMatch(/нед 1/);
  });
});

describe('W1B readinessSafety в build path (TP-B-03)', () => {
  it('(i) stop/redFlags → warning, plan собирается; checked:false → честное предупреждение; не передан → тишина', () => {
    const bStop = buildStrengthSportPlan(
      baseBuilder({ weeks: 4, readinessSafety: { stop: true, note: 'острая боль' } }),
    );
    const bStopText = bStop.validation!.warnings.join(' ');
    expect(bStopText).toMatch(/Красный флаг\/стоп/);
    expect(bStopText).toMatch(/к врачу/);
    expect(bStop.weeksData).toHaveLength(4);
    expect(bStop.buildWarnings!.join(' ')).toMatch(/Красный флаг\/стоп/);

    const cStop = buildSSCyclePlan('ss-ta-general-8', baseCycle({ readinessSafety: { stop: true } }), {
      cycleMode: 'faithful',
    });
    expect(cStop.validation!.warnings.join(' ')).toMatch(/Красный флаг\/стоп/);

    const bRed = buildStrengthSportPlan(baseBuilder({ weeks: 4, readinessSafety: { redFlags: true } }));
    expect(bRed.validation!.warnings.join(' ')).toMatch(/Красный флаг\/стоп/);

    const bUnchecked = buildStrengthSportPlan(baseBuilder({ weeks: 4, readinessSafety: { checked: false } }));
    expect(bUnchecked.validation!.warnings.join(' ')).toMatch(/не проверялись/);
    expect(bUnchecked.validation!.warnings.join(' ')).toMatch(/это не значит/);
    const cUnchecked = buildSSCyclePlan('ss-ta-general-8', baseCycle({ readinessSafety: { checked: false } }), {
      cycleMode: 'faithful',
    });
    expect(cUnchecked.validation!.warnings.join(' ')).toMatch(/не проверялись/);

    const bCaution = buildStrengthSportPlan(baseBuilder({ weeks: 4, readinessSafety: { caution: true } }));
    expect(bCaution.validation!.warnings.join(' ')).toMatch(/Осторожно: готовность/);

    const bNone = buildStrengthSportPlan(baseBuilder({ weeks: 4 }));
    const cNone = buildSSCyclePlan('ss-ta-general-8', baseCycle(), { cycleMode: 'faithful' });
    for (const p of [bNone, cNone]) {
      expect(p.validation!.warnings.join(' ')).not.toMatch(
        /Готовность\/боль не проверялись|Красный флаг\/стоп|Осторожно: готовность/,
      );
    }
  });
});

describe('W1B immutability/determinism и мелкие чистки', () => {
  it('(j) адаптированная сборка не мутирует вход/шаблон и детерминирована', () => {
    const tpl = mustCycle('ss-ta-general-8');
    const input = baseCycle({ excludedExercises: ['back_squat'] });
    const beforeT = JSON.stringify(tpl);
    const beforeI = JSON.stringify(input);
    const a = buildSSCyclePlan(tpl, input, { cycleMode: 'faithful' });
    const b = buildSSCyclePlan(tpl, input, { cycleMode: 'faithful' });
    expect(JSON.stringify(tpl)).toBe(beforeT);
    expect(JSON.stringify(input)).toBe(beforeI);
    expect(JSON.stringify(a.weeksData)).toBe(JSON.stringify(b.weeksData));
    expect(JSON.stringify(a.rationale)).toBe(JSON.stringify(b.rationale));
    expect(JSON.stringify(a.validation!.warnings)).toBe(JSON.stringify(b.validation!.warnings));
  });

  it('(k) PED/safety-хвосты: onCourse не даёт лимитов, enhanced-бюджет инъекций 110, прогноз без ПЭД', () => {
    expect(sessionLimitsFor('beginner', 5, true).maxSets).toBe(24);
    expect(sessionLimitsFor('intermediate', 5, true).maxSets).toBe(sessionLimitsFor('intermediate', 5, false).maxSets);
    expect(computeBudgetSMFallback('enhanced')).toBe(110);
    expect(computeBudgetSMFallback('advanced')).toBe(110);
    const f1 = forecastPeak({ snatch: 80, cleanJerk: 100 }, { weeks: 8, level: 'intermediate' });
    const f2 = forecastPeak({ snatch: 80, cleanJerk: 100 }, { weeks: 8, level: 'intermediate' });
    expect(f1).toEqual(f2);
  });
});

describe('W23 регрессии ревью: mock/excluded/critical (P0/P1)', () => {
  it('профиль ПЭД на границе engine: объекты веществ → только имена, без доз в снимке', () => {
    const plan = buildStrengthSportPlan(
      baseBuilder({
        peds: [
          { name: 'testosterone', doseMg: 500 },
          { id: 'tren', doseMg: 200 },
        ] as any,
      }),
    );
    expect(plan.inputSnapshot?.peds).toEqual(['testosterone', 'tren']);
    expect(JSON.stringify(plan.inputSnapshot)).not.toContain('doseMg');
  });

  it('mock-неделя цикла не обходит excluded/mobility (ss-ta-complete-12)', () => {
    const input = baseCycle({ excludedExercises: ['snatch'], mobilityRestrictions: ['shoulder'] });
    let plan: StrengthSportPlan | null = null;
    let errText = '';
    try {
      plan = buildSSCyclePlan('ss-ta-complete-12', input, { cycleMode: 'faithful' });
    } catch (e) {
      errText = e instanceof Error ? e.message : String(e);
    }
    if (plan) {
      expect(allIds(plan)).not.toContain('snatch');
      expect(plan.weeksData.flatMap((w) => w.sessions).some((s) => s.sessionTag === 'mock_meet')).toBe(false);
      expect(plan.validation?.warnings.join(' ')).toMatch(/Mock-недели/);
    } else {
      expect(errText).toMatch(/несовместим|профил|blocked/i);
    }
  });

  it('финализатор и TA-инъекции не возвращают excluded-упражнения', () => {
    const ex = ['plate_pinch', 'dead_hang', 'plank', 'sandbag_carry', 'hammer_curl'];
    const sm = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'advanced',
      weeks: 4,
      daysPerWeek: 5,
      workMax: WM,
      equipment: ['barbell', 'other'],
      startDate: '2027-01-04',
      excludedExercises: ex,
    } as any);
    const fin = finalizeStrengthSportPlan(sm);
    for (const id of ex) expect(allIds(fin), `finalize вернул excluded ${id}`).not.toContain(id);

    const corrList = [
      'deficit_snatch',
      'pause_snatch',
      'snatch_pull',
      'segment_snatch',
      'slow_pull_snatch',
      'snatch_deadlift',
    ];
    const wl = buildStrengthSportPlan(baseBuilder({ excludedExercises: corrList }));
    const inj = injectTAWeakPoints(wl, ['snatch_off_floor']);
    for (const id of corrList) expect(allIds(inj.plan), `inject вернул excluded ${id}`).not.toContain(id);
  });

  it('builder: контест-инъекции не возвращают упражнения, запрещённые профилем (mobility)', () => {
    const plan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'peaking',
      level: 'advanced',
      weeks: 4,
      daysPerWeek: 4,
      workMax: WM,
      equipment: ['barbell', 'other'],
      startDate: '2027-01-04',
      competitionDate: '2027-02-01',
      mobilityRestrictions: ['lower_back'],
      contest: {
        name: 'Test',
        events: [{ id: 'yoke_walk' }, { id: 'atlas_stone_load' }, { id: 'deadlift' }],
      },
    } as any);
    const ids = allIds(plan);
    for (const bad of ['yoke_walk', 'atlas_stone_load', 'deadlift', 'farmers_walk_heavy', 'frame_carry']) {
      expect(ids, `builder вернул запрещённое mobility ${bad}`).not.toContain(bad);
    }
  });

  it('short builder + checkin ≤2 и autoDeload=true: делод 1-й недели (ревью P1)', () => {
    const low = buildStrengthSportPlan(baseBuilder({ autoDeload: true, checkinScore: 2 }));
    const ctrl = buildStrengthSportPlan(baseBuilder({ autoDeload: true, checkinScore: 4 }));
    expect(low.weeksData[0].deload).toBe(true);
    expect(ctrl.weeksData[0].deload).toBeFalsy();
  });
});

describe('P2 закрытие: HRV parity cycle↔builder и скрытие mockMeet при исключениях', () => {
  const HRV_ADVERSE = [55, 50, 48, 45, 42, 40, 38];

  it('HRV-история: cycle weeklyBudget = builder и ≤ без истории; нота только при ≥7 значениях', () => {
    const inputBase = baseCycle({ bodyFat: 20, sleepHours: 7, stressLevel: 4 });
    const planWithout = buildSSCyclePlan('ss-ta-general-8', inputBase, { cycleMode: 'faithful' });
    const planWith = buildSSCyclePlan(
      'ss-ta-general-8',
      { ...inputBase, hrvHistory: [...HRV_ADVERSE] },
      {
        cycleMode: 'faithful',
      },
    );
    const planShort = buildSSCyclePlan(
      'ss-ta-general-8',
      { ...inputBase, hrvHistory: HRV_ADVERSE.slice(0, 3) },
      {
        cycleMode: 'faithful',
      },
    );

    expect(planWith.weeklyBudget).toBeLessThanOrEqual(planWithout.weeklyBudget!);
    const builderWith = buildStrengthSportPlan({ ...inputBase, hrvHistory: [...HRV_ADVERSE] });
    expect(planWith.weeklyBudget).toBe(builderWith.weeklyBudget);

    expect(planWith.rationale.join('\n')).toContain('HRV-история');
    expect(planWithout.rationale.join('\n')).not.toContain('HRV-история');
    expect(planShort.rationale.join('\n')).not.toContain('HRV-история');
    expect(planShort.weeklyBudget).toBe(planWithout.weeklyBudget);
  });

  it('mockMeet скрыт при excludedExercises snatch / clean_and_jerk; контроль без исключений — есть', () => {
    const control = buildSSCyclePlan('ss-ta-complete-12', baseCycle(), { cycleMode: 'faithful' });
    expect(control.mockMeet).toBeTruthy();

    for (const lift of ['snatch', 'clean_and_jerk']) {
      const plan = buildSSCyclePlan('ss-ta-complete-12', baseCycle({ excludedExercises: [lift] }), {
        cycleMode: 'faithful',
      });
      expect(plan.mockMeet, lift).toBeFalsy();
      expect(plan.mockMeetWeek, lift).toBeFalsy();
      expect(plan.mockMeetWarnings, lift).toBeFalsy();
      const hasMockSession = plan.weeksData.some((w) => w.sessions.some((s) => s.sessionTag === 'mock_meet'));
      expect(hasMockSession, lift).toBe(false);
    }
  });

  it('одиночный hrvMs не читает localStorage: storage seed не меняет builder/cycle/worker; helper детерминирован', () => {
    const baseInput = baseBuilder({ hrvMs: 40, bodyFat: 20, sleepHours: 7, stressLevel: 4 });
    const cycleInput = baseCycle({ hrvMs: 40, bodyFat: 20, sleepHours: 7, stressLevel: 4 });
    const builderBefore = JSON.stringify(buildStrengthSportPlan(baseInput));
    const cycleBefore = JSON.stringify(buildSSCyclePlan('ss-ta-general-8', cycleInput, { cycleMode: 'faithful' }));
    const stored = JSON.stringify([{ hrvMs: 60 }, { hrvMs: 60 }, { hrvMs: 60 }, { hrvMs: 40 }]);
    localStorage.setItem('he_hrv_log', stored);
    try {
      expect(JSON.stringify(buildStrengthSportPlan(baseInput))).toBe(builderBefore);
      expect(JSON.stringify(buildSSCyclePlan('ss-ta-general-8', cycleInput, { cycleMode: 'faithful' }))).toBe(
        cycleBefore,
      );
      const direct = buildStrengthSportPlan(baseInput);
      const workerNoSnap = handleStrengthSportWorkerRequest({ kind: 'build', input: baseInput }, {});
      const workerSnap = handleStrengthSportWorkerRequest({ kind: 'build', input: baseInput }, { he_hrv_log: stored });
      expect(JSON.stringify(workerNoSnap.plan)).toBe(JSON.stringify(direct));
      expect(JSON.stringify(workerSnap.plan)).toBe(JSON.stringify(direct));
    } finally {
      localStorage.removeItem('he_hrv_log');
    }
    // helper: мусор/короткая история → note null и множитель без HRV; ≥7 значений → note + снижение
    const junk = ssRecoveryMultWithHrv({ hrvHistory: [60, NaN, -5, 0, 60] });
    expect(junk.note).toBeNull();
    expect(junk.recoveryMult).toBe(ssRecoveryMultWithHrv({}).recoveryMult);
    const withHist = ssRecoveryMultWithHrv({ hrvHistory: [...HRV_ADVERSE] });
    expect(withHist.note).toMatch(/HRV-история \(7 значений\)/);
    expect(withHist.recoveryMult).toBeLessThan(ssRecoveryMultWithHrv({}).recoveryMult);
  });
});
