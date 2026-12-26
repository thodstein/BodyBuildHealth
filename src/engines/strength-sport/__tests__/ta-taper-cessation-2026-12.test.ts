import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import {
  buildTaperRationale,
  cessationDaysFor,
  resolveSessionDateTaper,
  strongmanCessationSummary,
  taperCessationSummary,
  taperDaysOutFor,
  WINWOOD_TAPER,
  WL_TAPER,
} from '../strength-sport-taper.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthPrintHtml } from '../strength-sport-export';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { taMethodologyRows } from '../strength-sport-ta-methodology';
import { addDaysIso } from '../strength-sport-ta-dates.engine';
import { basePmFor, variantPmFactor, isOly } from '../strength-sport-pool.engine';
import { pmForWeek } from '../strength-sport-progression';
import type { SSCycleTemplate } from '../../../data/ss-cycles/ss-types';

describe('Волна 8: cessation-строки тейпера из TAPER_CESSATION_DAYS/cessationDaysFor', () => {
  it('taperCessationSummary: значения из таблицы, пол +1 д, без «4 дней»', () => {
    const base = taperCessationSummary();
    expect(base).toContain('Cessation ТА:');
    expect(base).toContain(`${cessationDaysFor('snatch')}/${cessationDaysFor('clean_and_jerk')} д`);
    expect(base).toContain(`${cessationDaysFor('front_squat')}/${cessationDaysFor('back_squat')} д`);
    expect(base).toContain('WL_TAPER');
    expect(base).not.toMatch(/за 4 дня|4 дня/);
    expect(cessationDaysFor('snatch')).toBe(5);
    expect(cessationDaysFor('clean_and_jerk')).toBe(5);
    expect(cessationDaysFor('front_squat')).toBe(6);
    expect(cessationDaysFor('back_squat')).toBe(6);
    const male = taperCessationSummary('male');
    expect(male).toContain('6/6 д');
    expect(male).toContain('7/7 д');
    expect(male).toContain('+1');
    expect(taperCessationSummary('female')).toBe(base);
  });

  it('strongmanCessationSummary: из таблицы, мужчинам +1 д, без PMID/URL', () => {
    const base = strongmanCessationSummary();
    expect(base).toContain('Cessation:');
    expect(base).not.toMatch(/PMID|https?:\/\//);
    const male = strongmanCessationSummary('male');
    for (const id of ['yoke_walk', 'back_squat', 'log_press', 'tire_flip', 'sled_push_sprint']) {
      expect(male).toContain(`${cessationDaysFor(id, 'male')}д`);
    }
    expect(cessationDaysFor('yoke_walk', 'male')).toBe(cessationDaysFor('yoke_walk') + 1);
  });

  it('buildTaperRationale: фактические числа, пол, префиксы Тейпер ТА/Cessation ТА/Winwood сохранены', () => {
    const wlMale = buildTaperRationale(8, '2026-09-20', 'weightlifting', 2, true, { sex: 'male' }).join('\n');
    expect(wlMale).toContain('Тейпер ТА:');
    expect(wlMale).toContain('Cessation ТА:');
    expect(wlMale).toContain('6/6 д');
    expect(wlMale).toContain('7/7 д');
    expect(wlMale).not.toMatch(/за 4 дня|4 дня/);
    const wlBase = buildTaperRationale(8, '2026-09-20', 'weightlifting', 2, true).join('\n');
    expect(wlBase).toContain('5/5 д');
    expect(wlBase).toContain('6/6 д');
    const smMale = buildTaperRationale(8, '2026-09-20', 'strongman', 2, true, { sex: 'male' }).join('\n');
    expect(smMale).toContain('Winwood');
    expect(smMale).toContain(`${cessationDaysFor('yoke_walk', 'male')}д`);
    expect(smMale).toContain(`${cessationDaysFor('tire_flip', 'male')}д`);
    expect(buildTaperRationale(8, undefined, 'weightlifting', 2, false).join('\n')).toMatch(/W-2/);
    expect(buildTaperRationale(8, undefined, 'strongman', 0, false)).toEqual([]);
  });

  it('taperDaysOutFor: невалидная дата → null, не NaN', () => {
    expect(taperDaysOutFor('2026-13-99', '2026-09-01')).toBeNull();
    expect(taperDaysOutFor('abc', '2026-09-01')).toBeNull();
    expect(taperDaysOutFor('2026-09-10', 'abc')).toBeNull();
    expect(taperDaysOutFor('2026-09-10', '2026-09-01')).toBe(9);
  });

  it('методика, печать и PlanView: Cessation ТА из таблицы, без «за 4 дня»', () => {
    const row = taMethodologyRows('weightlifting').find((r) => r.id === 'taper');
    expect(row).toBeTruthy();
    expect(row!.body).toContain('Cessation ТА:');
    expect(row!.body).toContain(`${cessationDaysFor('snatch')}/${cessationDaysFor('clean_and_jerk')} д`);
    expect(row!.body).toContain(`${cessationDaysFor('front_squat')}/${cessationDaysFor('back_squat')} д`);
    expect(row!.body).not.toMatch(/за 4 дня|4 дня/);

    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      sex: 'male',
      workMax: { snatch: 100, cleanJerk: 125, backSquat: 180 },
      equipment: ['barbell', 'other'],
      conditioningDay: false,
      age: 28,
      startDate: '2026-12-14',
      competitionDate: '2027-02-08',
    } as any);
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('Cessation ТА:');
    expect(html).toContain('6/6 д');
    expect(html).toContain('7/7 д');
    expect(html).not.toContain('за 4 дня');

    const viewSrc = readFileSync('src/ui/screens/strength-sport/StrengthSportPlanView.tsx', 'utf8');
    expect(viewSrc).toContain('Cessation ТА:');
    expect(viewSrc).toContain('cessationDaysFor(');
    expect(viewSrc).not.toContain('за 4 дня');
  });
});

describe('Волна 13: тейпер без competitionDate = WL_TAPER / WINWOOD_TAPER', () => {
  const wmFor = (mode: 'strongman' | 'weightlifting') =>
    mode === 'weightlifting'
      ? { snatch: 100, cleanJerk: 125, backSquat: 180 }
      : {
          backSquat: 180,
          deadlift: 220,
          logPress: 100,
          overheadPress: 80,
          yokeWalk: 220,
          farmersWalk: 140,
          atlasStone: 150,
        };

  const mk = (mode: 'strongman' | 'weightlifting', taperWeeks: number, extra: any = {}) =>
    buildStrengthSportPlan({
      mode,
      goal: 'peaking',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: wmFor(mode),
      equipment: ['barbell', 'other'],
      conditioningDay: false,
      age: 28,
      taperWeeks,
      ...extra,
    } as any);

  it('2 недели без даты: отношения веса/сетов к базе = WINWOOD_TAPER / WL_TAPER[1]/[2]', () => {
    const cases: Array<['strongman' | 'weightlifting', typeof WINWOOD_TAPER]> = [
      ['strongman', WINWOOD_TAPER],
      ['weightlifting', WL_TAPER],
    ];
    for (const [mode, table] of cases) {
      const base = mk(mode, 0);
      const tapered = mk(mode, 2);
      for (const w of [1, 2]) {
        const weekFromEnd = 2 - w + 1;
        const tw = table[weekFromEnd <= 1 ? 1 : 2];
        const bEx = base.weeksData[w - 1].sessions.flatMap((s) => s.exercises);
        const tEx = tapered.weeksData[w - 1].sessions.flatMap((s) => s.exercises);
        expect(tEx.length, `${mode} w${w}`).toBe(bEx.length);
        for (let i = 0; i < bEx.length; i++) {
          const b = bEx[i];
          const t = tEx[i];
          const minSets = b.id === 'tire_flip' ? 1 : 2;
          expect(t.sets, `${mode} w${w} ${b.id} sets`).toBe(Math.max(minSets, Math.round(b.sets * tw.volumeMult)));
          if (b.workSets[0].weight > 0) {
            expect(t.workSets[0].weight, `${mode} w${w} ${b.id} weight`).toBe(
              Math.round((b.workSets[0].weight * tw.intensityPctMult) / 2.5) * 2.5,
            );
          }
          const expRir = tw.assistance === 'none' ? 3 : tw.assistance === 'reduced' ? 2 : b.rir;
          expect(t.rir, `${mode} w${w} ${b.id} rir`).toBe(expRir);
        }
      }
    }
  });

  const input8 = (mode: 'strongman' | 'weightlifting', taperWeeks: number, extra: any = {}) => ({
    mode,
    goal: 'peaking',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 3,
    workMax: wmFor(mode),
    equipment: ['barbell', 'other'],
    conditioningDay: false,
    age: 28,
    taperWeeks,
    ...extra,
  });

  /** built-вес делод-недели (phase=deload, pct 0.60) ДО taper-множителя. */
  const builtDeloadWeight = (id: string, input: any, week = 8): number => {
    const base = basePmFor(id, input.workMax) * variantPmFactor(id);
    const pm = pmForWeek(base, week, input, id);
    return Math.round((pm * 0.6) / 2.5) * 2.5;
  };
  const builtDeloadSets = (id: string): number => (isOly(id) ? 3 : id === 'tire_flip' ? 1 : 2);

  it('8 недель без даты: rationale содержит те же значения', () => {
    const sm = buildStrengthSportPlan(input8('strongman', 2) as any);
    const smText = sm.rationale.join(' ');
    expect(smText).toMatch(/Winwood/);
    expect(smText).toContain('W-2 vol 55% int 75%');
    expect(smText).toContain('W-1 vol 45% int 50%');

    const wl = buildStrengthSportPlan(input8('weightlifting', 2) as any);
    const wlText = wl.rationale.join(' ');
    expect(wlText).toMatch(/Тейпер ТА/);
    expect(wlText).toContain('W-2 объём 70% / вес 92%');
    expect(wlText).toContain('W-1 объём 60% / вес 90%');
  });

  it('strongman 8 нед peaking без даты: делод+тейпер W-1 = Winwood 0.50/0.45 RIR 3, W-2 = 0.75/0.55 RIR 2', () => {
    const input = input8('strongman', 2);
    const base = buildStrengthSportPlan(input8('strongman', 0) as any);
    const sm = buildStrengthSportPlan(input as any);
    // W-2 (нед.7, peaking): множители Winwood[2] поверх base.
    const b7 = base.weeksData[6].sessions.flatMap((s) => s.exercises);
    const t7 = sm.weeksData[6].sessions.flatMap((s) => s.exercises);
    expect(t7.length).toBe(b7.length);
    for (let i = 0; i < b7.length; i++) {
      const b = b7[i];
      const t = t7[i];
      const minSets = b.id === 'tire_flip' ? 1 : 2;
      const tw = WINWOOD_TAPER[2];
      expect(t.sets, `w7 ${b.id} sets`).toBe(Math.max(minSets, Math.round(b.sets * tw.volumeMult)));
      if (b.weight > 0) {
        expect(t.weight, `w7 ${b.id} weight`).toBe(Math.round((b.weight * tw.intensityPctMult) / 2.5) * 2.5);
      }
      expect(t.rir, `w7 ${b.id} rir`).toBe(tw.assistance === 'reduced' ? 2 : 3);
    }
    // W-1 (нед.8, deload+taper): ветка taper&&deload больше не 0.45/0.9/RIR1 —
    // применяется WINWOOD_TAPER[1]: вес ×0.50, объём ×0.45 (с min-сетами), RIR 3.
    const t8 = sm.weeksData[7].sessions.flatMap((s) => s.exercises);
    const w1 = WINWOOD_TAPER[1];
    expect(t8.length).toBeGreaterThan(0);
    for (const t of t8) {
      const minSets = t.id === 'tire_flip' ? 1 : 2;
      expect(t.sets, `w8 ${t.id} sets`).toBe(Math.max(minSets, Math.round(builtDeloadSets(t.id) * w1.volumeMult)));
      if (t.weight > 0) {
        const builtW = builtDeloadWeight(t.id, input);
        if (builtW > 0) {
          expect(t.weight, `w8 ${t.id} weight`).toBe(Math.round((builtW * w1.intensityPctMult) / 2.5) * 2.5);
        }
      }
      expect(t.rir, `w8 ${t.id} rir`).toBe(3);
      // старая ветка taper&&deload давала RIR 1 и вес ×0.9 от built (выше ×0.5)
      if (t.weight > 0) expect(t.rir).not.toBe(1);
    }
  });

  it('weightlifting 8 нед peaking без даты: делод+тейпер W-1 = WL 0.90/0.60 RIR 2, W-2 = 0.92/0.70', () => {
    const input = input8('weightlifting', 2);
    const base = buildStrengthSportPlan(input8('weightlifting', 0) as any);
    const wl = buildStrengthSportPlan(input as any);
    const b7 = base.weeksData[6].sessions.flatMap((s) => s.exercises);
    const t7 = wl.weeksData[6].sessions.flatMap((s) => s.exercises);
    for (let i = 0; i < b7.length; i++) {
      const b = b7[i];
      const t = t7[i];
      const minSets = b.id === 'tire_flip' ? 1 : 2;
      const tw = WL_TAPER[2];
      expect(t.sets, `w7 ${b.id} sets`).toBe(Math.max(minSets, Math.round(b.sets * tw.volumeMult)));
      if (b.weight > 0) {
        expect(t.weight, `w7 ${b.id} weight`).toBe(Math.round((b.weight * tw.intensityPctMult) / 2.5) * 2.5);
      }
      expect(t.rir, `w7 ${b.id} rir`).toBe(2);
    }
    const t8 = wl.weeksData[7].sessions.flatMap((s) => s.exercises);
    const w1 = WL_TAPER[1];
    for (const t of t8) {
      expect(t.rir, `w8 ${t.id} rir`).toBe(2);
      if (t.weight > 0) {
        const builtW = builtDeloadWeight(t.id, input);
        if (builtW > 0) {
          expect(t.weight, `w8 ${t.id} weight`).toBe(Math.round((builtW * w1.intensityPctMult) / 2.5) * 2.5);
        }
      }
      const minSets = t.id === 'tire_flip' ? 1 : 2;
      expect(t.sets, `w8 ${t.id} sets`).toBe(Math.max(minSets, Math.round(builtDeloadSets(t.id) * w1.volumeMult)));
    }
  });

  it('toro4 8 нед: последняя неделя (делод+тейпер) 0.65/0.65, rationale синхронен', () => {
    const input = input8('strongman', 2, { blockModel: 'toro4' });
    const sm = buildStrengthSportPlan(input as any);
    const t8 = sm.weeksData[7].sessions.flatMap((s) => s.exercises);
    for (const t of t8) {
      const minSets = t.id === 'tire_flip' ? 1 : 2;
      expect(t.sets, `toro ${t.id} sets`).toBe(Math.max(minSets, Math.round(builtDeloadSets(t.id) * 0.65)));
      if (t.weight > 0) {
        const builtW = builtDeloadWeight(t.id, input);
        if (builtW > 0) {
          expect(t.weight, `toro ${t.id} weight`).toBe(Math.round((builtW * 0.65) / 2.5) * 2.5);
        }
      }
    }
    const text = sm.rationale.join(' ');
    expect(text).toMatch(/toro4/);
    expect(text).toContain('W-1 vol 65% int 65%');
    expect(text).not.toContain('W-1 vol 45%');
  });

  it('taperWeeks: 3 нормализуется к 2 — как 2 и без W-3 в rationale', () => {
    const sm2 = buildStrengthSportPlan(input8('strongman', 2) as any);
    const sm3 = buildStrengthSportPlan(input8('strongman', 3) as any);
    expect(JSON.stringify(sm3.weeksData)).toBe(JSON.stringify(sm2.weeksData));
    const text3 = sm3.rationale.join(' ');
    expect(text3).not.toMatch(/W-3/);
    expect(text3).toContain('W-2 vol 55% int 75%');
    const wl3 = buildStrengthSportPlan(input8('weightlifting', 3) as any);
    const wl2 = buildStrengthSportPlan(input8('weightlifting', 2) as any);
    expect(JSON.stringify(wl3.weeksData)).toBe(JSON.stringify(wl2.weeksData));
    expect(wl3.rationale.join(' ')).not.toMatch(/W-3/);
  });

  it('короткий 6-нед peaking: rationale содержит фактические множители (нет гейта weeks>=8)', () => {
    const p6 = buildStrengthSportPlan({
      ...input8('strongman', 1),
      weeks: 6,
    } as any);
    const text = p6.rationale.join(' ');
    expect(text).toMatch(/Taper/);
    expect(text).toContain('vol 45% int 50%');
    expect(buildTaperRationale(6, undefined, 'weightlifting', 1, false).join(' ')).toContain('60% / вес 90%');
    const p6wl = buildStrengthSportPlan({
      ...input8('weightlifting', 1),
      weeks: 6,
    } as any);
    expect(p6wl.rationale.join(' ')).toMatch(/Тейпер ТА/);
    expect(p6wl.rationale.join(' ')).toMatch(/60% \/ вес 90%/);
  });

  it('дат-тейпер не применяется на deload-неделе builder (план с датой = без даты)', () => {
    const common = {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax: wmFor('strongman'),
      equipment: ['barbell', 'other'],
      conditioningDay: false,
      age: 28,
      taperWeeks: 0,
      startDate: '2027-01-04',
    };
    // нед.4 — deload; старт 2027-02-08 даёт 9-14 дней до сессий deload-недели.
    const withoutDate = buildStrengthSportPlan({ ...common } as any);
    const withDate = buildStrengthSportPlan({ ...common, competitionDate: '2027-02-08' } as any);
    expect(withDate.weeksData[3].phase).toBe('deload');
    expect(JSON.stringify(withDate.weeksData)).toBe(JSON.stringify(withoutDate.weeksData));
    expect(withDate.rationale.join(' ')).not.toMatch(/Taper Winwood/);
  });

  it('toro4 last сохраняет 0.65/0.65', () => {
    const base = mk('strongman', 0, { blockModel: 'toro4' });
    const tapered = mk('strongman', 2, { blockModel: 'toro4' });
    const bEx = base.weeksData[1].sessions.flatMap((s) => s.exercises);
    const tEx = tapered.weeksData[1].sessions.flatMap((s) => s.exercises);
    for (let i = 0; i < bEx.length; i++) {
      const minSets = bEx[i].id === 'tire_flip' ? 1 : 2;
      expect(tEx[i].sets).toBe(Math.max(minSets, Math.round(bEx[i].sets * 0.65)));
      if (bEx[i].workSets[0].weight > 0) {
        expect(tEx[i].workSets[0].weight).toBe(Math.round((bEx[i].workSets[0].weight * 0.65) / 2.5) * 2.5);
      }
    }
  });
});

describe('Волна 13 р3: rationale deload-недели не врёт про taperWeeks-план', () => {
  it('taperWeeks=0 + дата в окне: «обычный делод», без taperWeeks-план; с taperWeeks=1 — taperWeeks-план', () => {
    const common = {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax: {
        backSquat: 180,
        deadlift: 220,
        logPress: 100,
        overheadPress: 80,
        yokeWalk: 220,
        farmersWalk: 140,
        atlasStone: 150,
      },
      equipment: ['barbell', 'other'],
      conditioningDay: false,
      age: 28,
      startDate: '2027-01-04',
      competitionDate: '2027-02-08',
    };
    const noTaper = buildStrengthSportPlan({ ...common, taperWeeks: 0 } as any);
    expect(noTaper.weeksData[3].phase).toBe('deload');
    const noTaperText = noTaper.rationale.join(' ');
    expect(noTaperText).not.toContain('taperWeeks-план');
    expect(noTaperText).toMatch(/обычный делод/);
    expect(noTaperText).not.toMatch(/Taper Winwood/);
    // Если внешний taperWeeks-план реально есть и применён на финальной неделе —
    // формулировка «действует taperWeeks-план» остаётся честной.
    const withTaper = buildStrengthSportPlan({ ...common, taperWeeks: 1 } as any);
    expect(withTaper.weeksData[3].phase).toBe('deload');
    expect(withTaper.rationale.join(' ')).toContain('taperWeeks-план');
  });
});

describe('Волна 13 р3: parity дат-тейпера builder ↔ cycle (единый resolveSessionDateTaper)', () => {
  const start = '2027-01-04';
  const parityWM = {
    backSquat: 180,
    frontSquat: 160,
    deadlift: 220,
    snatch: 100,
    cleanJerk: 125,
    logPress: 100,
    overheadPress: 80,
    yokeWalk: 220,
    farmersWalk: 140,
    atlasStone: 150,
  };
  const r25 = (v: number) => Math.round(v / 2.5) * 2.5;

  function synthDateCycle(mode: 'strongman' | 'weightlifting', id: string): SSCycleTemplate {
    const day = {
      tag: mode === 'strongman' ? 'event_day' : 'strength_day',
      character: 'тяж' as const,
      exercises: [
        {
          id,
          name: id,
          group: mode === 'strongman' ? 'strongman' : 'legs',
          sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 1 }],
        },
      ],
    };
    const weeks = [[day], [day]];
    return {
      meta: {
        id: `synth-date-${mode}-${id}`,
        title: 'Синтетика: дат-тейпер одной сессии',
        mode,
        weeks: 2,
        sessionsPerWeek: 1,
        level: ['intermediate', 'advanced'],
        period: 'peak',
        equipment: ['barbell'],
        description: 'Синтетический шаблон для parity дат-тейпера.',
        howItWorks: 'Одна сессия в неделю, 3×5 75%.',
        conditions: ['—'],
      },
      week1: weeks[0],
      weeks,
    } as SSCycleTemplate;
  }

  function builderDatePair(
    mode: 'strongman' | 'weightlifting',
    id: string,
    sex: 'male' | 'female',
    daysOut: number,
    blockModel?: string,
  ) {
    const common = {
      mode,
      goal: 'peaking',
      level: 'advanced',
      weeks: 2,
      daysPerWeek: mode === 'strongman' ? 4 : 3,
      workMax: parityWM,
      equipment: ['barbell', 'other'],
      favoriteExercises: [id],
      conditioningDay: false,
      age: 28,
      taperWeeks: 0,
      sex,
      startDate: start,
      ...(blockModel ? { blockModel } : {}),
    };
    const tag = mode === 'strongman' ? 'event_day' : 'strength_day';
    const pickEx = (plan: any) => {
      const w1 = plan.weeksData.find((w: any) => w.week === 1)!;
      const sess = w1.sessions.find((s: any) => s.sessionTag === tag);
      expect(sess, `${mode} ${id}: week1 ${tag}`).toBeTruthy();
      const ex = sess.exercises.find((e: any) => e.id === id);
      expect(ex, `${mode} ${id}: в ${tag}`).toBeTruthy();
      return ex;
    };
    // sm_4 event_day и wl_3 strength_day стоят на d=4 (startDate + 4 дня).
    const target = buildStrengthSportPlan({
      ...common,
      competitionDate: addDaysIso(start, 4 + daysOut)!,
    } as any);
    const control = buildStrengthSportPlan({
      ...common,
      competitionDate: addDaysIso(start, 4 + 15)!,
    } as any);
    return { targetEx: pickEx(target), controlEx: pickEx(control) };
  }

  function cycleDatePair(
    mode: 'strongman' | 'weightlifting',
    id: string,
    sex: 'male' | 'female',
    daysOut: number,
    blockModel?: string,
  ) {
    const common = {
      mode,
      goal: 'peaking',
      level: 'advanced',
      weeks: 2,
      daysPerWeek: 1,
      workMax: parityWM,
      equipment: ['barbell', 'other'],
      conditioningDay: false,
      age: 28,
      taperWeeks: 0,
      sex,
      startDate: start,
      ...(blockModel ? { blockModel } : {}),
    };
    const template = synthDateCycle(mode, id);
    const pickEx = (plan: any) => plan.weeksData[0].sessions[0].exercises.find((e: any) => e.id === id);
    const target = buildSSCyclePlan(template, { ...common, competitionDate: addDaysIso(start, daysOut)! } as any, {
      cycleMode: 'faithful',
    });
    const control = buildSSCyclePlan(template, { ...common, competitionDate: addDaysIso(start, 15)! } as any, {
      cycleMode: 'faithful',
    });
    const targetEx = pickEx(target);
    const controlEx = pickEx(control);
    expect(targetEx, `${mode} ${id}: cycle target`).toBeTruthy();
    expect(controlEx, `${mode} ${id}: cycle control`).toBeTruthy();
    return { targetEx, controlEx };
  }

  const cases: Array<{
    label: string;
    mode: 'strongman' | 'weightlifting';
    id: string;
    sex: 'male' | 'female';
    daysOut: number;
    blockModel?: string;
    kind: 'cessation' | 'winwood';
    volumeMult: number;
    weightMult: number;
    rir: number;
  }> = [
    {
      label: 'strongman male yoke_walk 7д (need 8 → cessation, не Winwood[2])',
      mode: 'strongman',
      id: 'yoke_walk',
      sex: 'male',
      daysOut: 7,
      kind: 'cessation',
      volumeMult: 0.45,
      weightMult: 0.5,
      rir: 3,
    },
    {
      label: 'strongman male farmers_walk_heavy 5д (need 6 → cessation)',
      mode: 'strongman',
      id: 'farmers_walk_heavy',
      sex: 'male',
      daysOut: 5,
      kind: 'cessation',
      volumeMult: 0.45,
      weightMult: 0.5,
      rir: 3,
    },
    {
      label: 'strongman male tire_flip 4д (need 5 → cessation)',
      mode: 'strongman',
      id: 'tire_flip',
      sex: 'male',
      daysOut: 4,
      kind: 'cessation',
      volumeMult: 0.45,
      weightMult: 0.5,
      rir: 3,
    },
    {
      label: 'strongman female yoke_walk 7д (need 7 без +1 → Winwood[2])',
      mode: 'strongman',
      id: 'yoke_walk',
      sex: 'female',
      daysOut: 7,
      kind: 'winwood',
      volumeMult: 0.55,
      weightMult: 0.75,
      rir: 2,
    },
    {
      label: 'strongman female yoke_walk 6д (need 7 → cessation)',
      mode: 'strongman',
      id: 'yoke_walk',
      sex: 'female',
      daysOut: 6,
      kind: 'cessation',
      volumeMult: 0.45,
      weightMult: 0.5,
      rir: 3,
    },
    {
      label: 'strongman female farmers_walk_heavy 5д (need 5 → Winwood[2], без +1)',
      mode: 'strongman',
      id: 'farmers_walk_heavy',
      sex: 'female',
      daysOut: 5,
      kind: 'winwood',
      volumeMult: 0.55,
      weightMult: 0.75,
      rir: 2,
    },
    // WL toro4 дни 4-7 (back_squat male need 7): cessation 0.60/0.90 до need,
    // затем toro4-last 0.65/0.65 (у builder и цикла одинаково).
    {
      label: 'WL toro4 male back_squat 4д (cessation 0.60/0.90)',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 4,
      blockModel: 'toro4',
      kind: 'cessation',
      volumeMult: 0.6,
      weightMult: 0.9,
      rir: 2,
    },
    {
      label: 'WL toro4 male back_squat 5д (cessation 0.60/0.90)',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 5,
      blockModel: 'toro4',
      kind: 'cessation',
      volumeMult: 0.6,
      weightMult: 0.9,
      rir: 2,
    },
    {
      label: 'WL toro4 male back_squat 6д (cessation 0.60/0.90)',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 6,
      blockModel: 'toro4',
      kind: 'cessation',
      volumeMult: 0.6,
      weightMult: 0.9,
      rir: 2,
    },
    {
      label: 'WL toro4 male back_squat 7д (need 7 → toro4 0.65/0.65)',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 7,
      blockModel: 'toro4',
      kind: 'winwood',
      volumeMult: 0.65,
      weightMult: 0.65,
      rir: 2,
    },
    // WL non-toro4 дни 4-7: 0.60/0.90 RIR 2 на всех (cessation или WL_TAPER[1]).
    {
      label: 'WL non-toro4 male back_squat 4д',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 4,
      kind: 'cessation',
      volumeMult: 0.6,
      weightMult: 0.9,
      rir: 2,
    },
    {
      label: 'WL non-toro4 male back_squat 5д',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 5,
      kind: 'cessation',
      volumeMult: 0.6,
      weightMult: 0.9,
      rir: 2,
    },
    {
      label: 'WL non-toro4 male back_squat 6д',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 6,
      kind: 'cessation',
      volumeMult: 0.6,
      weightMult: 0.9,
      rir: 2,
    },
    {
      label: 'WL non-toro4 male back_squat 7д (WL_TAPER[1], те же 0.60/0.90/RIR2)',
      mode: 'weightlifting',
      id: 'back_squat',
      sex: 'male',
      daysOut: 7,
      kind: 'winwood',
      volumeMult: 0.6,
      weightMult: 0.9,
      rir: 2,
    },
  ];

  for (const c of cases) {
    it(c.label, () => {
      const resolved = resolveSessionDateTaper({
        daysOut: c.daysOut,
        id: c.id,
        mode: c.mode,
        sex: c.sex,
        blockModel: c.blockModel,
        phaseDeload: false,
      });
      expect(resolved.kind).toBe(c.kind);
      expect(resolved.volumeMult).toBeCloseTo(c.volumeMult, 6);
      expect(resolved.weightMult).toBeCloseTo(c.weightMult, 6);
      expect(resolved.rir).toBe(c.rir);

      const minSets = c.id === 'tire_flip' ? 1 : 2;
      const b = builderDatePair(c.mode, c.id, c.sex, c.daysOut, c.blockModel);
      const expBuilderWeight = Math.round((b.controlEx.workSets[0].weight * c.weightMult) / 2.5) * 2.5;
      expect(b.controlEx.workSets[0].weight, 'control weight > 0').toBeGreaterThan(0);
      expect(b.targetEx.workSets[0].weight, `${c.id} builder weight`).toBe(expBuilderWeight);
      expect(b.targetEx.weight).toBe(expBuilderWeight);
      expect(b.targetEx.rir, `${c.id} builder rir`).toBe(c.rir);
      expect(
        b.targetEx.workSets.every((ws: any) => ws.rir === c.rir),
        `${c.id} builder ws rir`,
      ).toBe(true);
      expect(b.targetEx.sets, `${c.id} builder sets`).toBe(
        Math.max(minSets, Math.round(b.controlEx.sets * c.volumeMult)),
      );

      const cyc = cycleDatePair(c.mode, c.id, c.sex, c.daysOut, c.blockModel);
      const expCycleWeight = r25(cyc.controlEx.workSets[0].weight * c.weightMult);
      expect(cyc.controlEx.workSets[0].weight, 'cycle control weight > 0').toBeGreaterThan(0);
      expect(cyc.targetEx.workSets[0].weight, `${c.id} cycle weight`).toBe(expCycleWeight);
      expect(cyc.targetEx.weight).toBe(expCycleWeight);
      expect(cyc.targetEx.rir, `${c.id} cycle rir`).toBe(c.rir);
      expect(
        cyc.targetEx.workSets.every((ws: any) => ws.rir === c.rir),
        `${c.id} cycle ws rir`,
      ).toBe(true);
      expect(cyc.targetEx.sets, `${c.id} cycle sets`).toBe(
        Math.max(minSets, Math.round(cyc.controlEx.workSets.length * c.volumeMult)),
      );
    });
  }

  it('date на deload: resolveSessionDateTaper → none (и builder/цикл не накладывают)', () => {
    for (const mode of ['strongman', 'weightlifting'] as const) {
      const r = resolveSessionDateTaper({
        daysOut: 4,
        id: 'back_squat',
        mode,
        sex: 'male',
        phaseDeload: true,
      });
      expect(r.kind).toBe('none');
      expect(r.weightMult).toBe(1);
      expect(r.volumeMult).toBeUndefined();
    }
    // План-уровень: финальная deload-неделя совпадает с планом без даты.
    const common = {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax: parityWM,
      equipment: ['barbell', 'other'],
      conditioningDay: false,
      age: 28,
      taperWeeks: 0,
      startDate: '2027-01-04',
    };
    const withoutDate = buildStrengthSportPlan({ ...common } as any);
    const withDate = buildStrengthSportPlan({ ...common, competitionDate: '2027-02-08' } as any);
    expect(withDate.weeksData[3].phase).toBe('deload');
    expect(JSON.stringify(withDate.weeksData)).toBe(JSON.stringify(withoutDate.weeksData));
  });
});
