import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';
import {
  wlAttemptBandsFor,
  wlAttemptClassFor,
  wlAttemptSuccessNote,
  WL_ATTEMPT_SUCCESS_BY_CLASS,
} from '../strength-sport-attempts.engine';
import { mastersInfo } from '../strength-sport-ta-masters.engine';
import { femaleLutealWeeks, femalePhasePlan, femaleScreen } from '../strength-sport-ta-female.engine';
import { simulateContest } from '../strength-sport-contest-simulator.engine';
import { platesFor, platesLabel } from '../strength-sport-plates.engine';
import {
  attemptLogStats,
  attemptNumberProbability,
  betaQuantile,
  pushAttemptEntry,
} from '../strength-sport-attempt-log.engine';
import { basePmFor, variantPmFactor } from '../strength-sport-pool.engine';
import { applyVolumeWave } from '../strength-sport-volume-wave.engine';
import {
  ATTEMPT_PRIOR_STRENGTH,
  attemptLiftProbability,
  attemptLogStats,
  attemptProbability,
  loadAttemptLog,
  pushAttemptEntry,
  saveAttemptLog,
} from '../strength-sport-attempt-log.engine';
import { pmForWeek } from '../strength-sport-progression';
import type { StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';

const TA: Partial<StrengthSportInput> = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 12,
  daysPerWeek: 4,
  startDate: '2027-01-04',
  workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, frontSquat: 160, deadlift: 200 },
};

const build = (input: Partial<StrengthSportInput> = {}): StrengthSportPlan =>
  finalizeStrengthSportPlan(buildStrengthSportPlan({ ...TA, ...input } as StrengthSportInput));

const totals = (p: StrengthSportPlan) => p.weeksData.map((w) => Number(w.totalSets));

describe('волна: высок/база/низк (средний объём сохраняется)', () => {
  it('высокая неделя выше базовой, низкая — ниже; делод не тронут', () => {
    const plain = build();
    const waved = build({ volumeWavePct: 10 } as any);
    const working = plain.weeksData.filter((w) => !w.deload && !w.taper);
    expect(working.length).toBeGreaterThanOrEqual(6);
    for (let i = 0; i + 2 < working.length; i += 3) {
      const wk = (k: number) => Number(working[k]?.week);
      const s = (n: number) => Number(waved.weeksData.find((x) => x.week === n)?.totalSets);
      expect(s(wk(i))).toBeGreaterThanOrEqual(s(wk(i + 1)));
      expect(s(wk(i + 1))).toBeGreaterThan(s(wk(i + 2)));
      expect(s(wk(i))).toBeGreaterThan(s(wk(i + 2)));
    }
    for (const w of waved.weeksData.filter((x) => x.deload || x.taper)) {
      expect(Number(w.totalSets)).toBe(Number(plain.weeksData.find((x) => x.week === w.week)?.totalSets));
    }
  });

  it('sets === workSets.length и нет ложных «не снижены»', () => {
    const p = build({ volumeWavePct: 15 } as any);
    for (const wk of p.weeksData)
      for (const s of wk.sessions) for (const e of s.exercises) expect(e.workSets.length).toBe(e.sets);
    expect((p.validation?.warnings || []).join(' ')).not.toMatch(/Волна объёма: нед .* не снижены/);
  });

  it('отчёт волны печатает и высокую, и низкую недели', () => {
    const text = build({ volumeWavePct: 10 } as any).rationale.join(' ');
    expect(text).toMatch(/Волна объёма: параметр 10%/);
    expect(text).toMatch(/высокие недели до \+\d+%/);
    expect(text).toMatch(/низкие недели до -\d+%/);
  });

  it('0%/не задано — план идентичен базовому (JSON всего плана, не только тоталы)', () => {
    const strip = (p: StrengthSportPlan) => {
      const copy: any = JSON.parse(JSON.stringify(p));
      delete copy.rationale;
      delete copy.validation;
      return JSON.stringify(copy.weeksData);
    };
    expect(strip(build({ volumeWavePct: 0 } as any))).toBe(strip(build()));
    expect(strip(build({ volumeWavePct: undefined } as any))).toBe(strip(build()));
  });
});

describe('волна в цикловом режиме', () => {
  const cycleId = SS_CYCLES.find((c) => c.meta.mode === 'weightlifting' && c.meta.weeks >= 6)?.meta.id as string;

  it('adapt: волна меняет недели, faithful — держит объём источника и предупреждает', () => {
    const base = { ...TA, weeks: 8, workMax: TA.workMax } as any;
    const none = buildSSCyclePlan(cycleId, base, { cycleMode: 'adapt' });
    const wave = buildSSCyclePlan(cycleId, { ...base, volumeWavePct: 15 }, { cycleMode: 'adapt' });
    expect(wave.weeksData.map((w) => w.totalSets)).not.toEqual(none.weeksData.map((w) => w.totalSets));
    expect((wave.validation?.warnings || []).join(' ')).not.toMatch(/не применяется/);
    expect(wave.rationale.join(' ')).toMatch(/Волна объёма: параметр 15%/);

    const faithful = buildSSCyclePlan(cycleId, { ...base, volumeWavePct: 15 }, { cycleMode: 'faithful' });
    const faithfulNone = buildSSCyclePlan(cycleId, base, { cycleMode: 'faithful' });
    expect(faithful.weeksData.map((w) => w.totalSets)).toEqual(faithfulNone.weeksData.map((w) => w.totalSets));
    expect((faithful.validation?.warnings || []).join(' ')).toMatch(/не применяется в дословном режиме/);
  });
});

describe('волна не трогает соревновательные попытки', () => {
  it('cycle adapt: тест-неделя ss-ta-complete-12 сохраняет 3 попытки в рывке и толчке', () => {
    const base = { ...TA, weeks: 12, workMax: TA.workMax } as any;
    const none = buildSSCyclePlan('ss-ta-complete-12', base, { cycleMode: 'adapt' });
    const wave = buildSSCyclePlan('ss-ta-complete-12', { ...base, volumeWavePct: 15 }, { cycleMode: 'adapt' });
    const last = (p: any) => p.weeksData[p.weeksData.length - 1];
    const attemptsOf = (wk: any, id: string) =>
      wk.sessions.flatMap((x: any) => x.exercises).find((e: any) => e.id === id);
    const a = attemptsOf(last(wave), 'snatch');
    const b = attemptsOf(last(none), 'snatch');
    expect(a && b).toBeTruthy();
    if (a && b) {
      expect(a.sets).toBe(b.sets);
      expect(a.workSets.every((ws: any) => Number(ws.reps) === 1)).toBe(true);
    }
    const c = attemptsOf(last(wave), 'clean_and_jerk');
    const d = attemptsOf(last(none), 'clean_and_jerk');
    if (c && d) expect(c.sets).toBe(d.sets);
  });

  it('applyVolumeWave: opener и сеты из одних попыток не режутся, обычные — режутся', () => {
    const mk = (id: string, sets: number, reps: number) =>
      ({
        id,
        name: id,
        group: 'legs',
        pattern: 'hinge',
        role: 'primary',
        character: 'тяж',
        sets,
        reps: String(reps),
        rir: 2,
        weight: 100,
        workSets: Array.from({ length: sets }, () => ({ reps, rir: 2, weight: 100, pct: 80 })),
        warmupSets: [],
      }) as any;
    const attempts = mk('snatch', 3, 1);
    const opener = mk('clean_and_jerk', 4, 5);
    opener.workSets[0].opener = true;
    const normal = mk('squat', 5, 5);
    const sessions: any[] = [
      {
        day: 1,
        week: 1,
        sessionTag: 'strength_day',
        focus: 'x',
        exercises: [attempts, opener, normal],
        durationMin: 60,
      },
    ];
    const res = applyVolumeWave(sessions, 0.6, { perExerciseCap: 5, maxSetsPerSession: 24, maxWeekSets: 100 });
    expect(attempts.sets).toBe(3);
    expect(opener.sets).toBe(4);
    expect(normal.sets).toBeLessThan(5);
    expect(res.after).toBeLessThan(res.before);
    for (const ex of [attempts, opener, normal]) expect(ex.workSets.length).toBe(ex.sets);
  });
});

describe('зачёт попыток: пол × весовая группа (Erdağı 2024, Table 6)', () => {
  it('границы групп статьи', () => {
    expect(wlAttemptClassFor(67, 'male')).toBe('LW');
    expect(wlAttemptClassFor(68, 'male')).toBe('MW');
    expect(wlAttemptClassFor(96, 'male')).toBe('MW');
    expect(wlAttemptClassFor(97, 'male')).toBe('HW');
    expect(wlAttemptClassFor(55, 'female')).toBe('LW');
    expect(wlAttemptClassFor(56, 'female')).toBe('MW');
    expect(wlAttemptClassFor(76, 'female')).toBe('MW');
    expect(wlAttemptClassFor(77, 'female')).toBe('HW');
    expect(wlAttemptClassFor(undefined, 'male')).toBeNull();
  });

  it('заявленная категория приоритетнее массы тела (97 кг в категории 95 — MW)', () => {
    expect(wlAttemptClassFor(97, 'male', 95)).toBe('MW');
    expect(wlAttemptClassFor(97, 'male')).toBe('HW');
    expect(wlAttemptClassFor(80, 'female', 999)).toBe('HW');
    expect(wlAttemptClassFor(80, 'female', 77)).toBe('MW');
    expect(wlAttemptClassFor(80, 'female', 86)).toBe('HW');
    expect(wlAttemptBandsFor({ sex: 'male', bodyweight: 97, categoryKg: 95 }).klass).toBe('MW');
  });

  it('без пола таблица не подставляется (общий диапазон, не «мужская по умолчанию»)', () => {
    expect(wlAttemptBandsFor({ bodyweight: 85 } as any).rows).toBeNull();
    expect(wlAttemptSuccessNote({ bodyweight: 85 } as any)).toMatch(/80-92%/);
  });

  it('цифры группы совпадают с таблицей и подпись называет группу', () => {
    const mw = wlAttemptBandsFor({ sex: 'male', bodyweight: 85 });
    expect(mw.klass).toBe('MW');
    expect(mw.rows).toEqual(WL_ATTEMPT_SUCCESS_BY_CLASS.male.MW);
    expect(mw.rows?.[0]).toEqual({ attempt: 1, snatch: 87.5, cleanJerk: 90.8 });
    const note = wlAttemptSuccessNote({ sex: 'male', bodyweight: 85 });
    expect(note).toMatch(/группа MW/);
    expect(note).toMatch(/39543189/);
    // Без пола/веса — общий диапазон элиты, не выдуманная персональная цифра.
    expect(wlAttemptSuccessNote()).toMatch(/80-92%/);
  });

  it('женская таблица отличается от мужской (HW: 81.3 vs 92.0 в толчке 1-й)', () => {
    expect(WL_ATTEMPT_SUCCESS_BY_CLASS.female.HW[0].cleanJerk).toBe(81.3);
    expect(WL_ATTEMPT_SUCCESS_BY_CLASS.male.HW[0].cleanJerk).toBe(92.0);
  });
});

describe('женский фазовый режим и masters-объём (параметры пользователя)', () => {
  it('календарь лютеиновой фазы: недели 4 и 8 при старте цикла 01-01 и плане 01-04', () => {
    const weeks = femaleLutealWeeks({
      cycleStartDate: '2027-01-01',
      planStart: '2027-01-04',
      cycleLengthDays: 28,
      weeks: 8,
    });
    expect(weeks).toEqual([3, 4, 7, 8]);
  });

  it('off по умолчанию: план не меняется, строки в rationale нет', () => {
    const base = build({ sex: 'female', weeks: 8 } as any);
    const off = build({ sex: 'female', weeks: 8, femalePhaseMode: 'off', femaleLutealVolumePct: 10 } as any);
    expect(totals(off)).toEqual(totals(base));
    expect(off.rationale.join(' ')).not.toMatch(/Фазовая коррекция/);
  });

  it('calendar + 10%: лютеиновые недели ниже, остальные те же, строка с неделями', () => {
    const extra = {
      sex: 'female',
      weeks: 8,
      startDate: '2027-01-04',
      femaleCycleStartDate: '2027-01-01',
      femaleCycleLengthDays: 28,
      femalePhaseMode: 'calendar',
      femaleLutealVolumePct: 10,
    } as any;
    const plain = build({ sex: 'female', weeks: 8, startDate: '2027-01-04' } as any);
    const phased = build(extra);
    // Недели 4 и 8 — делод: фазовая коррекция их не трогает (как и волна).
    for (const w of [3, 7]) {
      const a = Number(plain.weeksData.find((x) => x.week === w)?.totalSets);
      const b = Number(phased.weeksData.find((x) => x.week === w)?.totalSets);
      expect(b).toBeLessThan(a);
    }
    for (const w of [1, 2, 4, 5, 6, 8]) {
      expect(Number(phased.weeksData.find((x) => x.week === w)?.totalSets)).toBe(
        Number(plain.weeksData.find((x) => x.week === w)?.totalSets),
      );
    }
    expect(phased.rationale.join(' ')).toMatch(/Фазовая коррекция: −10% объёма в неделях 3, 4, 7, 8/);
  });

  it('mastersVolumePct: бюджет ниже, строка «ваш параметр»', () => {
    const base = build({ level: 'advanced', age: 50, sex: 'male', weeks: 8 } as any);
    const cut = build({ level: 'advanced', age: 50, sex: 'male', weeks: 8, mastersVolumePct: 10 } as any);
    const sum = (p: StrengthSportPlan) => p.weeksData.reduce((a, w) => a + Number(w.totalSets), 0);
    expect(sum(cut)).toBeLessThan(sum(base));
    expect(cut.rationale.join(' ')).toMatch(/Masters 50-54: объём −10% \(ваш параметр/);
  });
});

describe('единый конвейер объёма: область, метки, симптомы, порог', () => {
  it('область волны: classics не трогает аксессуары, accessories — классику', () => {
    const byScope = (scope: 'classics' | 'accessories') => build({ volumeWavePct: 15, volumeWaveScope: scope } as any);
    const base = build();
    const setsOf = (p: StrengthSportPlan, id: string) => {
      const ex = p.weeksData
        .flatMap((w) => w.sessions)
        .flatMap((x) => x.exercises)
        .find((e) => e.id === id);
      return ex ? ex.sets : null;
    };
    // Классика: snatch теряет сеты в низкую неделю; аксессуары (rdl) — нет.
    const classics = byScope('classics');
    const acc = byScope('accessories');
    const w3 = (p: StrengthSportPlan) => p.weeksData.find((w) => w.week === 3)!;
    const snatch3 = (p: StrengthSportPlan) =>
      w3(p)
        .sessions.flatMap((x) => x.exercises)
        .find((e) => e.id === 'snatch')?.sets;
    const acc3 = (p: StrengthSportPlan) =>
      w3(p)
        .sessions.flatMap((x) => x.exercises)
        .find((e) => e.id === 'bench_bar')?.sets;
    expect(snatch3(classics)).toBeLessThan(snatch3(base)!);
    expect(acc3(classics)).toBe(acc3(base));
    expect(acc3(acc)).toBeLessThan(acc3(base)!);
    // volumeTag: низкая неделя помечена.
    expect(w3(classics).volumeTag).toBe('low');
  });

  it('volumeTag: высокая/базовая/низкая по неделям, делод без метки', () => {
    const p = build({ volumeWavePct: 10 } as any);
    const tags = p.weeksData.map((w) => w.volumeTag);
    expect(tags[0]).toBe('high');
    expect(tags[1]).toBe('base');
    expect(tags[2]).toBe('low');
    const deload = p.weeksData.find((w) => w.deload);
    if (deload) expect(deload.volumeTag).toBeUndefined();
  });

  it('женский режим «по самочувствию»: чек-ин ≤2.5 снижает объём, >2.5 — нет', () => {
    const common = {
      sex: 'female',
      weeks: 8,
      startDate: '2027-01-04',
      femalePhaseMode: 'symptoms',
      femaleSymptomVolumePct: 10,
    } as any;
    const base = build({ sex: 'female', weeks: 8, startDate: '2027-01-04' } as any);
    const low = build({ ...common, checkinScore: 2 } as any);
    const ok = build({ ...common, checkinScore: 4 } as any);
    const none = build(common);
    const sum = (p: StrengthSportPlan) => p.weeksData.reduce((a, w) => a + Number(w.totalSets), 0);
    expect(sum(low)).toBeLessThan(sum(base));
    expect(sum(ok)).toBe(sum(base));
    expect(sum(none)).toBe(sum(base));
    expect(low.rationale.join(' ')).toMatch(/Самочувствие: чек-ин 2/);
    expect(ok.rationale.join(' ')).toMatch(/объём не снижаем/);
  });

  it('порог суммарного снижения: волна 20 + фаза 20 + masters 20 → предупреждение', () => {
    const p = build({
      sex: 'female',
      age: 50,
      weeks: 8,
      startDate: '2027-01-04',
      femaleCycleStartDate: '2027-01-01',
      femaleCycleLengthDays: 28,
      femalePhaseMode: 'calendar',
      femaleLutealVolumePct: 20,
      mastersVolumePct: 20,
      volumeWavePct: 20,
    } as any);
    expect((p.validation?.warnings || []).join(' ')).toMatch(/ограничено −30%/);
    // Неделя 3: запрошено 0.8×0.8×0.8 = −49%, применён предел −30%.
    const base = build({ sex: 'female', age: 50, weeks: 8, startDate: '2027-01-04' } as any);
    const w3 = (x: StrengthSportPlan) => Number(x.weeksData.find((w) => w.week === 3)?.totalSets);
    expect(w3(p)).toBeGreaterThanOrEqual(Math.round(w3(base) * 0.68));
  });
});

describe('покрышка фиксированной массы, сани в симуляторе, DUP-метки, RED-S', () => {
  it('tireFixedMass: все подходы на массе снаряда, без поля — прогрессия от снаряда', () => {
    const sm = {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 4,
      equipment: ['barbell', 'other'],
      workMax: {
        deadlift: 220,
        backSquat: 180,
        overheadPress: 80,
        logPress: 90,
        yokeWalk: 300,
        farmersWalk: 120,
        atlasStone: 120,
        tire: 300,
      },
    } as any;
    const fixed = build({ ...sm, tireFixedMass: true } as any);
    const prog = build(sm);
    const tireOf = (p: StrengthSportPlan, week: number) =>
      p.weeksData
        .find((w) => w.week === week)!
        .sessions.flatMap((x) => x.exercises)
        .find((e) => e.id === 'tire_flip');
    const f = tireOf(fixed, 1);
    const g = tireOf(prog, 1);
    expect(f?.weight).toBe(300);
    expect(f?.workSets.every((ws) => ws.weight === 300)).toBe(true);
    expect(g?.weight).not.toBe(300);
    expect(f?.comment).toMatch(/фиксированная масса снаряда 300 кг/);
  });

  it('симулятор: сани считаются от массы снаряда, без поля — «нет данных»', () => {
    const contest = { name: 't', events: [{ id: 'sled_drag', format: 'max', weight: 250 }] } as any;
    const withSled = simulateContest(contest, { sled: 250 } as any);
    expect(withSled?.events[0]?.hasData).toBe(true);
    const without = simulateContest(contest, {} as any);
    expect(without?.events[0]?.hasData).toBe(false);
  });

  it('DUP-метка сохраняется отдельно от pct (вес/ПМ)', () => {
    const p = build({ dupMode: 'wave', weeks: 8 } as any);
    const labels = new Set(
      p.weeksData
        .flatMap((w) => w.sessions)
        .flatMap((x) => x.exercises)
        .flatMap((e) => e.workSets.map((ws) => (ws as any).dupLabel))
        .filter(Boolean),
    );
    expect(labels.size).toBeGreaterThan(0);
    for (const l of labels) expect(['тяж', 'сред', 'лёг']).toContain(l);
  });

  it('женский модуль: RED-S и перименопауза в подсказках', () => {
    const f = femaleScreen({})!;
    expect(f.prompts.join(' ')).toMatch(/RED-S/);
    expect(f.prompts.join(' ')).toMatch(/37752011/);
    expect(f.prompts.join(' ')).toMatch(/Перименопауза/);
  });
});

describe('волна по лифтам', () => {
  it('своя амплитуда на семейство: рывок высок/база/низк, толчок и присед не тронуты', () => {
    const base = build({ weeks: 8 });
    const p = build({ weeks: 8, volumeWaveByLift: { snatch: 10, cleanJerk: 0, squat: 0, pull: 0 } } as any);
    const setsOf = (plan: StrengthSportPlan, week: number, id: string) =>
      plan.weeksData
        .find((w) => w.week === week)!
        .sessions.flatMap((x) => x.exercises)
        .find((e) => e.id === id)?.sets;
    expect(setsOf(p, 1, 'snatch')).toBeGreaterThanOrEqual(setsOf(base, 1, 'snatch')!);
    expect(setsOf(p, 3, 'snatch')).toBeLessThan(setsOf(base, 3, 'snatch')!);
    expect(setsOf(p, 3, 'clean_and_jerk')).toBe(setsOf(base, 3, 'clean_and_jerk'));
    expect(setsOf(p, 3, 'squat')).toBe(setsOf(base, 3, 'squat'));
    expect(p.rationale.join(' ')).toMatch(/Волна по лифтам:.*рывок -?\d+%/);
  });
});

describe('персональная вероятность попытки: дневник + групповая априорка', () => {
  it('статистика по лифтам: 2 старта → 6 попыток на лифт', () => {
    const st = attemptLogStats([
      { date: '2026-01-10', snatchMade: 3, cleanJerkMade: 3 },
      { date: '2026-03-10', snatchMade: 2, cleanJerkMade: 1 },
    ]);
    expect(st.meets).toBe(2);
    expect(st.attempts).toBe(12);
    expect(st.made).toBe(9);
    expect(st.snatchMade).toBe(5);
    expect(st.snatchAttempts).toBe(6);
    expect(st.cleanJerkMade).toBe(4);
    expect(st.rate).toBeCloseTo(0.75, 5);
  });

  it('постериор сдвигается от группы к личной статистике', () => {
    const rows = WL_ATTEMPT_SUCCESS_BY_CLASS.male.MW;
    const prior = (87.5 + 77.5 + 63.9) / 3 / 100;
    const none = attemptLiftProbability(
      rows.map((r) => r.snatch),
      0,
      0,
    );
    expect(none.p).toBeCloseTo(prior, 2);
    const six = attemptLiftProbability(
      rows.map((r) => r.snatch),
      5,
      6,
    );
    const expected = (5 + prior * ATTEMPT_PRIOR_STRENGTH) / (6 + ATTEMPT_PRIOR_STRENGTH);
    expect(six.p).toBeCloseTo(expected, 3);
    expect(six.p).toBeGreaterThan(prior); // 5/6 лучше групповых 76%
    const bad = attemptLiftProbability(
      rows.map((r) => r.snatch),
      0,
      6,
    );
    expect(bad.p).toBeLessThan(prior);
    expect(bad.label).toMatch(/личные 0\/6/);
  });

  it('без личных попыток = ровно групповая доля (модель не выдумывает)', () => {
    const res = attemptProbability(85, []);
    expect(res.p).toBeCloseTo(0.85, 5);
    expect(res.attempts).toBe(0);
    expect(res.label).toMatch(/групповая оценка 85%/);
  });

  it('дневник: сохранение, клэмп 0..3, кап и чтение', () => {
    localStorage.clear();
    const list = pushAttemptEntry([], { date: '2026-02-02', snatchMade: 9, cleanJerkMade: -2 });
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual({ date: '2026-02-02', snatchMade: 3, cleanJerkMade: 0 });
    expect(loadAttemptLog()).toEqual(list);
    const many = Array.from({ length: 40 }, (_, i) => ({
      date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      snatchMade: 3,
      cleanJerkMade: 3,
    }));
    saveAttemptLog(many);
    expect(loadAttemptLog().length).toBe(24);
    saveAttemptLog([]);
    expect(loadAttemptLog()).toEqual([]);
  });
});

describe('дневник попыток: детализация по номеру попытки', () => {
  it('wins нормализуются, счётчики выводятся из них, byAttempt считает по номерам', () => {
    localStorage.clear();
    const list = pushAttemptEntry([], {
      date: '2026-03-01',
      snatchMade: 2,
      cleanJerkMade: 1,
      snatchWins: [1, 1, 0],
      cleanJerkWins: [1, 0, 0],
    } as any);
    expect(list[0].snatchMade).toBe(2);
    expect(list[0].cleanJerkMade).toBe(1);
    expect(list[0].snatchWins).toEqual([1, 1, 0]);
    const st = attemptLogStats(list);
    expect(st.byAttempt.snatch).toEqual([
      { attempt: 1, attempts: 1, made: 1 },
      { attempt: 2, attempts: 1, made: 1 },
      { attempt: 3, attempts: 1, made: 0 },
    ]);
    expect(st.byAttempt.cleanJerk[0]).toEqual({ attempt: 1, attempts: 1, made: 1 });
  });

  it('старые записи без wins не попадают в byAttempt', () => {
    const st = attemptLogStats([{ date: '2026-01-01', snatchMade: 3, cleanJerkMade: 3 }]);
    expect(st.byAttempt.snatch.every((c) => c.attempts === 0)).toBe(true);
    expect(st.snatchMade).toBe(3);
  });

  it('постериор по номеру попытки сдвигается от группы к личным данным', () => {
    const rows = WL_ATTEMPT_SUCCESS_BY_CLASS.male.MW;
    const empty = attemptLogStats([]);
    const prior3 = attemptNumberProbability(rows, empty, 'snatch', 3);
    expect(prior3.attempts).toBe(0);
    expect(prior3.p).toBeCloseTo(63.9 / 100, 2);

    const made3 = pushAttemptEntry([], {
      date: '2026-03-01',
      snatchMade: 3,
      cleanJerkMade: 0,
      snatchWins: [1, 1, 1],
      cleanJerkWins: [0, 0, 0],
    } as any);
    const st = attemptLogStats(made3);
    const good3 = attemptNumberProbability(rows, st, 'snatch', 3);
    expect(good3.p).toBeGreaterThan(prior3.p);
    const badCj = attemptNumberProbability(rows, st, 'cleanJerk', 3);
    expect(badCj.p).toBeLessThan(50.9 / 100 + 0.001);
    expect(badCj.label).toMatch(/личные 0\/1/);
  });
});

describe('диски на штангу (IWF: гриф 20/15, замки 2×2.5)', () => {
  it('102 кг: 25+10+2.5+1 на сторону, точная загрузка', () => {
    const r = platesFor(102, { sex: 'male' });
    expect(r.barKg).toBe(20);
    expect(r.collarsKg).toBe(5);
    expect(r.perSide.map((p) => [p.kg, p.count])).toEqual([
      [25, 1],
      [10, 1],
      [2.5, 1],
      [1, 1],
    ]);
    expect(r.loadedKg).toBe(102);
    expect(r.remainderKg).toBe(0);
    expect(platesLabel(r)).toBe('25+10+2.5+1');
  });

  it('женский гриф 15 кг и 50 кг: 15 на сторону', () => {
    const r = platesFor(50, { sex: 'female' });
    expect(r.barKg).toBe(15);
    expect(platesLabel(r)).toBe('15');
    expect(r.loadedKg).toBe(50);
  });

  it('пустой гриф и вес меньше грифа — честные заметки', () => {
    const empty = platesFor(20, { sex: 'male' });
    expect(empty.perSide).toEqual([]);
    expect(empty.loadedKg).toBe(20);
    expect(empty.remainderKg).toBe(0);
    expect(empty.note).toMatch(/пустой гриф/);
    const light = platesFor(10, { sex: 'male' });
    expect(light.remainderKg).toBe(-10);
    expect(light.note).toMatch(/меньше грифа/);
  });

  it('вес между грифом и грифом+замки: считаем без замков', () => {
    const r = platesFor(21, { sex: 'male' });
    expect(r.collarsKg).toBe(0);
    expect(platesLabel(r)).toBe('0.5');
    expect(r.loadedKg).toBe(21);
  });

  it('не раскладывается точно — остаток и предупреждение', () => {
    const r = platesFor(100.25);
    expect(r.remainderKg).toBe(0.5);
    expect(r.note).toMatch(/не раскладывается/);
  });
});

describe('точный Beta-интервал персональной вероятности', () => {
  it('квантили Beta(2,2): медиана 0.5, 10-й процентиль ≈ 0.196, 90-й ≈ 0.804', () => {
    expect(betaQuantile(0.5, 2, 2)).toBeCloseTo(0.5, 2);
    expect(betaQuantile(0.1, 2, 2)).toBeCloseTo(0.1958, 2);
    expect(betaQuantile(0.9, 2, 2)).toBeCloseTo(0.8042, 2);
    // Симметрия Beta(2,2).
    expect(betaQuantile(0.1, 2, 2) + betaQuantile(0.9, 2, 2)).toBeCloseTo(1, 2);
  });

  it('интервал сужается с ростом числа попыток и накрывает оценку', () => {
    const rows = WL_ATTEMPT_SUCCESS_BY_CLASS.male.MW.map((r) => r.snatch);
    const few = attemptLiftProbability(rows, 3, 6);
    const many = attemptLiftProbability(rows, 60, 120);
    const width = (x: typeof few) => x.ci80[1] - x.ci80[0];
    expect(width(many)).toBeLessThan(width(few));
    for (const x of [few, many]) {
      expect(x.ci80[0]).toBeLessThanOrEqual(x.p);
      expect(x.ci80[1]).toBeGreaterThanOrEqual(x.p);
    }
  });
});

describe('masters: проверяемые ориентиры, без выдуманного объёма', () => {
  it('35-49: 3-4 сессии, 6-10 ч/нед; 60+: 3 сессии, 4-7 ч/нед', () => {
    const y40 = mastersInfo(40, 'male')!;
    expect(y40.frequencyCap).toBe(4);
    expect(y40.sessionsRange).toEqual([3, 4]);
    expect(y40.weeklyHoursRange).toEqual([6, 10]);
    const y65 = mastersInfo(65, 'male')!;
    expect(y65.frequencyCap).toBe(3);
    expect(y65.weeklyHoursRange).toEqual([4, 7]);
    expect(y65.taperDaysRange).toEqual([5, 9]);
    expect(y65.taperVolumeDropPct).toEqual([40, 45]);
    expect(y65.periodizationNote).toMatch(/сетов\/%1RM.*нет/);
  });

  it('доля результата по Huebner 2019: 40 и 60 лет, разница полов', () => {
    expect(mastersInfo(40, 'male')!.expectedResultShare).toBeCloseTo(0.947, 3);
    expect(mastersInfo(40, 'female')!.expectedResultShare).toBeCloseTo(0.952, 3);
    expect(mastersInfo(60, 'male')!.expectedResultShare).toBeCloseTo(0.723, 3);
    expect(mastersInfo(60, 'female')!.expectedResultShare).toBeCloseTo(0.604, 3);
    expect(mastersInfo(34, 'male')).toBeNull();
  });

  it('план 60+ печатает ориентир практики в rationale', () => {
    const p = build({ age: 65, sex: 'male', weeks: 8 } as any);
    expect(p.rationale.join(' ')).toMatch(/Masters 65-69:.*3 сессий\/нед/);
    // После 60 лет не экстраполируем: честно «на 60 лет», а не «к 65 годам».
    expect(p.rationale.join(' ')).toMatch(/Ориентир результата на 60 лет/);
    expect(p.rationale.join(' ')).toMatch(/тейпер 5-9 дней/);
  });
});

describe('женский модуль: фазы — индивидуально, скрининг по источникам', () => {
  it('phasePolicy отрицает обязательные фазовые коррекции; железо и ОК — с PMID', () => {
    const f = femaleScreen({ pelvicFloor: true })!;
    expect(f.phasePolicy).toMatch(/Фазовых коррекций объёма по умолчанию нет/);
    expect(f.phasePolicy).toMatch(/32661839/);
    expect(f.phasePolicy).toMatch(/42160459/);
    expect(f.ironPrompt).toMatch(/ферритин <40/);
    expect(f.ironPrompt).toMatch(/39536912/);
    expect(f.contraceptionNote).toMatch(/37755666/);
    expect(f.prompts.join(' ')).toMatch(/недержание у тяжелоатлеток 36\.6-54\.1%/);
  });

  it('план женщины печатает политику фаз в rationale (без чек-листа тоже)', () => {
    const p = build({ sex: 'female', age: 30 } as any);
    expect(p.rationale.join(' ')).toMatch(/Женский модуль: фазы — индивидуально/);
    expect(p.female?.phasePolicy).toBeTruthy();
    expect(p.female?.prompts.join(' ')).toMatch(/ферритин <40/);
  });
});

describe('pct после DUP/интенсив-техники = вес/ПМ', () => {
  it('каждый рабочий сет: pct = weight / (basePmFor × variant) × PM-фактор недели', () => {
    const p = build({ dupMode: 'wave', weeks: 8 } as any);
    let checked = 0;
    for (const wk of p.weeksData) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          if (ex.id === 'tire_flip') continue;
          const base = basePmFor(ex.id, p.workMax || {}) * variantPmFactor(ex.id);
          const weekBase = pmForWeek(base, wk.week, p.inputSnapshot as any, ex.id);
          if (!(weekBase > 0)) continue;
          for (const ws of ex.workSets) {
            if ((ws as any).opener) {
              expect(ws.pct).toBe(90);
              continue;
            }
            if (!(Number(ws.weight) > 0)) continue;
            const expected = Math.round((Number(ws.weight) / weekBase) * 1000) / 10;
            expect(Math.abs(Number(ws.pct) - expected)).toBeLessThanOrEqual(0.2);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});
