/**
 * ta-cycle-integrity-2026-11.test.ts — целостность сборки ТА-циклов (аудит 2026-11).
 *
 * Локи:
 * 1) тейпер один слой: дат-тейпер не складывается с внешним и с шаблонным;
 * 2) wk.taper=true только когда тейпер реально применён (Gantt не врёт);
 * 3) totalSets/totalTonnage пересчитаны после тейперов/mock/DUP;
 * 4) pct после изменения веса = фактический вес / база (volume-audit не видит старый %);
 * 5) explicit mock-неделя: plan.mockMeet из фактических заявок, а не из attemptMax;
 * 6) inputSnapshot.daysPerWeek — фактическая частота из weeksData (+ варнинг вне вилки);
 * 7) пустой/битый workMax — честный варнинг вместо молчаливых 60/80/100;
 * 8) даты сессий — по учебным дням (Пн/Ср/Пт), а не 5 календарных подряд;
 * 9) Masters: cap частоты не обещается карточкой при более частом плане.
 */
import { describe, expect, it } from 'vitest';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildMockMeet } from '../strength-sport-ta-mock.engine';
import { WL_TAPER, WINWOOD_TAPER } from '../strength-sport-taper.engine';
import type { StrengthSportPlan } from '../strength-sport.types';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';
import { SS_TA_COMPLETE_12 } from '../../../data/ss-cycles/ss-ta-complete-12';
import { SS_TA_TAPER_2 } from '../../../data/ss-cycles/ss-ta-taper-2';
import type { SSCycleTemplate } from '../../../data/ss-cycles/ss-types';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 80,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
} as any;

const inputFor = (over: any = {}) =>
  ({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 5,
    workMax: WM,
    equipment: ['barbell', 'other'],
    ...over,
  }) as any;

/** Недельные суммы обязаны совпадать с фактическими сетами/тоннажем. */
function expectWeekTotals(plan: StrengthSportPlan) {
  for (const wk of plan.weeksData) {
    const sets = wk.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
    const tonnage = wk.sessions.reduce(
      (a, s) =>
        a +
        s.exercises.reduce((x, e) => x + e.workSets.reduce((q, ws) => q + Number(ws.weight) * Number(ws.reps), 0), 0),
      0,
    );
    expect(wk.totalSets, `w${wk.week}: totalSets`).toBe(sets);
    expect(wk.totalTonnage, `w${wk.week}: totalTonnage`).toBe(tonnage);
  }
}

/** Синтетический 2-недельный ТА-цикл: один день, 4×3 рывка 80%. */
function synthTaperCycle(): SSCycleTemplate {
  const day = {
    tag: 'snatch_day',
    character: 'тяж' as const,
    exercises: [{ id: 'snatch', name: 'Рывок', group: 'olympic', sets: [{ pct: 0.8, reps: 3, sets: 4 }] }],
  };
  const weeks = [[day], [day]];
  return {
    meta: {
      id: 'synth-taper-layer',
      title: 'Синтетика: один слой тейпера',
      mode: 'weightlifting',
      weeks: 2,
      sessionsPerWeek: 1,
      level: ['intermediate'],
      period: 'peak',
      equipment: ['barbell'],
      description: 'Синтетический шаблон для проверки единственного слоя тейпера.',
      howItWorks: 'Одна сессия в неделю, одинаковые 4×3 80%.',
      conditions: ['—'],
    },
    week1: weeks[0],
    weeks,
  } as SSCycleTemplate;
}

describe('тейпер: один слой', () => {
  it('дат-тейпер не складывается с внешним (week 2: только ×0.75, не ×0.92 сверху)', () => {
    const withDate = buildSSCyclePlan(
      synthTaperCycle(),
      inputFor({
        weeks: 2,
        daysPerWeek: 1,
        goal: 'peaking',
        taperWeeks: 2,
        startDate: '2026-01-05',
        competitionDate: '2026-01-12',
      }),
      { cycleMode: 'faithful' },
    );
    const week2 = withDate.weeksData[1];
    const snatch = week2.sessions[0].exercises.find((e) => e.id === 'snatch')!;
    // cessation 0–1 день: vol ×0.35 (4→2 сета), вес ×0.75 → 65×0.75=48.75→50.
    expect(snatch.workSets).toHaveLength(2);
    expect(snatch.workSets[0].weight).toBe(50);
    expect(snatch.workSets[0].pct).toBe(63); // 50/80 = 62.5 → 63
    expect(week2.taper).toBe(true);
    // Внешний тейпер без даты — единственный слой и константа WL_TAPER (W-1 0.90):
    // 65×0.90=58.5→57.5 (раньше было ошибочное ×0.92=60 для обоих режимов).
    const outerOnly = buildSSCyclePlan(
      synthTaperCycle(),
      inputFor({ weeks: 2, daysPerWeek: 1, goal: 'peaking', taperWeeks: 2 }),
      { cycleMode: 'faithful' },
    );
    expect(outerOnly.weeksData[1].sessions[0].exercises[0].workSets[0].weight).toBe(57.5);
    // pct = вес / база недели: 57.5/80=71.875→72.
    expect(outerOnly.weeksData[1].sessions[0].exercises[0].workSets[0].pct).toBe(72);
  });

  it('шаблонный тейпер не дублируется дат-тейпером (taper-2: нед.2 как без даты)', () => {
    const plain = buildSSCyclePlan(SS_TA_TAPER_2, inputFor({ weeks: 2, daysPerWeek: 4 }), { cycleMode: 'faithful' });
    const withDate = buildSSCyclePlan(
      SS_TA_TAPER_2,
      inputFor({
        weeks: 2,
        daysPerWeek: 4,
        goal: 'peaking',
        startDate: '2026-01-05',
        competitionDate: '2026-01-19',
      }),
      { cycleMode: 'faithful' },
    );
    expect(withDate.weeksData[1].totalSets).toBe(plain.weeksData[1].totalSets);
    const plainWeights = plain.weeksData[1].sessions.flatMap((s) =>
      s.exercises.flatMap((e) => e.workSets.map((w) => w.weight)),
    );
    const dateWeights = withDate.weeksData[1].sessions.flatMap((s) =>
      s.exercises.flatMap((e) => e.workSets.map((w) => w.weight)),
    );
    expect(dateWeights).toEqual(plainWeights);
    expect(withDate.validation!.warnings.some((w) => w.includes('двойной'))).toBe(true);
    expect(withDate.weeksData[1].taper).toBe(true);
  });

  it('explicit mock-неделя не тейперится датой (3 попытки 92/97/102 сохраняются)', () => {
    const plan = buildSSCyclePlan(
      SS_TA_COMP_12,
      inputFor({
        weeks: 12,
        daysPerWeek: 5,
        goal: 'peaking',
        startDate: '2026-01-05',
        competitionDate: '2026-03-30',
      }),
      { cycleMode: 'faithful' },
    );
    const snatch = plan.weeksData[11].sessions
      .find((s) => s.sessionTag === 'snatch_day')!
      .exercises.find((e) => e.id === 'snatch')!;
    expect(snatch.workSets.map((s) => s.pct)).toEqual([92, 97, 102]);
  });
});

describe('wk.taper отражает реальный тейпер', () => {
  it('comp-12 без даты: обычные peaking-недели не помечены тейпером', () => {
    const plan = buildSSCyclePlan(SS_TA_COMP_12, inputFor({ weeks: 12, daysPerWeek: 5 }), { cycleMode: 'faithful' });
    for (const wk of plan.weeksData.slice(0, 11)) expect(wk.taper, `w${wk.week}`).toBe(false);
    expect(plan.weeksData[11].taper).toBe(true); // шаблонный тейпер
  });

  it('внешний тейпер (peaking, taperWeeks) ставит taper на хвостовые недели', () => {
    const plan = buildSSCyclePlan('ss-ta-general-8', inputFor({ weeks: 8, goal: 'peaking', taperWeeks: 2 }), {
      cycleMode: 'faithful',
    });
    expect(plan.weeksData[5].taper).toBe(false);
    expect(plan.weeksData[6].taper).toBe(true);
    expect(plan.weeksData[7].taper).toBe(true);
  });

  it('внешний тейпер без даты: множители WL_TAPER/WINWOOD_TAPER по неделям и текст rationale', () => {
    const cases = [
      { id: 'ss-ta-general-8', mode: 'weightlifting', label: 'WL_TAPER', table: WL_TAPER },
      { id: 'ss-sm-moving-8', mode: 'strongman', label: 'Winwood', table: WINWOOD_TAPER },
    ] as const;
    for (const c of cases) {
      const mk = (taperWeeks: number) =>
        buildSSCyclePlan(c.id, inputFor({ mode: c.mode, weeks: 8, daysPerWeek: 4, goal: 'peaking', taperWeeks }), {
          cycleMode: 'faithful',
        });
      const base = mk(0);
      const tapered = mk(2);
      for (const week of [7, 8]) {
        const weekFromEnd = 8 - week + 1;
        const tw = c.table[weekFromEnd <= 1 ? 1 : 2];
        const baseEx = base.weeksData[week - 1].sessions.flatMap((s) => s.exercises);
        const tapEx = tapered.weeksData[week - 1].sessions.flatMap((s) => s.exercises);
        expect(tapEx.length, `${c.id} w${week}`).toBe(baseEx.length);
        for (let i = 0; i < baseEx.length; i++) {
          const b = baseEx[i];
          const t = tapEx[i];
          const minS = b.id === 'tire_flip' ? 1 : 2;
          expect(t.sets, `${c.id} w${week} ${b.id} sets`).toBe(Math.max(minS, Math.round(b.sets * tw.volumeMult)));
          if (b.workSets[0].weight > 0) {
            expect(t.workSets[0].weight, `${c.id} w${week} ${b.id} weight`).toBe(
              Math.round((b.workSets[0].weight * tw.intensityPctMult) / 2.5) * 2.5,
            );
          }
          const expectedRir = tw.assistance === 'none' ? 3 : tw.assistance === 'reduced' ? 2 : null;
          if (expectedRir != null) expect(t.workSets[0].rir, `${c.id} w${week} ${b.id} rir`).toBe(expectedRir);
        }
      }
      const text = tapered.rationale.join(' ');
      expect(text, c.id).toContain('Тапер плана');
      expect(text, c.id).toContain(c.label);
      expect(text, c.id).toContain(`×${c.table[2].volumeMult}`);
      expect(text, c.id).toContain(`×${c.table[2].intensityPctMult}`);
      expect(text, c.id).toContain(`×${c.table[1].volumeMult}`);
      expect(text, c.id).toContain(`×${c.table[1].intensityPctMult}`);
    }
  });

  it('Волна 13: делод+тейпер цикла использует WL/Winwood (не 0.45/0.9/RIR1)', () => {
    const mkSm = (tw: number) =>
      buildSSCyclePlan(
        'ss-sm-press-6',
        inputFor({ mode: 'strongman', weeks: 6, daysPerWeek: 4, goal: 'peaking', taperWeeks: tw }),
        { cycleMode: 'faithful' },
      );
    const baseSm = mkSm(0);
    const tapSm = mkSm(2);
    expect(baseSm.weeksData[5].phase).toBe('deload');
    const bSm = baseSm.weeksData[5].sessions.flatMap((s) => s.exercises);
    const tSm = tapSm.weeksData[5].sessions.flatMap((s) => s.exercises);
    expect(tSm.length).toBe(bSm.length);
    for (let i = 0; i < bSm.length; i++) {
      const b = bSm[i];
      const t = tSm[i];
      const minS = b.id === 'tire_flip' ? 1 : 2;
      expect(t.sets, `sm w6 ${b.id} sets`).toBe(Math.max(minS, Math.round(b.sets * WINWOOD_TAPER[1].volumeMult)));
      if (b.workSets[0].weight > 0) {
        expect(t.workSets[0].weight, `sm w6 ${b.id} weight`).toBe(
          Math.round((b.workSets[0].weight * WINWOOD_TAPER[1].intensityPctMult) / 2.5) * 2.5,
        );
      }
      expect(t.rir, `sm w6 ${b.id} rir`).toBe(3);
    }
    const smText = tapSm.rationale.join(' ');
    expect(smText).toMatch(/делод W-1: объём ×0\.45, вес ×0\.5/);
    expect(smText).not.toMatch(/делод W-1: объём ×0\.45, вес ×0\.9/);
    // W-2 (нед.5) — Winwood[2]
    const bSm5 = baseSm.weeksData[4].sessions.flatMap((s) => s.exercises);
    const tSm5 = tapSm.weeksData[4].sessions.flatMap((s) => s.exercises);
    for (let i = 0; i < bSm5.length; i++) {
      const b = bSm5[i];
      const t = tSm5[i];
      if (b.workSets[0].weight > 0)
        expect(t.workSets[0].weight).toBe(
          Math.round((b.workSets[0].weight * WINWOOD_TAPER[2].intensityPctMult) / 2.5) * 2.5,
        );
      expect(t.rir).toBe(2);
    }

    const mkWl = (tw: number) =>
      buildSSCyclePlan(
        'ss-ta-base-6',
        inputFor({ mode: 'weightlifting', weeks: 6, daysPerWeek: 5, goal: 'peaking', taperWeeks: tw }),
        { cycleMode: 'faithful' },
      );
    const baseWl = mkWl(0);
    const tapWl = mkWl(2);
    expect(baseWl.weeksData[5].phase).toBe('deload');
    const bWl = baseWl.weeksData[5].sessions.flatMap((s) => s.exercises);
    const tWl = tapWl.weeksData[5].sessions.flatMap((s) => s.exercises);
    for (let i = 0; i < bWl.length; i++) {
      const b = bWl[i];
      const t = tWl[i];
      if (b.workSets[0].weight > 0)
        expect(t.workSets[0].weight, `wl w6 ${b.id} weight`).toBe(
          Math.round((b.workSets[0].weight * WL_TAPER[1].intensityPctMult) / 2.5) * 2.5,
        );
      expect(t.rir, `wl w6 ${b.id} rir`).toBe(2);
    }
    const wlText = tapWl.rationale.join(' ');
    expect(wlText).toMatch(/делод W-1: объём ×0\.6, вес ×0\.9/);
  });

  it('Волна 13: toro4 W-1 цикл 0.65/0.65, rationale содержит фактические множители', () => {
    const base = buildSSCyclePlan(
      'ss-sm-moving-8',
      inputFor({ mode: 'strongman', weeks: 8, daysPerWeek: 4, goal: 'peaking', taperWeeks: 0 }),
      { cycleMode: 'faithful' },
    );
    const tap = buildSSCyclePlan(
      'ss-sm-moving-8',
      inputFor({ mode: 'strongman', weeks: 8, daysPerWeek: 4, goal: 'peaking', taperWeeks: 2, blockModel: 'toro4' }),
      { cycleMode: 'faithful' },
    );
    const b8 = base.weeksData[7].sessions.flatMap((s) => s.exercises);
    const t8 = tap.weeksData[7].sessions.flatMap((s) => s.exercises);
    for (let i = 0; i < b8.length; i++) {
      const b = b8[i];
      const t = t8[i];
      const minS = b.id === 'tire_flip' ? 1 : 2;
      expect(t.sets, `toro ${b.id} sets`).toBe(Math.max(minS, Math.round(b.sets * 0.65)));
      if (b.workSets[0].weight > 0)
        expect(t.workSets[0].weight, `toro ${b.id} weight`).toBe(Math.round((b.workSets[0].weight * 0.65) / 2.5) * 2.5);
    }
    const text = tap.rationale.join(' ');
    expect(text).toMatch(/toro4/);
    expect(text).toContain('объём ×0.65, вес ×0.65');
    expect(text).not.toContain('объём ×0.45, вес ×0.5');
  });

  it('Волна 13: taperWeeks 3 в цикле = 2, без W-3 в rationale', () => {
    const mk = (tw: number) =>
      buildSSCyclePlan(
        'ss-sm-press-6',
        inputFor({ mode: 'strongman', weeks: 6, daysPerWeek: 4, goal: 'peaking', taperWeeks: tw }),
        { cycleMode: 'faithful' },
      );
    const two = mk(2);
    const three = mk(3);
    expect(JSON.stringify(three.weeksData)).toBe(JSON.stringify(two.weeksData));
    expect(three.rationale.join(' ')).not.toMatch(/W-3/);
  });

  it('Волна 13: дат-тейпер не применяется на deload-неделе цикла (как и в builder)', () => {
    const baseInput = inputFor({
      mode: 'strongman',
      weeks: 4,
      daysPerWeek: 4,
      goal: 'strength',
      taperWeeks: 0,
      startDate: '2027-01-04',
    });
    const withoutDate = buildSSCyclePlan('ss-sm-531-4', baseInput, { cycleMode: 'faithful' });
    const withDate = buildSSCyclePlan(
      'ss-sm-531-4',
      { ...baseInput, competitionDate: '2027-02-08' },
      { cycleMode: 'faithful' },
    );
    expect(withDate.weeksData[3].phase).toBe('deload');
    expect(JSON.stringify(withDate.weeksData)).toBe(JSON.stringify(withoutDate.weeksData));
  });

  it('дат-тейпер ставит taper (ближняя неделя к старту)', () => {
    const plan = buildSSCyclePlan(
      'ss-ta-general-8',
      inputFor({ weeks: 8, startDate: '2026-09-01', competitionDate: '2026-09-03' }),
      { cycleMode: 'faithful' },
    );
    expect(plan.weeksData[0].taper).toBe(true);
    expect(plan.rationale.join(' ')).toMatch(/Дата-тейпер/);
  });
});

describe('суммы недели пересчитаны после мутаций', () => {
  it('mock + тейпер + дат-тейпер: totalSets/totalTonnage = фактическим сетам', () => {
    const plan = buildSSCyclePlan(
      SS_TA_COMP_12,
      inputFor({
        weeks: 12,
        daysPerWeek: 5,
        goal: 'peaking',
        startDate: '2026-01-05',
        competitionDate: '2026-03-30',
      }),
      { cycleMode: 'faithful' },
    );
    expectWeekTotals(plan);
  });

  it('DUP в adapt: суммы пересчитаны после изменения весов/повторов', () => {
    const plan = buildSSCyclePlan('ss-ta-general-8', inputFor({ dupMode: 'heavy_light' }), { cycleMode: 'adapt' });
    expect(plan.rationale.join(' ')).toMatch(/DUP heavy_light/);
    expectWeekTotals(plan);
  });
});

describe('pct = фактический вес / база', () => {
  it('дат-тейпер: pct сетов пересчитан (50/80 = 63%)', () => {
    const plan = buildSSCyclePlan(
      synthTaperCycle(),
      inputFor({
        weeks: 2,
        daysPerWeek: 1,
        goal: 'peaking',
        taperWeeks: 2,
        startDate: '2026-01-05',
        competitionDate: '2026-01-12',
      }),
      { cycleMode: 'faithful' },
    );
    const snatch = plan.weeksData[1].sessions[0].exercises[0];
    for (const ws of snatch.workSets) expect(ws.pct).toBe(Math.round((ws.weight / 80) * 100));
  });

  it('контест-прогрессия: pct log_press пересчитан от базы, а не старый 70%', () => {
    const plan = buildSSCyclePlan(
      'ss-sm-531-4',
      {
        ...inputFor({
          mode: 'strongman',
          weeks: 4,
          daysPerWeek: 4,
          workMax: WM,
          contest: { events: [{ id: 'log_press', weight: 100 }] },
        }),
      },
      { cycleMode: 'faithful' },
    );
    // База log_press = собственный logPress 80 (event-specific max, не overheadPress).
    for (const wk of plan.weeksData.slice(0, 3)) {
      const log = wk.sessions.flatMap((s) => s.exercises).find((e) => e.id === 'log_press')!;
      for (const ws of log.workSets) expect(ws.pct, `w${wk.week}`).toBe(Math.round((ws.weight / 80) * 100));
    }
    expect(plan.weeksData[0].sessions[0].exercises.find((e) => e.id === 'log_press')!.workSets[0].pct).toBeGreaterThan(
      70,
    );
  });

  it('DUP: pct сетов, чей вес изменён, пересчитан от базы', () => {
    const plan = buildSSCyclePlan('ss-ta-general-8', inputFor({ dupMode: 'heavy_light' }), { cycleMode: 'adapt' });
    for (const wk of plan.weeksData) {
      if (wk.deload) continue;
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          if (ex.id !== 'snatch') continue;
          for (const ws of ex.workSets) expect(ws.pct).toBe(Math.round((ws.weight / 80) * 100));
        }
      }
    }
  });
});

describe('mock: explicit-неделя = фактические заявки', () => {
  it('comp-12: mockMeet = заявки недели и не зависит от attemptsFromForecast', () => {
    const base = buildSSCyclePlan(
      SS_TA_COMP_12,
      inputFor({ weeks: 12, daysPerWeek: 5, contestStrategy: 'aggressive' }),
      { cycleMode: 'faithful' },
    );
    const projected = buildSSCyclePlan(
      SS_TA_COMP_12,
      inputFor({ weeks: 12, daysPerWeek: 5, contestStrategy: 'aggressive', attemptsFromForecast: true }),
      { cycleMode: 'faithful' },
    );
    expect(projected.attemptBasis).toBe('projected');
    // Explicit mock: карточка от фактических сетов, поэтому projection её не сдвигает.
    expect(projected.mockMeet!.snatch).toEqual(base.mockMeet!.snatch);
    expect(projected.mockMeet!.cleanJerk).toEqual(base.mockMeet!.cleanJerk);
    expect(projected.mockMeet!.note).toMatch(/фактических синглов недели/);
    // А сами заявки карточки = сеты недели 12.
    const week = projected.weeksData[11];
    const snatch = week.sessions.find((s) => s.sessionTag === 'snatch_day')!.exercises.find((e) => e.id === 'snatch')!;
    const cj = week.sessions
      .find((s) => s.sessionTag === 'clean_day')!
      .exercises.find((e) => e.id === 'clean_and_jerk')!;
    expect(snatch.workSets.map((s) => s.weight)).toEqual(projected.mockMeet!.snatch);
    expect(cj.workSets.map((s) => s.weight)).toEqual(projected.mockMeet!.cleanJerk);
    expect(projected.mockMeet!.total).toBe(snatch.workSets[2].weight + cj.workSets[2].weight);
  });

  it('сгенерированная mock-сессия (complete-12): mockMeet = buildMockMeet(attemptMax)', () => {
    const plan = buildSSCyclePlan(
      SS_TA_COMPLETE_12,
      inputFor({ weeks: 12, daysPerWeek: 5, attemptsFromForecast: true }),
      { cycleMode: 'faithful' },
    );
    expect(plan.mockMeet).toEqual({ ...buildMockMeet(plan.forecast!.projectedMax, 'balanced'), week: 11 });
    const mock = plan.weeksData[10].sessions.find((s) => s.sessionTag === 'mock_meet')!;
    expect(mock.exercises.find((e) => e.id === 'snatch')!.workSets.map((s) => s.weight)).toEqual(plan.mockMeet!.snatch);
  });
});

describe('inputSnapshot.daysPerWeek и частота', () => {
  it('фактический максимум сессий: comp-12 = 5, sm-start-12 = 4', () => {
    const comp = buildSSCyclePlan(SS_TA_COMP_12, inputFor({ weeks: 12, daysPerWeek: 3 }), { cycleMode: 'faithful' });
    expect(comp.inputSnapshot!.daysPerWeek).toBe(5);
    // Ручной days вне вилки цикла — честный варнинг, раскладка из шаблона.
    expect(comp.validation!.warnings.some((w) => w.includes('вне вилки'))).toBe(true);
    const start = buildSSCyclePlan(
      'ss-sm-start-12',
      { ...inputFor({ mode: 'strongman', weeks: 12, daysPerWeek: 3, workMax: WM }) },
      { cycleMode: 'faithful' },
    );
    expect(start.inputSnapshot!.daysPerWeek).toBe(4);
  });
});

describe('workMax: пустой/битый — честный варнинг', () => {
  it('пустой workMax: варнинг про placeholder-базу 60/80/100/120', () => {
    const plan = buildSSCyclePlan('ss-ta-general-8', inputFor({ workMax: {} }), { cycleMode: 'faithful' });
    const text = plan.validation!.warnings.join(' ');
    expect(text).toMatch(/ПМ не заданы\/некорректны/);
    expect(text).toMatch(/placeholder-базы/);
    expect(text).toMatch(/snatch/);
    expect(text).toMatch(/cleanJerk/);
  });

  it('snatch: -5 / cleanJerk: 0 — тоже варнинг, а не молчаливые 60/80', () => {
    const plan = buildSSCyclePlan(
      'ss-ta-general-8',
      inputFor({ workMax: { ...WM, snatch: -5, cleanJerk: 0, frontSquat: 0 } }),
      { cycleMode: 'faithful' },
    );
    const text = plan.validation!.warnings.join(' ');
    expect(text).toMatch(/ПМ не заданы\/некорректны/);
    expect(text).toMatch(/snatch/);
    expect(text).toMatch(/cleanJerk/);
    // Присед/тяга заданы — по ним placeholder-варнинга нет (ключи workMax, не ярлыки).
    expect(text).not.toMatch(/некорректны \([^)]*backSquat/);
    expect(text).not.toMatch(/некорректны \([^)]*deadlift/);
  });
});

describe('даты сессий: учебные дни, а не подряд', () => {
  it('5-дневный comp-12: Пн/Вт/Ср/Пт/Сб от даты старта', () => {
    const plan = buildSSCyclePlan(SS_TA_COMP_12, inputFor({ weeks: 12, daysPerWeek: 5, startDate: '2026-01-05' }), {
      cycleMode: 'faithful',
    });
    const dates = plan.weeksData[0].sessions.map((s) => s.date);
    expect(dates).toEqual(['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-09', '2026-01-10']);
    const gaps = dates.slice(1).map((d, i) => (new Date(d!).getTime() - new Date(dates[i]!).getTime()) / 86400000);
    expect(gaps.some((g) => g > 1)).toBe(true);
  });
});

describe('Masters: частота не обещается ложно', () => {
  it('55 лет + 5-дневный цикл: варнинг и честный rationale (не «≤3/нед» как факт)', () => {
    const plan = buildSSCyclePlan(SS_TA_COMP_12, inputFor({ weeks: 12, age: 55, sex: 'male' }), {
      cycleMode: 'faithful',
    });
    const text = plan.validation!.warnings.join(' ');
    expect(text).toMatch(/Masters/);
    expect(text).toMatch(/≤3\/нед/);
    const rationale = plan.rationale.join(' ');
    expect(rationale).toMatch(/частота цикла 5\/нед/);
  });

  it('45 лет + 4-дневный цикл: cap 4 не нарушен — варнинга нет', () => {
    const plan = buildSSCyclePlan('ss-ta-masters-8', inputFor({ weeks: 8, daysPerWeek: 4, age: 45, sex: 'male' }), {
      cycleMode: 'faithful',
    });
    expect(plan.validation!.warnings.some((w) => w.includes('Masters'))).toBe(false);
  });
});
